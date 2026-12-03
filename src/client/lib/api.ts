import type {
  LibraryItem,
  ListSummary,
  Stats,
  UserProfile,
  Upcoming,
} from "../../../shared/types";
import type { Memory } from "../../../shared/memories";
import type { Wrapped } from "../../../shared/wrapped";
import type { SearchResult, SeasonData, PersonDetail } from "../../worker/tmdb";
import { toast } from "./toast";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  if (res.status === 401) throw new AuthError();
  if (!res.ok) {
    const message =
      ((await res.json().catch(() => ({}))) as any).error || res.statusText;
    // Surface every API error as a toast (403 read-only, 429 rate limit, etc.).
    toast(message);
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export class AuthError extends Error {}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export interface TitleDetail extends LibraryItem {
  episodes: {
    season: number;
    episode: number;
    watched: boolean;
    watched_at: string | null;
    rating: number | null;
    plays: number;
  }[];
}

export const api = {
  requestLink: (email: string) =>
    req<{ ok: boolean; delivered: boolean; devLink?: string }>(
      "/api/auth/request",
      json({ email }),
    ),
  demoLogin: () => req<{ ok: boolean }>("/api/auth/demo", { method: "POST" }),
  logout: () => req("/api/auth/logout", { method: "POST" }),
  me: () => req<UserProfile>("/api/me"),
  setCover: (ref: number) =>
    req<{ ok: boolean }>("/api/me/cover", json({ ref })),
  allowed: () => req<string[]>("/api/admin/allowed"),
  allow: (email: string) => req("/api/admin/allowed", json({ email })),
  disallow: (email: string) =>
    req("/api/admin/allowed", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }),

  importZips: (files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("file", f));
    return req<{ ok: boolean; titles: number; episodes: number }>(
      "/api/import",
      { method: "POST", body: fd },
    );
  },
  resolve: (limit = 40) =>
    req<{ resolved: number; remaining: number }>(
      `/api/resolve?limit=${limit}`,
      { method: "POST" },
    ),
  retryResolve: () =>
    req<{ ok: boolean; reset: number }>("/api/resolve/retry", {
      method: "POST",
    }),

  getSettings: () =>
    req<{
      has_tmdb_key: boolean;
      can_edit: boolean;
      tmdb_key_hint: string | null;
    }>("/api/settings"),
  setTmdbKey: (tmdb_key: string) =>
    req<{ ok: boolean; valid: boolean }>("/api/settings", json({ tmdb_key })),

  library: (kind?: string) =>
    req<LibraryItem[]>(`/api/library${kind ? `?kind=${kind}` : ""}`),
  stats: () => req<Stats>("/api/stats"),
  wrapped: (year: number) =>
    req<Wrapped>(
      `/api/wrapped/${year}?offset=${new Date().getTimezoneOffset()}`,
    ),
  title: (ref: string | number) => req<TitleDetail>(`/api/t/${ref}`),
  seasons: (ref: string | number) =>
    req<{ seasons: SeasonData[] }>(`/api/t/${ref}/seasons`),
  extra: (ref: string | number) =>
    req<{
      cast: {
        id: number;
        name: string;
        character: string | null;
        profile_path: string | null;
      }[];
      imdb_id: string | null;
      tmdb_rating: number | null;
      tmdb_votes: number | null;
      streaming: { name: string; logo_path: string | null }[];
      streaming_link: string | null;
      country: string;
    }>(`/api/t/${ref}/extra`),
  person: (id: string | number) => req<PersonDetail>(`/api/person/${id}`),
  search: (q: string) =>
    req<
      (SearchResult & {
        tracked_ref: number | null;
        status: string | null;
        watched: number;
        total_episodes: number | null;
      })[]
    >(`/api/search?q=${encodeURIComponent(q)}`),

  suggestions: () =>
    req<(SearchResult & { because: string })[]>("/api/suggestions"),

  upcoming: (today: string) =>
    req<{ items: Upcoming[]; refreshed: number; pending: number }>(
      `/api/upcoming?today=${today}`,
    ),
  memories: (today: string) =>
    req<Memory[]>(
      `/api/memories?today=${today}&offset=${new Date().getTimezoneOffset()}`,
    ),
  pushKey: () => req<{ key: string }>("/api/push/key"),
  subscribePush: (endpoint: string) =>
    req("/api/push/subscribe", json({ endpoint })),
  unsubscribePush: (endpoint: string) =>
    req("/api/push/unsubscribe", json({ endpoint })),
  lists: () => req<ListSummary[]>("/api/lists"),
  addToList: (ref: number, list: string) =>
    req<{ ok: boolean }>("/api/lists/add", json({ ref, list })),
  unmatched: () =>
    req<{ ref: number; name: string; kind: string }[]>("/api/unmatched"),
  relink: (ref: number, id: number, source: "tmdb" | "tvdb" = "tmdb") =>
    req<{ ok: boolean }>(
      "/api/relink",
      json(source === "tvdb" ? { ref, tvdb_id: id } : { ref, tmdb_id: id }),
    ),
  ensure: (kind: "show" | "movie", tmdb_id: number) =>
    req<{ id: string; ref: number }>(
      "/api/title/ensure",
      json({ kind, tmdb_id }),
    ),
  add: (kind: "show" | "movie", tmdb_id: number, status?: string) =>
    req<{ id: string; ref: number }>(
      "/api/library",
      json({ kind, tmdb_id, status }),
    ),
  update: (id: string, patch: Record<string, unknown>) =>
    req(`/api/library/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),
  untrack: (id: string) =>
    req(`/api/library/${encodeURIComponent(id)}`, { method: "DELETE" }),
  toggleEpisode: (
    id: string,
    season: number,
    episode: number,
    watched: boolean,
  ) =>
    req(
      `/api/title/${encodeURIComponent(id)}/episode`,
      json({ season, episode, watched }),
    ),
  setEpisodePlays: (
    id: string,
    season: number,
    episode: number,
    plays: number,
  ) =>
    req(
      `/api/title/${encodeURIComponent(id)}/episode/plays`,
      json({ season, episode, plays }),
    ),
};
