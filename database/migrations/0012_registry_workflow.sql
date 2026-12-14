ALTER TABLE geo.counties ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE geo.sub_counties ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE geo.wards ADD COLUMN is_active boolean NOT NULL DEFAULT true;
CREATE INDEX counties_active_name_idx ON geo.counties (lower(name)) WHERE is_active;
CREATE INDEX sub_counties_active_name_idx ON geo.sub_counties (county_id, lower(name)) WHERE is_active;
CREATE INDEX wards_active_name_idx ON geo.wards (sub_county_id, lower(name)) WHERE is_active;

ALTER TABLE registry.schools DROP CONSTRAINT schools_level_valid;
ALTER TABLE registry.schools
  ADD CONSTRAINT schools_level_valid
  CHECK (level IN ('EARLY_CHILDHOOD', 'PRIMARY', 'JUNIOR_SECONDARY', 'SECONDARY', 'SENIOR_SECONDARY', 'COMBINED', 'TVET', 'OTHER'));

ALTER TABLE registry.schools
  ADD COLUMN physical_address text,
  ADD COLUMN locality text,
  ADD COLUMN instruction_mode text NOT NULL DEFAULT 'NOT_RECORDED',
  ADD COLUMN approval_status text NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN reviewed_by uuid,
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approved_by uuid,
  ADD COLUMN registered_at timestamptz;

UPDATE registry.schools SET registered_at = created_at WHERE registered_at IS NULL;
ALTER TABLE registry.schools ALTER COLUMN registered_at SET DEFAULT now();
ALTER TABLE registry.schools ALTER COLUMN registered_at SET NOT NULL;

ALTER TABLE registry.schools
  ADD CONSTRAINT schools_instruction_mode_valid CHECK (instruction_mode IN ('DAY', 'BOARDING', 'MIXED', 'NOT_RECORDED')),
  ADD CONSTRAINT schools_approval_status_valid CHECK (approval_status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED')),
  ADD CONSTRAINT schools_review_fields_consistent CHECK (
    (approval_status NOT IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED') OR submitted_at IS NOT NULL) AND
    (approval_status NOT IN ('APPROVED', 'REJECTED') OR (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)) AND
    (approval_status <> 'APPROVED' OR (approved_at IS NOT NULL AND approved_by IS NOT NULL))
  ),
  ADD CONSTRAINT schools_address_length_valid CHECK (
    physical_address IS NULL OR (length(btrim(physical_address)) BETWEEN 5 AND 1000)
  ),
  ADD CONSTRAINT schools_locality_length_valid CHECK (
    locality IS NULL OR length(btrim(locality)) <= 160
  );
ALTER TABLE registry.schools
  ADD CONSTRAINT schools_reviewed_by_fk FOREIGN KEY (reviewed_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT schools_approved_by_fk FOREIGN KEY (approved_by) REFERENCES identity.government_users(id) ON DELETE RESTRICT;
CREATE INDEX schools_approval_worklist_idx ON registry.schools (approval_status, created_at DESC);
CREATE INDEX schools_registered_at_idx ON registry.schools (registered_at DESC);

CREATE TABLE registry.school_levels (
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  level_code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_level_code_valid CHECK (level_code IN ('EARLY_CHILDHOOD', 'PRIMARY', 'JUNIOR_SECONDARY', 'SENIOR_SECONDARY', 'TVET', 'OTHER')),
  PRIMARY KEY (school_id, level_code)
);
CREATE INDEX school_levels_code_idx ON registry.school_levels (level_code, school_id);

CREATE TABLE registry.school_registration_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  action text NOT NULL,
  previous_status text,
  new_status text NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_review_action_valid CHECK (action IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'RETURNED_FOR_CHANGES')),
  CONSTRAINT school_review_new_status_valid CHECK (new_status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED')),
  CONSTRAINT school_review_reason_required CHECK (action NOT IN ('REJECTED', 'RETURNED_FOR_CHANGES') OR length(btrim(reason)) >= 10)
);
CREATE INDEX school_registration_reviews_school_idx ON registry.school_registration_reviews (school_id, created_at DESC);

CREATE FUNCTION registry.reject_review_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'school registration review history is append-only';
END;
$$;
CREATE TRIGGER school_registration_reviews_append_only
BEFORE UPDATE OR DELETE ON registry.school_registration_reviews
FOR EACH ROW EXECUTE FUNCTION registry.reject_review_mutation();
CREATE TRIGGER school_registration_reviews_no_truncate
BEFORE TRUNCATE ON registry.school_registration_reviews
FOR EACH STATEMENT EXECUTE FUNCTION registry.reject_review_mutation();
REVOKE UPDATE, DELETE, TRUNCATE ON registry.school_registration_reviews FROM PUBLIC;

CREATE TABLE registry.school_integration_snapshots (
  school_id uuid PRIMARY KEY REFERENCES registry.schools(id) ON DELETE RESTRICT,
  integration_status text NOT NULL DEFAULT 'NOT_CONNECTED',
  last_successful_sync_at timestamptz,
  source_event_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_integration_status_valid CHECK (integration_status IN ('NOT_CONNECTED', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'REVOKED', 'UNKNOWN'))
);

CREATE UNIQUE INDEX schools_official_code_ci_uq ON registry.schools (lower(official_code)) WHERE official_code IS NOT NULL;
CREATE UNIQUE INDEX school_identifiers_normalized_uq ON registry.school_registry_identifiers (lower(issuer), lower(identifier_type), lower(identifier_value));
