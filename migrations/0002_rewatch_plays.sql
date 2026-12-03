-- Rewatch counts: how many times each episode has been watched.
ALTER TABLE watched_episodes ADD COLUMN plays INTEGER NOT NULL DEFAULT 1;
UPDATE watched_episodes SET plays = 0 WHERE watched = 0;
