CREATE TABLE integrations.school_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  system_code text NOT NULL,
  client_id text NOT NULL UNIQUE,
  credential_hash text NOT NULL,
  credential_key_id text,
  status text NOT NULL DEFAULT 'PENDING_APPROVAL',
  approved_by uuid,
  approved_at timestamptz,
  last_authenticated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT integration_system_code_nonempty CHECK (length(btrim(system_code)) > 0),
  CONSTRAINT integration_credential_hash_nonempty CHECK (length(btrim(credential_hash)) > 0),
  CONSTRAINT integration_status_valid CHECK (status IN ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'REVOKED')),
  UNIQUE (school_id, system_code),
  UNIQUE (id, school_id)
);
CREATE INDEX school_integrations_school_status_idx ON integrations.school_integrations (school_id, status);

CREATE TABLE integrations.integration_credential_rotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES integrations.school_integrations(id) ON DELETE RESTRICT,
  previous_key_id text,
  new_key_id text NOT NULL,
  rotated_by uuid,
  rotated_at timestamptz NOT NULL DEFAULT now(),
  expires_previous_at timestamptz,
  reason text NOT NULL,
  CONSTRAINT credential_rotation_reason_nonempty CHECK (length(btrim(reason)) > 0),
  CONSTRAINT credential_rotation_key_changed CHECK (previous_key_id IS NULL OR previous_key_id <> new_key_id)
);
CREATE INDEX integration_credential_rotations_history_idx ON integrations.integration_credential_rotations (integration_id, rotated_at DESC);

CREATE TABLE integrations.webhook_endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES integrations.school_integrations(id) ON DELETE RESTRICT,
  endpoint_url text NOT NULL,
  secret_fingerprint text NOT NULL,
  subscribed_events text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'PENDING_VERIFICATION',
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT webhook_url_nonempty CHECK (length(btrim(endpoint_url)) > 0),
  CONSTRAINT webhook_secret_fingerprint_nonempty CHECK (length(btrim(secret_fingerprint)) > 0),
  CONSTRAINT webhook_status_valid CHECK (status IN ('PENDING_VERIFICATION', 'ACTIVE', 'PAUSED', 'REVOKED'))
);
CREATE INDEX webhook_endpoints_integration_status_idx ON integrations.webhook_endpoints (integration_id, status);

CREATE TABLE integrations.sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES integrations.school_integrations(id) ON DELETE RESTRICT,
  direction text NOT NULL,
  operation text NOT NULL,
  status text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  records_received integer NOT NULL DEFAULT 0,
  records_accepted integer NOT NULL DEFAULT 0,
  records_rejected integer NOT NULL DEFAULT 0,
  correlation_id uuid,
  error_code text,
  error_summary text,
  CONSTRAINT sync_direction_valid CHECK (direction IN ('INBOUND', 'OUTBOUND')),
  CONSTRAINT sync_status_valid CHECK (status IN ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED')),
  CONSTRAINT sync_counts_nonnegative CHECK (records_received >= 0 AND records_accepted >= 0 AND records_rejected >= 0),
  CONSTRAINT sync_completion_after_start CHECK (completed_at IS NULL OR completed_at >= started_at)
);
CREATE INDEX sync_logs_integration_started_idx ON integrations.sync_logs (integration_id, started_at DESC);
CREATE INDEX sync_logs_status_started_idx ON integrations.sync_logs (status, started_at DESC);

CREATE TABLE integrations.integration_data_quality_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES integrations.school_integrations(id) ON DELETE RESTRICT,
  sync_log_id uuid REFERENCES integrations.sync_logs(id) ON DELETE RESTRICT,
  entity_type text NOT NULL,
  external_record_ref text,
  issue_code text NOT NULL,
  severity text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'OPEN',
  detected_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT quality_severity_valid CHECK (severity IN ('INFO', 'WARNING', 'ERROR', 'CRITICAL')),
  CONSTRAINT quality_status_valid CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'IGNORED')),
  CONSTRAINT quality_resolution_valid CHECK ((status <> 'RESOLVED') OR resolved_at IS NOT NULL)
);
CREATE INDEX integration_quality_open_idx ON integrations.integration_data_quality_issues (integration_id, detected_at DESC) WHERE status IN ('OPEN', 'ACKNOWLEDGED');
