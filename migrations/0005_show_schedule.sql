-- Per-show schedule facts, refreshed with the upcoming-episodes cache. They let
-- the library derive a show's status without a TMDB call on every read.
--   aired_episodes      regular (non-special) episodes that have aired
--   first_season_start  air date of the first episode of the first regular season
--   first_season_end    air date of that season's last episode; NULL while any of
--                       its episodes has no date yet
ALTER TABLE titles ADD COLUMN aired_episodes INTEGER;
ALTER TABLE titles ADD COLUMN first_season_start TEXT;
ALTER TABLE titles ADD COLUMN first_season_end TEXT;

-- Force every show to be re-checked so the new columns get filled.
DELETE FROM upcoming_checks;
