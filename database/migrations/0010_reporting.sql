CREATE TABLE reporting.reporting_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  period_type text NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'PLANNED',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reporting_period_type_valid CHECK (period_type IN ('DAILY', 'WEEKLY', 'MONTHLY', 'TERM', 'ACADEMIC_YEAR', 'CUSTOM')),
  CONSTRAINT reporting_period_dates_valid CHECK (ends_on >= starts_on),
  CONSTRAINT reporting_period_status_valid CHECK (status IN ('PLANNED', 'OPEN', 'CLOSED', 'PUBLISHED', 'CANCELLED'))
);
CREATE INDEX reporting_periods_type_date_idx ON reporting.reporting_periods (period_type, starts_on DESC);

CREATE TABLE reporting.school_reporting_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporting_period_id uuid NOT NULL REFERENCES reporting.reporting_periods(id) ON DELETE RESTRICT,
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  report_code text NOT NULL,
  status text NOT NULL DEFAULT 'NOT_STARTED',
  due_at timestamptz,
  submitted_at timestamptz,
  validated_at timestamptz,
  source_submission_id text,
  validation_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT school_reporting_status_valid CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'VALIDATING', 'ACCEPTED', 'REJECTED', 'OVERDUE', 'WAIVED')),
  CONSTRAINT school_reporting_submitted_valid CHECK (status NOT IN ('SUBMITTED', 'VALIDATING', 'ACCEPTED', 'REJECTED') OR submitted_at IS NOT NULL),
  UNIQUE (reporting_period_id, school_id, report_code)
);
CREATE INDEX school_reporting_status_worklist_idx ON reporting.school_reporting_status (reporting_period_id, status, due_at);
CREATE INDEX school_reporting_status_school_idx ON reporting.school_reporting_status (school_id, reporting_period_id);

CREATE TABLE reporting.reporting_daily_aggregates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid REFERENCES registry.schools(id) ON DELETE RESTRICT,
  aggregate_date date NOT NULL,
  metric_code text NOT NULL,
  dimensions jsonb NOT NULL DEFAULT '{}'::jsonb,
  dimensions_hash char(64) NOT NULL,
  value_count bigint,
  value_amount numeric(18,2),
  value_ratio numeric(12,6),
  currency char(3),
  is_suppressed boolean NOT NULL DEFAULT false,
  source_watermark timestamptz NOT NULL,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reporting_aggregate_value_present CHECK (is_suppressed OR num_nonnulls(value_count, value_amount, value_ratio) = 1),
  CONSTRAINT reporting_aggregate_suppression_consistent CHECK (NOT is_suppressed OR num_nonnulls(value_count, value_amount, value_ratio) = 0),
  CONSTRAINT reporting_aggregate_count_nonnegative CHECK (value_count IS NULL OR value_count >= 0),
  CONSTRAINT reporting_aggregate_currency_valid CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  CONSTRAINT reporting_aggregate_dimensions_object CHECK (jsonb_typeof(dimensions) = 'object')
);
CREATE UNIQUE INDEX reporting_daily_aggregate_natural_key_uq ON reporting.reporting_daily_aggregates (COALESCE(school_id::text, 'NATIONAL'), aggregate_date, metric_code, dimensions_hash);
CREATE INDEX reporting_daily_metric_date_idx ON reporting.reporting_daily_aggregates (metric_code, aggregate_date DESC);
CREATE INDEX reporting_daily_school_date_idx ON reporting.reporting_daily_aggregates (school_id, aggregate_date DESC) WHERE school_id IS NOT NULL;
