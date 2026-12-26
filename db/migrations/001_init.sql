-- Sideways expression library
-- Requires PostgreSQL 15+ and pgvector 0.5+.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS expressions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  text text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'simile'
    CHECK (kind IN ('simile', 'metaphor', 'analogy', 'one-liner')),
  meaning text NOT NULL,
  origin text NOT NULL DEFAULT 'authored',
  attribution text,
  tone_tags text[] NOT NULL DEFAULT '{}',
  context_tags text[] NOT NULL DEFAULT '{}',
  themes text[] NOT NULL DEFAULT '{}',
  usage_note text,
  embedding vector(1536),
  embedding_model text,
  embedded_at timestamptz,
  usage_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(text, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(meaning, '')), 'B')
  ) STORED
);

CREATE INDEX IF NOT EXISTS expressions_search_vector_idx
  ON expressions USING gin (search_vector);

CREATE INDEX IF NOT EXISTS expressions_tone_tags_idx
  ON expressions USING gin (tone_tags);

CREATE INDEX IF NOT EXISTS expressions_context_tags_idx
  ON expressions USING gin (context_tags);

CREATE INDEX IF NOT EXISTS expressions_embedding_hnsw_idx
  ON expressions USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
