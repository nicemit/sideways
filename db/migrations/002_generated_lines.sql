-- Anonymous public wall of generated comparisons.
-- No user identifiers are stored; only the line, the original thought, tags and a like counter.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS sideways_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  text text NOT NULL UNIQUE,
  thought text NOT NULL,
  kind text NOT NULL DEFAULT 'metaphor',
  source text NOT NULL DEFAULT 'generated',
  explanation text NOT NULL DEFAULT '',
  tone text NOT NULL DEFAULT 'funny',
  context text NOT NULL DEFAULT 'everyday',
  effect text NOT NULL DEFAULT 'laugh',
  length text NOT NULL DEFAULT 'balanced',
  like_count integer NOT NULL DEFAULT 0 CHECK (like_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sideways_lines ADD COLUMN IF NOT EXISTS length text NOT NULL DEFAULT 'balanced';

CREATE INDEX IF NOT EXISTS sideways_lines_likes_idx
  ON sideways_lines (like_count DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS sideways_lines_created_idx
  ON sideways_lines (created_at DESC);

CREATE INDEX IF NOT EXISTS sideways_lines_thought_idx
  ON sideways_lines (thought);
