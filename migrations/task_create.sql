CREATE TABLE tasks (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'TODO',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);