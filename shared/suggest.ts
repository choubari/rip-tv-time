// Ranks "because you watched" recommendations. Pure.

export interface Suggestable {
  kind: "show" | "movie";
  tmdb_id: number;
  poster_path: string | null;
}

export function rankSuggestions<T extends Suggestable>(
  seeds: { name: string; results: T[] }[],
  tracked: Set<string>,
  limit = 30,
): (T & { because: string })[] {
  const found = new Map<
    string,
    { item: T & { because: string }; score: number }
  >();
  for (const seed of seeds) {
    seed.results.forEach((r, position) => {
      const key = `${r.kind}:${r.tmdb_id}`;
      if (tracked.has(key) || !r.poster_path) return;
      // Recommended by several of your titles beats ranking high for one.
      const score = 1 + 1 / (position + 2);
      const hit = found.get(key);
      if (hit) hit.score += score;
      else found.set(key, { item: { ...r, because: seed.name }, score });
    });
  }
  return [...found.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}
