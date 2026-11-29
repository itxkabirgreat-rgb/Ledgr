-- Migration 003 (Phases 3 & 4: Briefings cache + Public rate limit buckets)
-- Additive and idempotent: safe to run multiple times on Neon Postgres.

CREATE TABLE IF NOT EXISTS briefings (
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  day date NOT NULL,
  lang text NOT NULL,
  text text NOT NULL,
  facts jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, day, lang)
);

CREATE TABLE IF NOT EXISTS public_rate (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (bucket, window_start)
);
