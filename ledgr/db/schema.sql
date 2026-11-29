-- Ledgr Canonical Schema (Phase 1 + Amendment 1 + Migration 003)
-- PostgreSQL / Neon Serverless
-- Idempotent: safe to run repeatedly via scripts/migrate.ts

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. shops
CREATE TABLE IF NOT EXISTS shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_name text NOT NULL,
  phone text NOT NULL UNIQUE,
  pin_hash text NOT NULL,
  ui_language text NOT NULL DEFAULT 'en' CHECK (ui_language IN ('en', 'ur')),
  reminder_language text NOT NULL DEFAULT 'roman-ur',
  default_trial_limit_pkr integer NOT NULL DEFAULT 2000 CHECK (default_trial_limit_pkr >= 0),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. customers
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  phone text NULL,
  relationship text NOT NULL DEFAULT 'regular' CHECK (relationship IN ('new', 'regular', 'family')),
  notes text NOT NULL DEFAULT '',
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. entries
CREATE TABLE IF NOT EXISTS entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('credit', 'payment')),
  amount_pkr integer NOT NULL CHECK (amount_pkr > 0),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text NOT NULL DEFAULT '',
  occurred_on date NOT NULL,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('voice', 'text', 'manual', 'import')),
  raw_transcript text NULL,
  confidence jsonb NULL,
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'confirmed', 'disputed', 'void')),
  client_request_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz NULL
);

-- 4. promises
CREATE TABLE IF NOT EXISTS promises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  promised_date date NOT NULL,
  promised_amount_pkr integer NOT NULL CHECK (promised_amount_pkr > 0),
  paid_pkr integer NOT NULL DEFAULT 0 CHECK (paid_pkr >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'kept', 'partial', 'void')),
  resolved_by_entry_id uuid NULL REFERENCES entries(id) ON DELETE SET NULL,
  resolved_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. confirmations
CREATE TABLE IF NOT EXISTS confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL UNIQUE REFERENCES entries(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'disputed', 'expired')),
  expires_at timestamptz NOT NULL,
  sent_at timestamptz NULL,
  responded_at timestamptz NULL,
  customer_note text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. reminders
CREATE TABLE IF NOT EXISTS reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  tone text NOT NULL CHECK (tone IN ('soft', 'neutral', 'firm')),
  language text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. ai_usage
CREATE TABLE IF NOT EXISTS ai_usage (
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  day date NOT NULL,
  kind text NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (shop_id, day, kind)
);

-- 8. login_attempts
CREATE TABLE IF NOT EXISTS login_attempts (
  id bigserial PRIMARY KEY,
  phone text NOT NULL,
  ip_hash text NOT NULL,
  success boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 9. supplier_bills
CREATE TABLE IF NOT EXISTS supplier_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  supplier_name text NOT NULL,
  bill_date date NOT NULL,
  total_pkr integer NOT NULL CHECK (total_pkr >= 0),
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 10. supplier_bill_items
CREATE TABLE IF NOT EXISTS supplier_bill_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES supplier_bills(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  item_name text NOT NULL,
  qty numeric NOT NULL CHECK (qty >= 0),
  unit text NOT NULL DEFAULT '',
  unit_price numeric NOT NULL CHECK (unit_price >= 0),
  line_total integer NOT NULL CHECK (line_total >= 0)
);

-- 11. item_prices
CREATE TABLE IF NOT EXISTS item_prices (
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  sell_price numeric NOT NULL CHECK (sell_price >= 0),
  PRIMARY KEY (shop_id, item_key)
);

-- 12. briefings (Migration 003)
CREATE TABLE IF NOT EXISTS briefings (
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  day date NOT NULL,
  lang text NOT NULL,
  text text NOT NULL,
  facts jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, day, lang)
);

-- 13. public_rate (Migration 003)
CREATE TABLE IF NOT EXISTS public_rate (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (bucket, window_start)
);

-- Canonical Indexes
CREATE INDEX IF NOT EXISTS idx_entries_shop_customer_occurred
  ON entries (shop_id, customer_id, occurred_on);

CREATE UNIQUE INDEX IF NOT EXISTS idx_entries_shop_client_request
  ON entries (shop_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_promises_shop_status_date
  ON promises (shop_id, status, promised_date);

CREATE INDEX IF NOT EXISTS idx_confirmations_token_hash
  ON confirmations (token_hash);

CREATE INDEX IF NOT EXISTS idx_login_attempts_phone_created
  ON login_attempts (phone, created_at);
