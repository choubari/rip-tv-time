// Web Push without a payload: the push only wakes the service worker, which
// then asks the app what airs today. That avoids encrypting message bodies.
import type { Env } from "./types";
import { getSetting } from "./store";

const PUSH_HOSTS =
  /(^|\.)(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

/** Only real browser push services, so we never POST to arbitrary URLs. */
export function isPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && PUSH_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const text = (s: string) => b64url(new TextEncoder().encode(s));
const EC = { name: "ECDSA", namedCurve: "P-256" };

/** The server's signing key pair, created on first use. */
export async function vapidKeys(env: Env) {
  let stored = await getSetting(env, "vapid_jwk");
  if (!stored) {
    const pair = (await crypto.subtle.generateKey(EC, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    // If two requests race, the first key wins.
    await env.DB.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('vapid_jwk', ?) ON CONFLICT(key) DO NOTHING",
    )
      .bind(JSON.stringify(jwk))
      .run();
    stored = (await getSetting(env, "vapid_jwk"))!;
  }
  const jwk = JSON.parse(stored) as JsonWebKey;
  const point = (v: string) =>
    Uint8Array.from(atob(v.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    );
  const publicKey = b64url(
    new Uint8Array([4, ...point(jwk.x!), ...point(jwk.y!)]),
  );
  const privateKey = await crypto.subtle.importKey("jwk", jwk, EC, false, [
    "sign",
  ]);
  return { publicKey, privateKey };
}

async function send(env: Env, endpoint: string): Promise<number> {
  const { publicKey, privateKey } = await vapidKeys(env);
  const unsigned = `${text(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${text(
    JSON.stringify({
      aud: new URL(endpoint).origin,
      exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
      sub: env.APP_URL,
    }),
  )}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    new TextEncoder().encode(unsigned),
  );
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${unsigned}.${b64url(signature)}, k=${publicKey}`,
      TTL: "43200",
      "Content-Length": "0",
    },
  });
  return res.status;
}

/** Cron: once a day, wake the browsers of users with something airing today. */
export async function notifyToday(env: Env, now = new Date()) {
  if (now.getUTCHours() < 8) return; // not in the middle of the night
  const today = now.toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(
    `SELECT p.endpoint FROM push_subscriptions p
      WHERE COALESCE(p.last_notified, '') <> ?1 AND EXISTS (
        SELECT 1 FROM upcoming_episodes u JOIN library l ON l.title_id = u.title_id
         WHERE l.user_id = p.user_id AND l.status <> 'stopped' AND u.air_date = ?1)
      LIMIT 20`,
  )
    .bind(today)
    .all<{ endpoint: string }>();
  for (const { endpoint } of results) {
    const status = await send(env, endpoint).catch(() => 0);
    if (status === 404 || status === 410)
      await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
        .bind(endpoint)
        .run();
    else if (status >= 200 && status < 300)
      await env.DB.prepare(
        "UPDATE push_subscriptions SET last_notified = ? WHERE endpoint = ?",
      )
        .bind(today, endpoint)
        .run();
    else console.warn(`push failed with status ${status}`);
  }
}
