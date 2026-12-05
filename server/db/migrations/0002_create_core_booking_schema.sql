-- Core booking, staff foundation, status history, and booking idempotency.
-- UUID values are supplied by the future repository layer; no extension is required here.

CREATE TABLE staff_users (
  id UUID PRIMARY KEY,
  login_identity TEXT NOT NULL UNIQUE CHECK (btrim(login_identity) <> ''),
  email TEXT,
  display_name TEXT NOT NULL CHECK (btrim(display_name) <> ''),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name ~ '^[a-z][a-z0-9_.-]{0,63}$'),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE staff_user_roles (
  staff_user_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE RESTRICT,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_user_id, role_id)
);

CREATE TABLE customers (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  phone TEXT NOT NULL CHECK (btrim(phone) <> ''),
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id UUID PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE CHECK (reference ~ '^ATA-[0-9]{8}-[A-Z0-9]{6}$'),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN (
    'submitted', 'confirmed', 'assigned', 'collected', 'diagnosing',
    'awaiting_parts', 'repairing', 'quality_check', 'ready',
    'out_for_delivery', 'completed', 'cancelled'
  )),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL CHECK (btrim(customer_name) <> ''),
  customer_phone TEXT NOT NULL CHECK (btrim(customer_phone) <> ''),
  customer_email TEXT,
  device_id TEXT,
  device_brand TEXT NOT NULL CHECK (btrim(device_brand) <> ''),
  device_model TEXT NOT NULL CHECK (btrim(device_model) <> ''),
  device_category TEXT NOT NULL CHECK (device_category IN ('smartphone', 'tablet', 'smartwatch')),
  device_custom BOOLEAN NOT NULL DEFAULT FALSE,
  device_summary JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(device_summary) = 'object'),
  issue_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  issue_summaries JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(issue_summaries) = 'array'),
  custom_issue_context TEXT,
  service_method TEXT NOT NULL CHECK (service_method IN ('pickup', 'technician', 'dropoff', 'post')),
  service_area_postcode TEXT,
  service_area_province_code TEXT,
  service_area_hub_code TEXT,
  service_area_available BOOLEAN,
  service_area_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(service_area_snapshot) = 'object'),
  address_line1 TEXT,
  address_line2 TEXT,
  address_city TEXT,
  address_region TEXT,
  address_postcode TEXT,
  appointment_date DATE,
  appointment_slot TEXT,
  intake_description TEXT,
  voice_summary JSONB,
  intake_photo_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  estimate_min_price NUMERIC(12, 2) NOT NULL CHECK (estimate_min_price >= 0),
  estimate_max_price NUMERIC(12, 2) NOT NULL CHECK (estimate_max_price >= estimate_min_price),
  estimate_currency TEXT NOT NULL CHECK (estimate_currency ~ '^[A-Z]{3}$'),
  estimate_time_estimate TEXT,
  estimate_minutes INTEGER CHECK (estimate_minutes IS NULL OR estimate_minutes >= 0),
  estimate_parts_availability TEXT,
  estimate_issues JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(estimate_issues) = 'array'),
  estimate_warnings JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(estimate_warnings) = 'array'),
  estimate_assumptions JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(estimate_assumptions) = 'array'),
  estimate_version TEXT,
  estimate_valid_until TIMESTAMPTZ,
  estimate_manual_assessment_required BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  assigned_technician_snapshot TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (device_custom OR device_id IS NOT NULL)
);

CREATE TABLE booking_status_history (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  from_status TEXT CHECK (from_status IS NULL OR from_status IN (
    'submitted', 'confirmed', 'assigned', 'collected', 'diagnosing',
    'awaiting_parts', 'repairing', 'quality_check', 'ready',
    'out_for_delivery', 'completed', 'cancelled'
  )),
  to_status TEXT NOT NULL CHECK (to_status IN (
    'submitted', 'confirmed', 'assigned', 'collected', 'diagnosing',
    'awaiting_parts', 'repairing', 'quality_check', 'ready',
    'out_for_delivery', 'completed', 'cancelled'
  )),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  changed_by_staff_user_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  source TEXT NOT NULL CHECK (source IN ('system', 'customer', 'admin', 'technician', 'import')),
  reason TEXT
);

CREATE TABLE booking_idempotency_records (
  id UUID PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE CHECK (idempotency_key ~ '^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$'),
  request_fingerprint TEXT NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  status TEXT NOT NULL CHECK (status IN ('processing', 'completed', 'failed')),
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  booking_reference TEXT CHECK (booking_reference IS NULL OR booking_reference ~ '^ATA-[0-9]{8}-[A-Z0-9]{6}$'),
  response_payload JSONB CHECK (response_payload IS NULL OR jsonb_typeof(response_payload) = 'object'),
  failure_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ
);

CREATE INDEX idx_bookings_status_created ON bookings(status, created_at DESC);
CREATE INDEX idx_bookings_created ON bookings(created_at DESC);
CREATE INDEX idx_bookings_customer ON bookings(customer_id, created_at DESC);
CREATE INDEX idx_booking_status_history_booking_time ON booking_status_history(booking_id, changed_at DESC);
CREATE INDEX idx_booking_status_history_staff ON booking_status_history(changed_by_staff_user_id, changed_at DESC);
CREATE INDEX idx_booking_idempotency_booking ON booking_idempotency_records(booking_id);
CREATE INDEX idx_booking_idempotency_status_updated ON booking_idempotency_records(status, updated_at DESC);
CREATE INDEX idx_staff_user_roles_role ON staff_user_roles(role_id, staff_user_id);
