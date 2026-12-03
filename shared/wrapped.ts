// Year-in-review ("wrapped") computation. Pure, so it runs anywhere.

export interface WatchEvent {
  ref: number;
  kind: "show" | "movie";
  name: string;
  poster_path: string | null;
  genres: string[];
  at: string; // stored timestamp, UTC
  minutes: number;
}

export interface WrappedTitle {
  ref: number;
  kind: "show" | "movie";
  name: string;
  poster_path: string | null;
  count: number;
  minutes: number;
}

export interface Wrapped {
  year: number;
  years: number[]; // years that have any watch history, newest first
  episodes: number;
  movies: number;
  minutes: number;
  activeDays: number;
  longestStreak: number;
  months: number[]; // minutes per month, January first
  weekdays: number[]; // watches per weekday, Sunday first
  biggestDay: { date: string; count: number; minutes: number } | null;
  topShows: WrappedTitle[];
  shows: WrappedTitle[]; // every show watched this year
  newShows: string[]; // shows first ever watched this year
  tvMinutes: number;
  movieMinutes: number;
  movieList: WrappedTitle[];
  topGenres: { name: string; share: number }[];
  first: { name: string; date: string } | null;
  last: { name: string; date: string } | null;
}

// Stored values are either ISO ("2026-01-02T20:00:00Z") or SQLite's
// "2026-01-02 20:00:00"; both are UTC. `offset` is Date#getTimezoneOffset().
function toLocal(at: string, offset: number): Date | null {
  let s = at.replace(" ", "T");
  if (s.length > 10 && !/(Z|[+-]\d\d:?\d\d)$/.test(s)) s += "Z";
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t - offset * 60_000);
}

export function buildWrapped(
  events: WatchEvent[],
  year: number,
  offset = 0,
): Wrapped {
  const years = new Set<number>();
  const inYear: { e: WatchEvent; d: Date }[] = [];
  for (const e of events) {
    const d = toLocal(e.at, offset);
    if (!d) continue;
    years.add(d.getUTCFullYear());
    if (d.getUTCFullYear() === year) inYear.push({ e, d });
  }
  inYear.sort((a, b) => a.d.getTime() - b.d.getTime());

  const months = Array<number>(12).fill(0);
  const weekdays = Array<number>(7).fill(0);
  const days = new Map<string, { count: number; minutes: number }>();
  const titles = new Map<number, WrappedTitle>();
  const genres = new Map<string, number>();
  let minutes = 0;

  for (const { e, d } of inYear) {
    minutes += e.minutes;
    months[d.getUTCMonth()] += e.minutes;
    weekdays[d.getUTCDay()]++;

    const date = d.toISOString().slice(0, 10);
    const day = days.get(date) ?? { count: 0, minutes: 0 };
    day.count++;
    day.minutes += e.minutes;
    days.set(date, day);

    const t = titles.get(e.ref) ?? {
      ref: e.ref,
      kind: e.kind,
      name: e.name,
      poster_path: e.poster_path,
      count: 0,
      minutes: 0,
    };
    t.count++;
    t.minutes += e.minutes;
    titles.set(e.ref, t);

    for (const g of e.genres) genres.set(g, (genres.get(g) ?? 0) + e.minutes);
  }

  let longestStreak = 0;
  let streak = 0;
  let prev = 0;
  for (const date of [...days.keys()].sort()) {
    const n = Date.parse(date) / 86_400_000;
    streak = n === prev + 1 ? streak + 1 : 1;
    prev = n;
    longestStreak = Math.max(longestStreak, streak);
  }

  const biggest = [...days].sort(
    (a, b) => b[1].count - a[1].count || b[1].minutes - a[1].minutes,
  )[0];
  const all = [...titles.values()].sort(
    (a, b) => b.minutes - a.minutes || b.count - a.count,
  );
  const shows = all.filter((t) => t.kind === "show");
  const seenBefore = new Set(
    events
      .filter((e) => {
        const d = toLocal(e.at, offset);
        return d && d.getUTCFullYear() < year;
      })
      .map((e) => e.ref),
  );
  const minutesOf = (list: WrappedTitle[]) =>
    list.reduce((n, t) => n + t.minutes, 0);
  const genreTotal = [...genres.values()].reduce((a, b) => a + b, 0);
  const mark = (x: { e: WatchEvent; d: Date } | undefined) =>
    x ? { name: x.e.name, date: x.d.toISOString().slice(0, 10) } : null;

  return {
    year,
    years: [...years].sort((a, b) => b - a),
    episodes: inYear.filter((x) => x.e.kind === "show").length,
    movies: inYear.filter((x) => x.e.kind === "movie").length,
    minutes,
    activeDays: days.size,
    longestStreak,
    months,
    weekdays,
    biggestDay: biggest ? { date: biggest[0], ...biggest[1] } : null,
    topShows: shows.slice(0, 5),
    shows,
    newShows: shows.filter((t) => !seenBefore.has(t.ref)).map((t) => t.name),
    tvMinutes: minutesOf(shows),
    movieMinutes: minutesOf(all.filter((t) => t.kind === "movie")),
    movieList: all.filter((t) => t.kind === "movie"),
    topGenres: [...genres]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, m]) => ({ name, share: m / genreTotal })),
    first: mark(inYear[0]),
    last: mark(inYear[inYear.length - 1]),
  };
}
