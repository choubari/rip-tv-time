import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { toast } from "../lib/toast";

const supported = () =>
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

const registration = () => navigator.serviceWorker.getRegistration();

const keyBytes = (key: string) =>
  Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
    c.charCodeAt(0),
  );

/** Stop this browser's notifications, e.g. when signing out. */
export async function stopNotifications() {
  if (!supported()) return;
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await api.unsubscribePush(sub.endpoint).catch(() => {});
  await sub.unsubscribe();
}

export function NotifyToggle() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported()) return;
    registration()
      .then((r) => r?.pushManager.getSubscription())
      .then((s) => setOn(!!s))
      .catch(() => {});
  }, []);

  if (!supported())
    return (
      <p className="notify muted">
        For notifications, add this app to your home screen and open it from
        there.
      </p>
    );

  async function toggle() {
    setBusy(true);
    try {
      if (on) {
        await stopNotifications();
        setOn(false);
        return;
      }
      if ((await Notification.requestPermission()) !== "granted") {
        toast("Notifications are blocked for this site.");
        return;
      }
      const reg = await registration();
      if (!reg) {
        toast("Reload the app, then try again.");
        return;
      }
      const { key } = await api.pushKey();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(key),
      });
      await api.subscribePush(sub.endpoint);
      setOn(true);
      toast("You'll be told when something airs.", "success");
    } catch {
      toast("Couldn't change notifications.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notify">
      <span>Tell me when an episode airs</span>
      <button
        className={`chip ${on ? "active" : ""}`}
        disabled={busy}
        aria-pressed={on}
        onClick={toggle}
      >
        {on ? "On" : "Off"}
      </button>
    </div>
  );
}
