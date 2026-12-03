-- Browsers that asked to be told about new episodes.
CREATE TABLE push_subscriptions (
  endpoint      TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  last_notified TEXT -- YYYY-MM-DD, so each browser hears from us once a day
);
