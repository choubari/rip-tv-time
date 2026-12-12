import type { Env } from "./types";
import { showSchedule } from "./tmdb";
import { tmdbKey } from "./store";
import type { Upcoming } from "../../shared/types";

const STALE_AFTER = 12 * 60 * 60; // seconds
const BATCH = 8; // stays within the per-request subrequest limit (up to 3 TMDB calls per show)

// Followed shows whose schedule hasn't been checked recently.
const STALE = `FROM titles t
  JOIN library l ON l.title_id = t.id
  LEFT JOIN upcoming_checks c ON c.title_id = t.id
  WHERE l.kind = 'show' AND l.status <> 'stopped' AND t.tmdb_id > 0
    AND (?1 IS NULL OR l.user_id = ?1)
    AND (c.checked_at IS NULL OR c.checked_at < ?2)`;

/** Refresh a few stale schedules, for one user or (cron) for everyone. */
export async function refreshUpcoming(env: Env, userId: string | null) {
  const key = await tmdbKey(env);
  const now = Math.floor(Date.now() / 1000);
  if (!key) return { refreshed: 0, pending: 0 };
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT t.id, t.tmdb_id, c.checked_at ${STALE} ORDER BY c.checked_at LIMIT ${BATCH}`,
  )
    .bind(userId, now - STALE_AFTER)
    .all<{ id: string; tmdb_id: number }>();

  let refreshed = 0;
  await Promise.all(
    results.map(async (show) => {
      const schedule = await showSchedule(key, show.tmdb_id);
      // On a failed lookup keep what we have and try again later.
      if (!schedule) return;
      const { upcoming: episodes } = schedule;
      refreshed++;
      await env.DB.batch([
        env.DB.prepare(
          "UPDATE titles SET aired_episodes = ?, first_season_start = ?, first_season_end = ? WHERE id = ?",
        ).bind(
          schedule.aired_episodes,
          schedule.first_season_start,
          schedule.first_season_end,
          show.id,
        ),
        env.DB.prepare("DELETE FROM upcoming_episodes WHERE title_id = ?").bind(
          show.id,
        ),
        ...episodes.map((e) =>
          env.DB.prepare(
            "INSERT OR REPLACE INTO upcoming_episodes (title_id, season, episode, name, air_date) VALUES (?, ?, ?, ?, ?)",
          ).bind(show.id, e.season, e.episode, e.name, e.air_date),
        ),
        env.DB.prepare(
          "INSERT OR REPLACE INTO upcoming_checks (title_id, checked_at) VALUES (?, ?)",
        ).bind(show.id, now),
      ]);
    }),
  );
  const left = await env.DB.prepare(`SELECT COUNT(DISTINCT t.id) AS n ${STALE}`)
    .bind(userId, now - STALE_AFTER)
    .first<{ n: number }>();
  return { refreshed, pending: left?.n ?? 0 };
}

/** Episodes of followed shows, and saved movies, dated `today` or later. */
export async function getUpcoming(
  env: Env,
  userId: string,
  today: string,
): Promise<Upcoming[]> {
  const { results } = await env.DB.prepare(
    `SELECT t.rowid AS ref, 'show' AS kind, t.name, t.poster_path,
            u.season, u.episode, u.name AS episode_name, u.air_date AS date
       FROM upcoming_episodes u
       JOIN titles t ON t.id = u.title_id
       JOIN library l ON l.title_id = t.id
      WHERE l.user_id = ?1 AND l.status <> 'stopped' AND u.air_date >= ?2
     UNION ALL
     SELECT t.rowid, 'movie', t.name, t.poster_path, NULL, NULL, NULL, t.release_date
       FROM library l JOIN titles t ON t.id = l.title_id
      WHERE l.user_id = ?1 AND l.kind = 'movie' AND l.status = 'watch_next' AND t.release_date >= ?2
     ORDER BY date, name, season, episode
     LIMIT 200`,
  )
    .bind(userId, today)
    .all<Upcoming>();
  return results;
}
