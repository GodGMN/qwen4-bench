-- 001_init.sql — initial schema for the churn platform.

CREATE TABLE IF NOT EXISTS plans (
  id                 SERIAL PRIMARY KEY,
  name               TEXT NOT NULL UNIQUE,
  monthly_price_cents INT NOT NULL CHECK (monthly_price_cents >= 0)
);

CREATE TABLE IF NOT EXISTS customers (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL UNIQUE,
  company    TEXT NOT NULL,
  industry   TEXT NOT NULL,
  country    TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('active', 'churned')),
  created_at TIMESTAMPTZ NOT NULL,
  churned_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_customers_status ON customers (status);
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers (created_at);
CREATE INDEX IF NOT EXISTS idx_customers_churned_at ON customers (churned_at) WHERE status = 'churned';

CREATE TABLE IF NOT EXISTS subscriptions (
  id         SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  plan_id    INT NOT NULL REFERENCES plans (id),
  mrr_cents  INT NOT NULL CHECK (mrr_cents >= 0),
  started_at DATE NOT NULL,
  ended_at   DATE,
  cancelled_at TIMESTAMPTZ,
  reason     TEXT,
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_subs_customer ON subscriptions (customer_id, started_at);
CREATE INDEX IF NOT EXISTS idx_subs_plan ON subscriptions (plan_id);
CREATE INDEX IF NOT EXISTS idx_subs_period ON subscriptions (started_at, ended_at);

CREATE TABLE IF NOT EXISTS payments (
  id              BIGSERIAL PRIMARY KEY,
  customer_id     INT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  subscription_id INT REFERENCES subscriptions (id),
  amount_cents    INT NOT NULL CHECK (amount_cents >= 0),
  status          TEXT NOT NULL CHECK (status IN ('succeeded', 'failed', 'refunded')),
  paid_at         DATE NOT NULL,
  invoice_no      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments (customer_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);
CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments (paid_at);

CREATE TABLE IF NOT EXISTS activity (
  customer_id INT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  logins      INT NOT NULL DEFAULT 0 CHECK (logins >= 0),
  events      INT NOT NULL DEFAULT 0 CHECK (events >= 0),
  PRIMARY KEY (customer_id, day)
);

CREATE INDEX IF NOT EXISTS idx_activity_day ON activity (day);

CREATE TABLE IF NOT EXISTS notes (
  id         BIGSERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  author     TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notes_customer ON notes (customer_id, created_at DESC);