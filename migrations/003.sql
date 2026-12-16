-- A detached team copy stays personal. Retain the origin UUID even if the host
-- deletes their habit, so a detached copy can never become public by accident.
ALTER TABLE habit ADD COLUMN IF NOT EXISTS team_origin uuid;
CREATE UNIQUE INDEX IF NOT EXISTS team_copy_per_owner
 ON habit(owner, team_origin) WHERE team_origin IS NOT NULL;

-- The date of a legacy archive is unknowable; store only a confirmed restoration date.
ALTER TABLE habit ADD COLUMN IF NOT EXISTS archive_unknown_before text;
CREATE TABLE IF NOT EXISTS habit_pause (
 hid uuid NOT NULL REFERENCES habit(id) ON DELETE CASCADE,
 since text NOT NULL,
 until text,
 PRIMARY KEY(hid, since),
 CHECK (until IS NULL OR since <= until)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_habit_pause
 ON habit_pause(hid) WHERE until IS NULL;
