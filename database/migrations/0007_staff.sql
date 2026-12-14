CREATE TABLE staff.staff_categories (
  code varchar(40) PRIMARY KEY,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_category_code_format CHECK (code ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE TABLE staff.staff_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL,
  as_of_date date NOT NULL,
  source_system text NOT NULL,
  source_snapshot_id text NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'RECEIVED',
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  data_quality_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT staff_snapshot_status_valid CHECK (status IN ('RECEIVED', 'PROCESSING', 'ACCEPTED', 'PARTIAL', 'REJECTED', 'FAILED')),
  CONSTRAINT staff_snapshot_completion_valid CHECK (processed_at IS NULL OR processed_at >= received_at),
  UNIQUE (school_id, source_system, source_snapshot_id),
  UNIQUE (school_id, idempotency_key),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES registry.school_academic_years(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX staff_snapshots_school_date_idx ON staff.staff_snapshots (school_id, as_of_date DESC);

CREATE TABLE staff.staff_snapshot_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES staff.staff_snapshots(id) ON DELETE RESTRICT,
  category_code varchar(40) NOT NULL REFERENCES staff.staff_categories(code) ON DELETE RESTRICT,
  employment_status text NOT NULL,
  gender_code text NOT NULL DEFAULT 'NOT_REPORTED',
  staff_count integer,
  is_suppressed boolean NOT NULL DEFAULT false,
  suppression_reason text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_snapshot_status_valid CHECK (employment_status IN ('ACTIVE', 'ON_LEAVE', 'SECONDMENT', 'ENDED', 'UNKNOWN')),
  CONSTRAINT staff_snapshot_count_valid CHECK (staff_count IS NULL OR staff_count >= 0),
  CONSTRAINT staff_snapshot_suppression_consistent CHECK ((is_suppressed AND staff_count IS NULL) OR (NOT is_suppressed AND staff_count IS NOT NULL)),
  UNIQUE (snapshot_id, category_code, employment_status, gender_code)
);
CREATE INDEX staff_snapshot_categories_snapshot_idx ON staff.staff_snapshot_categories (snapshot_id, category_code);
