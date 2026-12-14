ALTER TABLE identity.government_users
  ADD COLUMN auth_session_version integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT government_user_session_version_positive CHECK (auth_session_version > 0);

ALTER TABLE integrations.school_integrations
  ADD COLUMN scopes text[] NOT NULL DEFAULT '{}',
  ADD COLUMN last_health_checked_at timestamptz,
  ADD COLUMN health_status text NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN health_error_summary text,
  ADD CONSTRAINT integration_scopes_valid CHECK (
    scopes <@ ARRAY['attendance.write', 'enrollment.write', 'staff.write', 'finance.write', 'finance.transactions.write']::text[]
  ),
  ADD CONSTRAINT integration_health_status_valid CHECK (health_status IN ('UNKNOWN', 'HEALTHY', 'DEGRADED', 'UNHEALTHY')),
  ADD CONSTRAINT integration_health_time_valid CHECK (last_health_checked_at IS NULL OR last_health_checked_at >= created_at);

CREATE INDEX school_integrations_health_idx ON integrations.school_integrations (health_status, last_health_checked_at DESC);

UPDATE integrations.webhook_endpoints SET status = 'PAUSED' WHERE status = 'ACTIVE';

ALTER TABLE integrations.webhook_endpoints
  ADD COLUMN secret_ciphertext text,
  ADD COLUMN secret_key_id text,
  ADD COLUMN verification_token_hash char(64),
  ADD COLUMN verification_expires_at timestamptz,
  ADD COLUMN registered_by uuid REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT webhook_secret_encryption_consistent CHECK (
    (secret_ciphertext IS NULL AND secret_key_id IS NULL) OR
    (secret_ciphertext IS NOT NULL AND secret_key_id IS NOT NULL)
  ),
  ADD CONSTRAINT webhook_verification_consistent CHECK (
    (verification_token_hash IS NULL AND verification_expires_at IS NULL) OR
    (verification_token_hash IS NOT NULL AND verification_expires_at IS NOT NULL)
  ),
  ADD CONSTRAINT active_webhook_must_be_verified CHECK (
    status <> 'ACTIVE' OR (verified_at IS NOT NULL AND secret_ciphertext IS NOT NULL)
  );

CREATE UNIQUE INDEX webhook_endpoint_per_integration_uq
  ON integrations.webhook_endpoints (integration_id, endpoint_url);
CREATE INDEX webhook_verification_expiry_idx
  ON integrations.webhook_endpoints (verification_expires_at)
  WHERE verification_token_hash IS NOT NULL;
