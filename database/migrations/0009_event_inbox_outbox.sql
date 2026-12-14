CREATE TABLE eventing.event_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system text NOT NULL,
  source_event_id text,
  event_type text NOT NULL,
  event_version integer NOT NULL,
  idempotency_key text NOT NULL,
  correlation_id uuid,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL,
  payload_checksum char(64) NOT NULL,
  status text NOT NULL DEFAULT 'RECEIVED',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  processed_at timestamptz,
  error_code text,
  error_summary text,
  CONSTRAINT event_inbox_version_positive CHECK (event_version > 0),
  CONSTRAINT event_inbox_attempts_nonnegative CHECK (attempts >= 0),
  CONSTRAINT event_inbox_status_valid CHECK (status IN ('RECEIVED', 'PROCESSING', 'PROCESSED', 'RETRY', 'DEAD_LETTER', 'REJECTED')),
  CONSTRAINT event_inbox_idempotency_nonempty CHECK (length(btrim(source_system)) > 0 AND length(btrim(event_type)) > 0 AND length(btrim(idempotency_key)) > 0),
  UNIQUE (source_system, idempotency_key)
);
CREATE INDEX event_inbox_pending_idx ON eventing.event_inbox (next_attempt_at, received_at) WHERE status IN ('RECEIVED', 'RETRY');
CREATE INDEX event_inbox_type_received_idx ON eventing.event_inbox (event_type, received_at DESC);

CREATE TABLE eventing.event_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  event_type text NOT NULL,
  event_version integer NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  correlation_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_error_code text,
  last_error_summary text,
  CONSTRAINT event_outbox_version_positive CHECK (event_version > 0),
  CONSTRAINT event_outbox_attempts_nonnegative CHECK (attempts >= 0),
  CONSTRAINT event_outbox_status_valid CHECK (status IN ('PENDING', 'PUBLISHING', 'PUBLISHED', 'RETRY', 'DEAD_LETTER')),
  CONSTRAINT event_outbox_published_consistent CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL)
);
CREATE INDEX event_outbox_pending_idx ON eventing.event_outbox (next_attempt_at, created_at) WHERE status IN ('PENDING', 'RETRY');
CREATE INDEX event_outbox_aggregate_idx ON eventing.event_outbox (aggregate_type, aggregate_id, occurred_at DESC);

CREATE TABLE integrations.webhook_delivery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_endpoint_id uuid NOT NULL REFERENCES integrations.webhook_endpoints(id) ON DELETE RESTRICT,
  event_outbox_id uuid NOT NULL REFERENCES eventing.event_outbox(id) ON DELETE RESTRICT,
  attempt_number integer NOT NULL,
  status text NOT NULL,
  http_status integer,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  response_summary text,
  next_attempt_at timestamptz,
  CONSTRAINT webhook_attempt_number_positive CHECK (attempt_number > 0),
  CONSTRAINT webhook_attempt_status_valid CHECK (status IN ('IN_PROGRESS', 'DELIVERED', 'FAILED', 'RETRY_SCHEDULED', 'PERMANENT_FAILURE')),
  CONSTRAINT webhook_attempt_http_status_valid CHECK (http_status IS NULL OR http_status BETWEEN 100 AND 599),
  CONSTRAINT webhook_attempt_completion_valid CHECK (completed_at IS NULL OR completed_at >= attempted_at),
  UNIQUE (webhook_endpoint_id, event_outbox_id, attempt_number)
);
CREATE INDEX webhook_delivery_endpoint_attempt_idx ON integrations.webhook_delivery_attempts (webhook_endpoint_id, attempted_at DESC);
CREATE INDEX webhook_delivery_retry_idx ON integrations.webhook_delivery_attempts (next_attempt_at) WHERE status = 'RETRY_SCHEDULED';
