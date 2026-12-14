CREATE TABLE identity.government_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oidc_issuer text NOT NULL,
  oidc_subject text NOT NULL,
  email citext,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE',
  mfa_enrolled_at timestamptz,
  last_authenticated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT government_user_status_valid CHECK (status IN ('INVITED', 'ACTIVE', 'SUSPENDED', 'DISABLED')),
  CONSTRAINT government_user_name_nonempty CHECK (length(btrim(display_name)) > 0),
  UNIQUE (oidc_issuer, oidc_subject)
);
CREATE UNIQUE INDEX government_users_email_uq ON identity.government_users (email) WHERE email IS NOT NULL;

CREATE TABLE identity.government_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  is_system_role boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT government_role_code_format CHECK (code ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE TABLE identity.government_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT government_permission_code_format CHECK (code ~ '^[a-z][a-z0-9_.]*$')
);

CREATE TABLE identity.government_role_permissions (
  role_id uuid NOT NULL REFERENCES identity.government_roles(id) ON DELETE RESTRICT,
  permission_id uuid NOT NULL REFERENCES identity.government_permissions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE identity.government_user_roles (
  user_id uuid NOT NULL REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  role_id uuid NOT NULL REFERENCES identity.government_roles(id) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT government_user_role_expiry_valid CHECK (expires_at IS NULL OR expires_at > assigned_at)
);
CREATE INDEX government_user_roles_active_idx ON identity.government_user_roles (user_id, expires_at);

CREATE TABLE identity.user_geographical_scopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  scope_type text NOT NULL,
  county_id uuid REFERENCES geo.counties(id) ON DELETE RESTRICT,
  sub_county_id uuid REFERENCES geo.sub_counties(id) ON DELETE RESTRICT,
  ward_id uuid REFERENCES geo.wards(id) ON DELETE RESTRICT,
  school_id uuid REFERENCES registry.schools(id) ON DELETE RESTRICT,
  granted_by uuid REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  granted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  CONSTRAINT user_geo_scope_type_valid CHECK (scope_type IN ('NATIONAL', 'COUNTY', 'SUB_COUNTY', 'WARD', 'SCHOOL')),
  CONSTRAINT user_geo_scope_target_valid CHECK (
    (scope_type = 'NATIONAL' AND county_id IS NULL AND sub_county_id IS NULL AND ward_id IS NULL AND school_id IS NULL) OR
    (scope_type = 'COUNTY' AND county_id IS NOT NULL AND sub_county_id IS NULL AND ward_id IS NULL AND school_id IS NULL) OR
    (scope_type = 'SUB_COUNTY' AND county_id IS NULL AND sub_county_id IS NOT NULL AND ward_id IS NULL AND school_id IS NULL) OR
    (scope_type = 'WARD' AND county_id IS NULL AND sub_county_id IS NULL AND ward_id IS NOT NULL AND school_id IS NULL) OR
    (scope_type = 'SCHOOL' AND county_id IS NULL AND sub_county_id IS NULL AND ward_id IS NULL AND school_id IS NOT NULL)
  ),
  CONSTRAINT user_geo_scope_expiry_valid CHECK (expires_at IS NULL OR expires_at > granted_at),
  UNIQUE NULLS NOT DISTINCT (user_id, scope_type, county_id, sub_county_id, ward_id, school_id)
);
CREATE INDEX user_geographical_scopes_user_idx ON identity.user_geographical_scopes (user_id, scope_type, expires_at);
CREATE INDEX user_geographical_scopes_county_idx ON identity.user_geographical_scopes (county_id, sub_county_id) WHERE county_id IS NOT NULL;

ALTER TABLE registry.schools ADD CONSTRAINT schools_verified_by_user_fk FOREIGN KEY (verified_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT;
ALTER TABLE integrations.school_integrations ADD CONSTRAINT school_integrations_approved_by_user_fk FOREIGN KEY (approved_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT;
ALTER TABLE integrations.integration_credential_rotations ADD CONSTRAINT credential_rotations_actor_fk FOREIGN KEY (rotated_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT;
ALTER TABLE attendance.attendance_correction_history ADD CONSTRAINT attendance_corrections_actor_fk FOREIGN KEY (corrected_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT;
ALTER TABLE finance.financial_adjustments ADD CONSTRAINT financial_adjustment_requester_fk FOREIGN KEY (requested_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT;
ALTER TABLE finance.financial_adjustments ADD CONSTRAINT financial_adjustment_approver_fk FOREIGN KEY (approved_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT;

CREATE TABLE audit.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  actor_client_id text,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  outcome text NOT NULL,
  request_id uuid,
  correlation_id uuid,
  source_ip inet,
  user_agent text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT audit_action_nonempty CHECK (length(btrim(action)) > 0),
  CONSTRAINT audit_resource_nonempty CHECK (length(btrim(resource_type)) > 0),
  CONSTRAINT audit_outcome_valid CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILURE'))
);
CREATE INDEX audit_logs_occurred_at_idx ON audit.audit_logs (occurred_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit.audit_logs (actor_user_id, occurred_at DESC);
CREATE INDEX audit_logs_resource_idx ON audit.audit_logs (resource_type, resource_id, occurred_at DESC);
CREATE INDEX audit_logs_request_id_idx ON audit.audit_logs (request_id) WHERE request_id IS NOT NULL;

CREATE FUNCTION audit.reject_audit_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit.audit_logs is append-only';
END;
$$;
CREATE TRIGGER audit_logs_append_only
BEFORE UPDATE OR DELETE ON audit.audit_logs
FOR EACH ROW EXECUTE FUNCTION audit.reject_audit_mutation();

CREATE TRIGGER audit_logs_no_truncate
BEFORE TRUNCATE ON audit.audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_audit_mutation();
REVOKE UPDATE, DELETE, TRUNCATE ON audit.audit_logs FROM PUBLIC;

CREATE TABLE audit.data_retention_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_class text NOT NULL UNIQUE,
  retention_days integer NOT NULL,
  action text NOT NULL,
  legal_basis_reference text,
  approved_by uuid REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT data_retention_days_positive CHECK (retention_days > 0),
  CONSTRAINT data_retention_action_valid CHECK (action IN ('DELETE', 'ANONYMIZE', 'ARCHIVE')),
  CONSTRAINT data_retention_approval_valid CHECK ((approved_by IS NULL AND approved_at IS NULL) OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
