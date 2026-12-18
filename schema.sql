CREATE TABLE IF NOT EXISTS messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 thread uuid NOT NULL,
 provider_id text UNIQUE,
 internet_id text,
 sender text NOT NULL,
 recipient text NOT NULL,
 subject text NOT NULL,
 body text NOT NULL,
 status text NOT NULL CHECK(status IN ('received','pending','sent','failed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS thread_time ON messages(thread, created_at);
CREATE INDEX IF NOT EXISTS internet_id ON messages(internet_id);
