CREATE TABLE finance.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'KES',
  status text NOT NULL DEFAULT 'DRAFT',
  effective_from date NOT NULL,
  effective_to date,
  source_system text,
  source_record_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fee_structure_status_valid CHECK (status IN ('DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED')),
  CONSTRAINT fee_structure_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT fee_structure_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  UNIQUE (school_id, code),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES registry.school_academic_years(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX fee_structures_school_status_idx ON finance.fee_structures (school_id, status, effective_from DESC);

CREATE TABLE finance.fee_structure_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_structure_id uuid NOT NULL REFERENCES finance.fee_structures(id) ON DELETE RESTRICT,
  item_code text NOT NULL,
  description text NOT NULL,
  amount numeric(18,2) NOT NULL,
  grade_code text,
  term_code text,
  is_mandatory boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fee_item_amount_nonnegative CHECK (amount >= 0),
  CONSTRAINT fee_item_code_nonempty CHECK (length(btrim(item_code)) > 0),
  CONSTRAINT fee_structure_item_code_nonempty CHECK (length(btrim(description)) > 0)
);
CREATE UNIQUE INDEX fee_structure_items_natural_key_uq ON finance.fee_structure_items (fee_structure_id, item_code, COALESCE(grade_code, ''), COALESCE(term_code, ''));
CREATE INDEX fee_structure_items_structure_idx ON finance.fee_structure_items (fee_structure_id);

CREATE TABLE finance.fee_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL,
  fee_structure_id uuid REFERENCES finance.fee_structures(id) ON DELETE RESTRICT,
  integration_id uuid REFERENCES integrations.school_integrations(id) ON DELETE RESTRICT,
  source_system text NOT NULL,
  external_transaction_id text NOT NULL,
  idempotency_key text NOT NULL,
  student_reference_hash text,
  transaction_type text NOT NULL,
  payment_channel text,
  currency char(3) NOT NULL DEFAULT 'KES',
  amount numeric(18,2) NOT NULL,
  status text NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  correlation_id uuid,
  CONSTRAINT fee_transaction_type_valid CHECK (transaction_type IN ('PAYMENT', 'REFUND', 'REVERSAL', 'CHARGE')),
  CONSTRAINT fee_transaction_status_valid CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'REVERSED', 'REFUNDED')),
  CONSTRAINT fee_transaction_channel_valid CHECK (payment_channel IS NULL OR payment_channel IN ('CASH', 'BANK', 'MOBILE_MONEY', 'CARD', 'OTHER')),
  CONSTRAINT fee_transaction_amount_nonzero CHECK (amount <> 0),
  CONSTRAINT fee_transaction_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT fee_transaction_source_nonempty CHECK (length(btrim(source_system)) > 0 AND length(btrim(external_transaction_id)) > 0),
  UNIQUE (school_id, source_system, external_transaction_id),
  UNIQUE (school_id, idempotency_key),
  UNIQUE (id, school_id),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES registry.school_academic_years(id, school_id) ON DELETE RESTRICT,
  FOREIGN KEY (integration_id, school_id) REFERENCES integrations.school_integrations(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX fee_transactions_school_occurred_idx ON finance.fee_transactions (school_id, occurred_at DESC);
CREATE INDEX fee_transactions_status_received_idx ON finance.fee_transactions (status, received_at);
CREATE INDEX fee_transactions_academic_year_idx ON finance.fee_transactions (academic_year_id, occurred_at DESC);

CREATE TABLE finance.fee_collection_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL,
  collection_date date NOT NULL,
  currency char(3) NOT NULL DEFAULT 'KES',
  payment_channel text NOT NULL,
  completed_transaction_count integer NOT NULL,
  collected_amount numeric(18,2) NOT NULL,
  refunded_amount numeric(18,2) NOT NULL DEFAULT 0,
  source_watermark timestamptz NOT NULL,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fee_collection_counts_nonnegative CHECK (completed_transaction_count >= 0),
  CONSTRAINT fee_collection_amounts_nonnegative CHECK (collected_amount >= 0 AND refunded_amount >= 0),
  CONSTRAINT fee_collection_channel_valid CHECK (payment_channel IN ('CASH', 'BANK', 'MOBILE_MONEY', 'CARD', 'OTHER')),
  CONSTRAINT fee_collection_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  UNIQUE (school_id, academic_year_id, collection_date, currency, payment_channel),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES registry.school_academic_years(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX fee_collection_daily_date_idx ON finance.fee_collection_daily (collection_date DESC, school_id);

CREATE TABLE finance.financial_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  fee_transaction_id uuid,
  adjustment_type text NOT NULL,
  amount numeric(18,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'KES',
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING_APPROVAL',
  requested_by uuid,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CONSTRAINT financial_adjustment_type_valid CHECK (adjustment_type IN ('WAIVER', 'WRITE_OFF', 'CORRECTION', 'REFUND', 'OTHER')),
  CONSTRAINT financial_adjustment_status_valid CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'POSTED', 'REVERSED')),
  CONSTRAINT financial_adjustment_amount_nonzero CHECK (amount <> 0),
  CONSTRAINT financial_adjustment_reason_nonempty CHECK (length(btrim(reason)) > 0),
  CONSTRAINT financial_adjustment_approval_valid CHECK ((status NOT IN ('APPROVED', 'POSTED')) OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  FOREIGN KEY (fee_transaction_id, school_id) REFERENCES finance.fee_transactions(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX financial_adjustments_school_status_idx ON finance.financial_adjustments (school_id, status, created_at DESC);

CREATE TABLE finance.reconciliation_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  integration_id uuid REFERENCES integrations.school_integrations(id) ON DELETE RESTRICT,
  provider_code text NOT NULL,
  reconciliation_date date NOT NULL,
  currency char(3) NOT NULL DEFAULT 'KES',
  statement_amount numeric(18,2) NOT NULL,
  matched_amount numeric(18,2) NOT NULL,
  unmatched_amount numeric(18,2) NOT NULL,
  status text NOT NULL,
  idempotency_key text NOT NULL,
  external_batch_reference text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT reconciliation_status_valid CHECK (status IN ('PENDING', 'RUNNING', 'MATCHED', 'PARTIAL', 'UNMATCHED', 'FAILED')),
  CONSTRAINT reconciliation_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT reconciliation_amounts_consistent CHECK (statement_amount = matched_amount + unmatched_amount),
  CONSTRAINT reconciliation_completion_valid CHECK (completed_at IS NULL OR completed_at >= started_at),
  UNIQUE (school_id, provider_code, idempotency_key),
  FOREIGN KEY (integration_id, school_id) REFERENCES integrations.school_integrations(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX reconciliation_school_date_idx ON finance.reconciliation_records (school_id, reconciliation_date DESC);
CREATE INDEX reconciliation_status_date_idx ON finance.reconciliation_records (status, reconciliation_date DESC);
