CREATE TABLE IF NOT EXISTS person(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), telegram text UNIQUE NOT NULL,
 name text NOT NULL, username text, photo text, lang text NOT NULL DEFAULT 'en',
 zone text NOT NULL, onboard boolean NOT NULL DEFAULT false, notify boolean NOT NULL DEFAULT false,
 quietstart text NOT NULL DEFAULT '22:00', quietend text NOT NULL DEFAULT '08:00'
);
CREATE TABLE IF NOT EXISTS session(
 token text PRIMARY KEY, uid uuid REFERENCES person ON DELETE CASCADE, expires timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS session_exp ON session(expires);
CREATE TABLE IF NOT EXISTS habit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES person ON DELETE CASCADE,
 name text NOT NULL, icon int NOT NULL, color int NOT NULL, shared boolean NOT NULL,
 reminder text, created text NOT NULL, archived boolean NOT NULL DEFAULT false, ord bigserial
);
CREATE INDEX IF NOT EXISTS by_owner ON habit(owner,archived,ord);
CREATE TABLE IF NOT EXISTS schedule(
 hid uuid REFERENCES habit ON DELETE CASCADE, since text NOT NULL, days int[] NOT NULL, goal int NOT NULL, PRIMARY KEY(hid,since)
);
CREATE TABLE IF NOT EXISTS log(
 hid uuid REFERENCES habit ON DELETE CASCADE, day text, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(hid,day)
);
CREATE TABLE IF NOT EXISTS relation(
 a uuid REFERENCES person ON DELETE CASCADE, b uuid REFERENCES person ON DELETE CASCADE,
 at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(a,b), CHECK(a<b)
);
CREATE INDEX IF NOT EXISTS by_friend ON relation(b);
CREATE TABLE IF NOT EXISTS blocked(
 actor uuid REFERENCES person ON DELETE CASCADE, target uuid REFERENCES person ON DELETE CASCADE,
 PRIMARY KEY(actor,target), CHECK(actor<>target)
);
CREATE TABLE IF NOT EXISTS team(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), host uuid NOT NULL REFERENCES habit ON DELETE CASCADE,
 finish text
);
CREATE TABLE IF NOT EXISTS member(
 tid uuid REFERENCES team ON DELETE CASCADE, uid uuid REFERENCES person ON DELETE CASCADE,
 hid uuid UNIQUE NOT NULL REFERENCES habit ON DELETE CASCADE, joined text NOT NULL, PRIMARY KEY(tid,uid)
);
CREATE TABLE IF NOT EXISTS invite(
 token text PRIMARY KEY, sender uuid NOT NULL REFERENCES person ON DELETE CASCADE,
 tid uuid REFERENCES team ON DELETE CASCADE, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS event(
 id bigserial PRIMARY KEY, actor uuid NOT NULL REFERENCES person ON DELETE CASCADE, kind text NOT NULL,
 hid uuid REFERENCES habit ON DELETE CASCADE, day text, at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(hid,day,kind)
);
CREATE INDEX IF NOT EXISTS feed ON event(actor,id DESC);
CREATE TABLE IF NOT EXISTS badge(
 uid uuid REFERENCES person ON DELETE CASCADE, kind text, earned text NOT NULL, PRIMARY KEY(uid,kind)
);
CREATE TABLE IF NOT EXISTS job(
 hid uuid REFERENCES habit ON DELETE CASCADE, day text, due timestamptz NOT NULL DEFAULT now(),
 tries int NOT NULL DEFAULT 0, state text NOT NULL DEFAULT 'pending', PRIMARY KEY(hid,day)
);
CREATE INDEX IF NOT EXISTS due_job ON job(state,due);
CREATE TABLE IF NOT EXISTS throttle(
 key text PRIMARY KEY, hits int NOT NULL, until_at timestamptz NOT NULL
);
ALTER TABLE event ADD COLUMN IF NOT EXISTS recipient uuid REFERENCES person ON DELETE CASCADE;
