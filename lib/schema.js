// Database tables. Applied automatically every time the app starts (safe to re-run).
export const SCHEMA_SQL = `
-- Booking + CRM schema. Safe to run many times (it only creates what's missing).

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin','staff')),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,     -- account enabled / disabled
  last_seen_at  TIMESTAMPTZ,                       -- updated by the browser heartbeat
  signed_out_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS services (
  id               SERIAL PRIMARY KEY,
  name             TEXT NOT NULL,
  price_cents      INTEGER NOT NULL DEFAULT 0,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE
);

-- A customer is also a lead: the status column is the CRM pipeline.
CREATE TABLE IF NOT EXISTS customers (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT,
  email       TEXT,
  address     TEXT,
  source      TEXT NOT NULL DEFAULT 'phone',
  status      TEXT NOT NULL DEFAULT 'new'
              CHECK (status IN ('new','contacted','quoted','booked','completed','lost')),
  gclid       TEXT,                                -- Google Ads click id from the website form
  notes       TEXT,
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customers_phone_idx ON customers (phone);
CREATE INDEX IF NOT EXISTS customers_status_idx ON customers (status);

CREATE TABLE IF NOT EXISTS customer_notes (
  id          SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookings (
  id                  SERIAL PRIMARY KEY,
  customer_id         INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  service_id          INTEGER REFERENCES services(id) ON DELETE SET NULL,
  staff_id            INTEGER REFERENCES users(id) ON DELETE SET NULL,
  starts_at           TIMESTAMPTZ NOT NULL,
  duration_minutes    INTEGER NOT NULL DEFAULT 120,
  address             TEXT,
  price_cents         INTEGER NOT NULL DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'scheduled'
                      CHECK (status IN ('scheduled','completed','cancelled')),
  payment_status      TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid')),
  payment_method      TEXT CHECK (payment_method IN ('card','bank_transfer','cash')),
  paid_at             TIMESTAMPTZ,
  pay_token           TEXT NOT NULL UNIQUE,         -- secret part of the customer's payment link
  stripe_session_id   TEXT,
  notes               TEXT,
  reminder_24h_sent_at TIMESTAMPTZ,
  reminder_2h_sent_at  TIMESTAMPTZ,
  gads_uploaded_at    TIMESTAMPTZ,
  gads_error          TEXT,
  created_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bookings_starts_idx ON bookings (starts_at);

CREATE TABLE IF NOT EXISTS messages (
  id          SERIAL PRIMARY KEY,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  booking_id  INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  channel     TEXT NOT NULL CHECK (channel IN ('sms','email')),
  direction   TEXT NOT NULL CHECK (direction IN ('out','in')),
  kind        TEXT,                                -- confirmation, reminder_24h, payment_request, manual...
  to_addr     TEXT,
  from_addr   TEXT,
  subject     TEXT,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'sent',        -- sent, failed, skipped, received
  error       TEXT,
  provider_id TEXT,
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  sent_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Numbers blocked in TextMagic, copied here (lib/blocks.js).
CREATE TABLE IF NOT EXISTS blocked_numbers (
  phone      TEXT PRIMARY KEY,                     -- 61412345678
  blocked_by INTEGER REFERENCES users(id) ON DELETE SET NULL, -- empty = blocked in TextMagic itself
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- What TextMagic says happened to a sent text: delivered or failed (empty = not known).
ALTER TABLE messages ADD COLUMN IF NOT EXISTS delivery TEXT;
CREATE INDEX IF NOT EXISTS messages_customer_idx ON messages (customer_id, created_at);

-- Failed/successful sign-ins, used to lock out password guessing.
CREATE TABLE IF NOT EXISTS login_attempts (
  id         SERIAL PRIMARY KEY,
  email      TEXT,
  ip         TEXT,
  ok         BOOLEAN NOT NULL,
  method     TEXT NOT NULL DEFAULT 'password',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_idx ON login_attempts (created_at);

ALTER TABLE customers ADD COLUMN IF NOT EXISTS campaign TEXT;

-- Technicians do the jobs. They don't sign in; staff assign bookings to them.
CREATE TABLE IF NOT EXISTS technicians (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  phone      TEXT,
  email      TEXT,
  color      TEXT NOT NULL DEFAULT '#1f6feb',
  work_start TEXT NOT NULL DEFAULT '08:00',      -- HH:MM, business timezone
  work_end   TEXT NOT NULL DEFAULT '17:00',
  work_days  TEXT NOT NULL DEFAULT '1,2,3,4,5,6', -- ISO weekdays: 1 = Monday … 7 = Sunday
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS technician_id INTEGER REFERENCES technicians(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bookings_tech_idx ON bookings (technician_id, starts_at);

-- Everything about the job that's known before it's booked (the quote).
ALTER TABLE customers ADD COLUMN IF NOT EXISTS service_id INTEGER REFERENCES services(id) ON DELETE SET NULL;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS quote_cents INTEGER;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS quote_minutes INTEGER;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS property_type TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS job_details TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS access_notes TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS preferred_time TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS quote_sent_at TIMESTAMPTZ;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS quote_sent_via TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS confirmation_sent_at TIMESTAMPTZ;

-- What customers should do before each kind of job (used in reminders).
ALTER TABLE services ADD COLUMN IF NOT EXISTS prep_instructions TEXT;

-- Which reminders have gone out for each booking (48 h, 24 h, 8 h, 1 h before…).
CREATE TABLE IF NOT EXISTS booking_reminders (
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  hours      INTEGER NOT NULL,
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, hours)
);

-- Google Calendar copy of each booking.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS gcal_event_id TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS gcal_synced_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS gcal_error TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Invoices. Prices include GST; the GST part is worked out for the invoice.
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START 1001;
CREATE TABLE IF NOT EXISTS invoices (
  id           SERIAL PRIMARY KEY,
  number       TEXT NOT NULL UNIQUE,
  customer_id  INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  booking_id   INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','paid','void')),
  issue_date   DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date     DATE,
  bill_to_name TEXT,
  bill_to_address TEXT,
  bill_to_email TEXT,
  bill_to_phone TEXT,
  notes        TEXT,
  total_cents  INTEGER NOT NULL DEFAULT 0,
  gst_cents    INTEGER NOT NULL DEFAULT 0,
  token        TEXT NOT NULL UNIQUE,            -- secret part of the customer's invoice link
  paid_at      TIMESTAMPTZ,
  paid_method  TEXT,
  sent_at      TIMESTAMPTZ,
  stripe_session_id TEXT,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invoices_customer_idx ON invoices (customer_id);
CREATE TABLE IF NOT EXISTS invoice_items (
  id          SERIAL PRIMARY KEY,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  quantity    NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_cents  INTEGER NOT NULL DEFAULT 0
);

-- Who changed what: shown as the Activity history on each lead.
CREATE TABLE IF NOT EXISTS activity_log (
  id          SERIAL PRIMARY KEY,
  customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  booking_id  INTEGER,
  invoice_id  INTEGER,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  details     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_customer_idx ON activity_log (customer_id, created_at);

-- Sample (demo) customers added from Settings: never messaged, removable in one click.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

-- Invoice line prices are before GST on new invoices. Invoices made earlier keep their
-- GST-included lines (false), so their amounts never change.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS lines_ex_gst BOOLEAN NOT NULL DEFAULT FALSE;

-- Values the app generates and remembers by itself (session key, its own web address).
CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;
