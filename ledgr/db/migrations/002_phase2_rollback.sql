-- Rollback for Migration 002 (Phase 2)
-- Run ONLY if rolling back Phase 2 schema additions.

DROP INDEX IF EXISTS idx_entries_shop_client_request;

ALTER TABLE entries
  DROP COLUMN IF EXISTS client_request_id;

ALTER TABLE promises
  DROP CONSTRAINT IF EXISTS promises_paid_pkr_nonneg;

ALTER TABLE promises
  DROP COLUMN IF EXISTS paid_pkr;
