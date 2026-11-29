-- Migration 002 (Phase 2: Voice Entry & Idempotent Entries / Promise paid_pkr)
-- Additive and idempotent: safe to run multiple times on Neon Postgres.

ALTER TABLE promises
  ADD COLUMN IF NOT EXISTS paid_pkr integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'promises_paid_pkr_nonneg'
  ) THEN
    ALTER TABLE promises
      ADD CONSTRAINT promises_paid_pkr_nonneg CHECK (paid_pkr >= 0);
  END IF;
END $$;

ALTER TABLE entries
  ADD COLUMN IF NOT EXISTS client_request_id uuid NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_shop_client_request
  ON entries (shop_id, client_request_id)
  WHERE client_request_id IS NOT NULL;
