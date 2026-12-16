// Thin TMDB v3 client. Requires a TMDB_API_KEY secret (free at
// https://www.themoviedb.org/settings/api). All calls are best-effort: on any
// error we return null so import/search degrades gracefully (no poster) rather
// than failing.

const BASE = "https://api.themoviedb.org/3";

export interface TmdbMeta {
  tmdb_id: number;
  name: string;
  original_name: string | null;
  overview: string | null;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string | null;
  runtime: number | null;
  total_episodes: number | null;
  genres: string[];
}

async function tmdb<T>(
  key: string | undefined,
  path: string,
  params: Record<string, string> = {},
): Promise<T | null> {
  key = key?.trim();
  if (!key) return null;
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // Support both a v3 API key (query param) and a v4 Read Access Token (JWT → Bearer).
  const isJwt = key.startsWith("eyJ");
  if (!isJwt) url.searchParams.set("api_key", key);
  try {
    const res = await fetch(
      url.toString(),
      isJwt ? { headers: { Authorization: `Bearer ${key}` } } : undefined,
    );
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function shapeTv(d: any): TmdbMeta {
  // Exclude specials (season 0) from the episode total, so a fully-watched show
  // isn't stuck "in progress" because of unwatched specials.
  const regular = (d.seasons ?? []).filter((s: any) => s.season_number > 0);
  const totalRegular = regular.reduce(
    (n: number, s: any) => n + (s.episode_count ?? 0),
    0,
  );
  return {
    tmdb_id: d.id,
    name: d.name ?? d.original_name,
    original_name:
      d.original_name && d.original_name !== d.name ? d.original_name : null,
    overview: d.overview || null,
    poster_path: d.poster_path || null,
    backdrop_path: d.backdrop_path || null,
    release_date: d.first_air_date || null,
    runtime:
      Array.isArray(d.episode_run_time) && d.episode_run_time.length
        ? d.episode_run_time[0]
        : null,
    total_episodes: totalRegular || d.number_of_episodes || null,
    genres: (d.genres ?? []).map((g: any) => g.name),
  };
}

function shapeMovie(d: any): TmdbMeta {
  return {
    tmdb_id: d.id,
    name: d.title ?? d.original_title,
    original_name:
      d.original_title && d.original_title !== d.title
        ? d.original_title
        : null,
    overview: d.overview || null,
    poster_path: d.poster_path || null,
    backdrop_path: d.backdrop_path || null,
    release_date: d.release_date || null,
    runtime: d.runtime ?? null,
    total_episodes: null,
    genres: (d.genres ?? []).map((g: any) => g.name),
  };
}

const normName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(\d{4}\)/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/^(the|a|an|le|la|les|el|il)\s+/, "") // strip leading article ("The Heirs" == "Heirs")
    .trim();
const tokensOf = (s: string) => normName(s).split(" ").filter(Boolean);

/** Normalized edit-distance similarity (0..1). */
function charRatio(a: string, b: string): number {
  if (!a.length || !b.length) return 0;
  const m = a.length,
    n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] =
        a[i - 1] === b[j - 1]
          ? prev[j - 1]
          : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);
    }
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

/** True if the shorter token list is a contiguous run inside the longer one. */
function tokenSubsequence(a: string[], b: string[]): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!short.length) return false;
  for (let i = 0; i + short.length <= long.length; i++) {
    if (short.every((t, j) => long[i + j] === t)) return true;
  }
  return false;
}

/** True if two titles are plausibly the same. Uses Jaccard + a token-prefix rule. */
function namesMatch(a: string, b: string): boolean {
  const ta = tokensOf(a),
    tb = tokensOf(b);
  if (!ta.length || !tb.length) return false;
  if (ta.join(" ") === tb.join(" ")) return true;
  // Near-identical strings (e.g. "You're Beautiful" vs "You Are Beautiful") match;
  // a short name buried in a longer one (e.g. "Inside" vs "Vandaag Inside") won't,
  // because its overall character ratio stays low.
  if (charRatio(ta.join(" "), tb.join(" ")) >= 0.8) return true;
  // A short title that is a leading run of the longer one (e.g. "Weak Hero" ⊂
  // "Weak Hero Class 1") matches; a word buried mid-title (e.g. "Cream" inside
  // "The Ice Cream Girls") does not, because it's not a prefix run.
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (
    short.length >= 2 &&
    tokenSubsequence(short, long.slice(0, short.length + 1))
  )
    return true;
  const setA = new Set(ta),
    setB = new Set(tb);
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter++;
  // Jaccard over union. 0.6 so a single shared common word (e.g. "Inside" vs
  // "Vandaag Inside", "Cream" vs "Ice Cream Girls") does NOT count as a match.
  return inter / (setA.size + setB.size - inter) >= 0.6;
}

/**
 * Resolve a title's TMDB metadata from a tvdb id, imdb id, or title search.
 * TMDB's external-ID (TVDB) mappings are sometimes wrong (e.g. tvdb 328489 →
 * "The Ice Cream Girls" instead of "Cream"), so an external-id hit is only
 * accepted when its name matches the export name. Otherwise we search by name.
 * If nothing matches, we return a name-only meta so the correct title is kept
 * without a wrong poster.
 */
export async function resolveMeta(
  key: string | undefined,
  kind: "show" | "movie",
  ids: {
    tvdb_id: number | null;
    imdb_id: string | null;
    name: string;
    watched?: number;
    /** First-aired year according to TheTVDB, looked up only if needed. */
    tvdbYear?: () => Promise<number | null>;
  },
): Promise<TmdbMeta | null> {
  const findKind = kind === "show" ? "tv_results" : "movie_results";
  const w = ids.watched ?? 0;
  // Name matches EITHER the localized or the original title (handles translated
  // shows, e.g. export "Black Money Love" vs TMDB "Kara Para Aşk").
  const nameOk = (m: TmdbMeta) =>
    namesMatch(m.name, ids.name) ||
    (!!m.original_name && namesMatch(m.original_name, ids.name));
  // "Wildly wrong" episode count → reject (Ice Cream Girls 3 for 23 watched, or
  // Vandaag Inside 898 for 39 watched). Unknown count never rejects.
  const notWildlyOff = (m: TmdbMeta) =>
    kind === "movie" ||
    !w ||
    m.total_episodes == null ||
    (m.total_episodes >= w * 0.8 && m.total_episodes <= Math.max(w * 3, w + 6));
  // A close episode count is itself strong evidence of the right show even when
  // the name is translated (Kara Para Aşk 54 ≈ 55 watched).
  const countClose = (m: TmdbMeta) =>
    kind === "show" &&
    w > 0 &&
    m.total_episodes != null &&
    m.total_episodes >= w * 0.8 &&
    m.total_episodes <= Math.max(w * 1.5, w + 3);
  // imdb/tvdb ids come straight from the (TVDB-based) export, and TMDB's /find is
  // a direct external-id mapping — so a hit identifies the show exactly. Accept it
  // regardless of name/count (the export title is often TV Time's own translation,
  // e.g. "Elite League" for TMDB "University War").
  const acceptable = (m: TmdbMeta, trustExternal: boolean) =>
    trustExternal ? true : (nameOk(m) && notWildlyOff(m)) || countClose(m);

  for (const ext of [
    ids.imdb_id
      ? { external_source: "imdb_id", id: ids.imdb_id, trust: true }
      : null, // imdb is reliable
    ids.tvdb_id
      ? { external_source: "tvdb_id", id: String(ids.tvdb_id), trust: true }
      : null,
  ]) {
    if (!ext) continue;
    const found = await tmdb<any>(key, `/find/${ext.id}`, {
      external_source: ext.external_source,
    });
    const hit = found?.[findKind]?.[0];
    if (!hit) continue;
    const detail = await fetchDetail(key, kind, hit.id);
    if (detail && acceptable(detail, ext.trust)) return detail;
  }

  // Fallback: search by name, take the best name+episode match.
  const search = await tmdb<any>(
    key,
    `/search/${kind === "show" ? "tv" : "movie"}`,
    { query: ids.name },
  );
  // A name search can land on an unrelated show with the same title, so when
  // TheTVDB knows when the exported show first aired, the years must agree.
  const year = await ids.tvdbYear?.();
  const yearOk = (m: TmdbMeta) =>
    !year ||
    !m.release_date ||
    Math.abs(Number(m.release_date.slice(0, 4)) - year) <= 1;

  for (const r of (search?.results ?? []).slice(0, 5)) {
    if (
      !namesMatch(r.name ?? r.title ?? "", ids.name) &&
      !namesMatch(r.original_name ?? r.original_title ?? "", ids.name)
    )
      continue;
    const detail = await fetchDetail(key, kind, r.id);
    if (detail && nameOk(detail) && notWildlyOff(detail) && yearOk(detail))
      return detail;
  }

  // Nothing trustworthy: keep the export's own name, no poster/art.
  return {
    tmdb_id: 0,
    name: ids.name,
    original_name: null,
    overview: null,
    poster_path: null,
    backdrop_path: null,
    release_date: null,
    runtime: null,
    total_episodes: null,
    genres: [],
  };
}

async function fetchDetail(
  key: string | undefined,
  kind: "show" | "movie",
  id: number,
): Promise<TmdbMeta | null> {
  const d = await tmdb<any>(key, `/${kind === "show" ? "tv" : "movie"}/${id}`);
  if (!d) return null;
  return kind === "show" ? shapeTv(d) : shapeMovie(d);
}

/** Look up the full TMDB metadata for a TheTVDB id (via TMDB's /find). */
export async function fetchByTvdb(
  key: string | undefined,
  kind: "show" | "movie",
  tvdbId: number,
): Promise<TmdbMeta | null> {
  const found = await tmdb<any>(key, `/find/${tvdbId}`, {
    external_source: "tvdb_id",
  });
  const hit = found?.[kind === "show" ? "tv_results" : "movie_results"]?.[0];
  if (!hit) return null;
  return fetchDetail(key, kind, hit.id);
}

export interface CastMember {
  id: number;
  name: string;
  character: string | null;
  profile_path: string | null;
}
export interface TitleExtra {
  cast: CastMember[];
  imdb_id: string | null;
  tmdb_rating: number | null; // 0-10
  tmdb_votes: number | null;
  streaming: { name: string; logo_path: string | null }[];
  streaming_link: string | null;
  country: string;
}

/** Cast (with photos) + rating for a title's about page (one TMDB call). */
export async function fetchExtra(
  key: string | undefined,
  kind: "show" | "movie",
  tmdbId: number,
  country = "US",
): Promise<TitleExtra> {
  const empty: TitleExtra = {
    cast: [],
    imdb_id: null,
    tmdb_rating: null,
    tmdb_votes: null,
    streaming: [],
    streaming_link: null,
    country,
  };
  const d = await tmdb<any>(
    key,
    `/${kind === "show" ? "tv" : "movie"}/${tmdbId}`,
    {
      append_to_response: "credits,external_ids,watch/providers",
    },
  );
  if (!d) return empty;
  const cast: CastMember[] = (d.credits?.cast ?? []).slice(0, 20).map(
    (c: any): CastMember => ({
      id: c.id,
      name: c.name,
      character: c.character || null,
      profile_path: c.profile_path || null,
    }),
  );
  // Availability data comes from JustWatch via TMDB, per country.
  const here = d["watch/providers"]?.results?.[country];
  const providers: any[] = [
    ...(here?.flatrate ?? []),
    ...(here?.free ?? []),
    ...(here?.ads ?? []),
  ];
  const streaming = [
    ...new Map(providers.map((p) => [p.provider_id, p])).values(),
  ].map((p) => ({ name: p.provider_name, logo_path: p.logo_path || null }));
  return {
    streaming,
    streaming_link: here?.link ?? null,
    country,
    cast,
    imdb_id: d.external_ids?.imdb_id || d.imdb_id || null,
    tmdb_rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
    tmdb_votes: d.vote_count ?? null,
  };
}

export interface PersonCredit {
  kind: "show" | "movie";
  tmdb_id: number;
  name: string;
  poster_path: string | null;
  date: string | null; // release / first-air date (YYYY-MM-DD)
  character: string | null;
}
export interface PersonDetail {
  id: number;
  name: string;
  profile_path: string | null;
  biography: string | null;
  birthday: string | null;
  known_for_department: string | null;
  place_of_birth: string | null;
  credits: PersonCredit[]; // acting roles, newest first
}

/** A person (actor) + their acting filmography, newest first. */
export async function fetchPerson(
  key: string | undefined,
  personId: number,
): Promise<PersonDetail | null> {
  const d = await tmdb<any>(key, `/person/${personId}`, {
    append_to_response: "combined_credits",
  });
  if (!d?.id) return null;
  const seen = new Set<string>();
  const credits: PersonCredit[] = (d.combined_credits?.cast ?? [])
    .filter((c: any) => c.media_type === "tv" || c.media_type === "movie")
    .map((c: any): PersonCredit => {
      const kind = c.media_type === "tv" ? "show" : "movie";
      return {
        kind,
        tmdb_id: c.id,
        name: c.name ?? c.title ?? "Untitled",
        poster_path: c.poster_path || null,
        date: c.first_air_date || c.release_date || null,
        character: c.character || null,
      };
    })
    .filter((c: PersonCredit) => {
      const k = `${c.kind}:${c.tmdb_id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a: PersonCredit, b: PersonCredit) => {
      // Newest first; undated (upcoming/unknown) sorted to the top.
      if (!a.date) return b.date ? -1 : 0;
      if (!b.date) return 1;
      return b.date.localeCompare(a.date);
    });
  return {
    id: d.id,
    name: d.name,
    profile_path: d.profile_path || null,
    biography: d.biography || null,
    birthday: d.birthday || null,
    known_for_department: d.known_for_department || null,
    place_of_birth: d.place_of_birth || null,
    credits,
  };
}

export interface SearchResult {
  kind: "show" | "movie";
  tmdb_id: number;
  name: string;
  poster_path: string | null;
  release_date: string | null;
  overview: string | null;
}

/** Multi-search for the Discover/track page. */
export async function search(
  key: string | undefined,
  query: string,
): Promise<SearchResult[]> {
  const d = await tmdb<any>(key, "/search/multi", { query });
  if (!d?.results) return [];
  return d.results
    .filter((r: any) => r.media_type === "tv" || r.media_type === "movie")
    .map((r: any) => ({
      kind: (r.media_type === "tv" ? "show" : "movie") as "show" | "movie",
      tmdb_id: r.id,
      name: r.name ?? r.title,
      poster_path: r.poster_path || null,
      release_date: r.first_air_date ?? r.release_date ?? null,
      overview: r.overview || null,
    }))
    .slice(0, 30);
}

/** TMDB's "if you liked this" list for one title. */
export async function recommendations(
  key: string | undefined,
  kind: "show" | "movie",
  tmdbId: number,
): Promise<SearchResult[]> {
  const d = await tmdb<any>(
    key,
    `/${kind === "show" ? "tv" : "movie"}/${tmdbId}/recommendations`,
  );
  return (d?.results ?? []).map((r: any) => ({
    kind,
    tmdb_id: r.id,
    name: r.name ?? r.title,
    poster_path: r.poster_path || null,
    release_date: r.first_air_date ?? r.release_date ?? null,
    overview: r.overview || null,
  }));
}

export interface ShowSchedule {
  /** Episodes still to air in the season TMDB lists next. */
  upcoming: {
    season: number;
    episode: number;
    name: string | null;
    air_date: string;
  }[];
  /** Regular (non-special) episodes aired so far; null when TMDB can't say. */
  aired_episodes: number | null;
  /** Air date of the first episode of the first regular season. */
  first_season_start: string | null;
  /** Air date of that season's last episode; null while it is still open-ended. */
  first_season_end: string | null;
}

/**
 * What the library needs to know about a show's schedule. Null when TMDB couldn't
 * be reached, so the caller keeps what it has and retries later.
 */
export async function showSchedule(
  key: string | undefined,
  tmdbId: number,
): Promise<ShowSchedule | null> {
  const show = await tmdb<any>(key, `/tv/${tmdbId}`);
  if (!show) return null;

  const seasons: { season_number: number; episode_count: number }[] = (
    show.seasons ?? []
  ).filter((s: any) => s.season_number > 0);

  // Aired count: every season before the one in progress is complete, plus the
  // episodes of that season up to the last one aired.
  const last = show.last_episode_to_air;
  const aired_episodes =
    last && last.season_number > 0
      ? seasons
          .filter((s) => s.season_number < last.season_number)
          .reduce((n, s) => n + (s.episode_count ?? 0), 0) +
        (last.episode_number ?? 0)
      : null;

  const next = show.next_episode_to_air;
  const firstNumber = seasons.length
    ? Math.min(...seasons.map((s) => s.season_number))
    : null;
  const seasonCache = new Map<number, any>();
  const season = async (n: number) => {
    if (!seasonCache.has(n))
      seasonCache.set(n, await tmdb<any>(key, `/tv/${tmdbId}/season/${n}`));
    return seasonCache.get(n);
  };

  let upcoming: ShowSchedule["upcoming"] = [];
  if (next) {
    const d = await season(next.season_number);
    if (!d) return null;
    upcoming = (d.episodes ?? [])
      .filter((e: any) => e.air_date && e.episode_number >= next.episode_number)
      .map((e: any) => ({
        season: next.season_number as number,
        episode: e.episode_number as number,
        name: (e.name ?? null) as string | null,
        air_date: e.air_date as string,
      }));
  }

  let first_season_start: string | null = null;
  let first_season_end: string | null = null;
  if (firstNumber !== null) {
    const d = await season(firstNumber);
    if (!d) return null;
    const dates: (string | null)[] = (d.episodes ?? []).map(
      (e: any) => e.air_date || null,
    );
    const dated = dates.filter((x): x is string => !!x).sort();
    first_season_start = dated[0] ?? null;
    // Undated episodes mean "not finished yet" only while the first season is
    // the newest one. Once a later season has aired or is scheduled, the first
    // season is over whatever its undated entries say.
    const laterSeason =
      (last?.season_number ?? 0) > firstNumber ||
      (next?.season_number ?? 0) > firstNumber;
    // A show TMDB says is over can't have a season still on air.
    const ended = show.status === "Ended" || show.status === "Canceled";
    const open = dated.length < dates.length && !laterSeason && !ended;
    // TMDB can list two broadcast runs as one season. The first episode it
    // marks as a finale is where the first run ended.
    const finale: string | undefined = (d.episodes ?? []).find(
      (e: any) => e.episode_type === "finale" && e.air_date,
    )?.air_date;
    first_season_end =
      finale ?? (dated.length === 0 || open ? null : dated[dated.length - 1]);
  }

  return { upcoming, aired_episodes, first_season_start, first_season_end };
}

export { fetchDetail };

/** The most recently aired episode (season, number) for a show, per TMDB. */
export async function lastAiredEpisode(
  key: string | undefined,
  tmdbId: number,
): Promise<{ season: number; episode: number } | null> {
  const d = await tmdb<any>(key, `/tv/${tmdbId}`);
  const e = d?.last_episode_to_air;
  if (!e || e.season_number == null) return null;
  return { season: e.season_number, episode: e.episode_number };
}

export interface SeasonData {
  season: number;
  name: string;
  episodes: {
    episode: number;
    name: string;
    air_date: string | null;
    runtime: number | null;
    still: string | null;
  }[];
}

/** Full season/episode structure for a show, from TMDB. Empty if no key or not resolved. */
export async function fetchSeasons(
  key: string | undefined,
  tmdbId: number,
): Promise<SeasonData[]> {
  const show = await tmdb<any>(key, `/tv/${tmdbId}`);
  if (!show?.seasons) return [];
  const numbers: number[] = show.seasons
    .map((s: any) => s.season_number)
    .filter((n: number) => n > 0);
  const out: SeasonData[] = [];
  for (const n of numbers) {
    const s = await tmdb<any>(key, `/tv/${tmdbId}/season/${n}`);
    if (!s?.episodes) continue;
    out.push({
      season: n,
      name: s.name ?? `Season ${n}`,
      episodes: s.episodes.map((e: any) => ({
        episode: e.episode_number,
        name: e.name ?? "",
        air_date: e.air_date || null,
        runtime: e.runtime ?? null,
        still: e.still_path || null,
      })),
    });
  }
  return out;
}
