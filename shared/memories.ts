// "On this day": what you watched on this date in earlier years. Pure.

export interface MemoryRow {
  ref: number;
  kind: "show" | "movie";
  name: string;
  poster_path: string | null;
  at: string; // UTC, "YYYY-MM-DD HH:MM:SS"
}

export interface Memory {
  ref: number;
  kind: "show" | "movie";
  name: string;
  poster_path: string | null;
  yearsAgo: number;
  count: number;
}

/** More than this many watches in one minute means it was bulk-marked. */
const BULK = 5;

export function buildMemories(rows: MemoryRow[], today: string): Memory[] {
  const perMinute = new Map<string, number>();
  for (const r of rows) {
    const minute = r.at.slice(0, 16);
    perMinute.set(minute, (perMinute.get(minute) ?? 0) + 1);
  }
  const out = new Map<string, Memory>();
  for (const r of rows) {
    // A bulk mark says when it was ticked off, not when it was watched.
    if (perMinute.get(r.at.slice(0, 16))! > BULK) continue;
    const yearsAgo = Number(today.slice(0, 4)) - Number(r.at.slice(0, 4));
    if (yearsAgo < 1) continue;
    const key = `${r.ref}:${yearsAgo}`;
    const hit = out.get(key);
    if (hit) hit.count++;
    else {
      const { ref, kind, name, poster_path } = r;
      out.set(key, { ref, kind, name, poster_path, yearsAgo, count: 1 });
    }
  }
  return [...out.values()].sort(
    (a, b) => a.yearsAgo - b.yearsAgo || b.count - a.count,
  );
}
