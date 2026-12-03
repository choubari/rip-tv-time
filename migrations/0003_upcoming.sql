-- Cache of not-yet-aired episodes, shared across users.
CREATE TABLE upcoming_episodes (
  title_id TEXT NOT NULL,
  season   INTEGER NOT NULL,
  episode  INTEGER NOT NULL,
  name     TEXT,
  air_date TEXT NOT NULL,
  PRIMARY KEY (title_id, season, episode)
);
CREATE INDEX idx_upcoming_date ON upcoming_episodes (air_date);

-- When each show was last asked about, including shows with nothing scheduled.
CREATE TABLE upcoming_checks (
  title_id   TEXT PRIMARY KEY,
  checked_at INTEGER NOT NULL
);
