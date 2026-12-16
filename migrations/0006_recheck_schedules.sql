-- Data only, no schema change: mark every show's schedule as not yet checked so
-- the next refresh recomputes first_season_end with the corrected handling of
-- undated episodes.
DELETE FROM upcoming_checks;
