-- Personal check-ins on a friend's original habit. No copy, reminder or re-sharing.
CREATE TABLE IF NOT EXISTS friend_log (
  hid uuid NOT NULL REFERENCES habit(id) ON DELETE CASCADE,
  uid uuid NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  day text NOT NULL,
  PRIMARY KEY (hid, uid, day)
);
CREATE INDEX IF NOT EXISTS friend_log_user ON friend_log(uid);
