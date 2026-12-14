CREATE TABLE registry.school_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(40) NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_categories_code_format CHECK (code ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE TABLE registry.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  official_code varchar(40),
  name text NOT NULL,
  ownership text NOT NULL,
  level text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING_VERIFICATION',
  category_id uuid REFERENCES registry.school_categories(id) ON DELETE RESTRICT,
  county_id uuid REFERENCES geo.counties(id) ON DELETE RESTRICT,
  sub_county_id uuid REFERENCES geo.sub_counties(id) ON DELETE RESTRICT,
  ward_id uuid REFERENCES geo.wards(id) ON DELETE RESTRICT,
  location geography(Point, 4326),
  location_accuracy_m numeric(10,2),
  opened_on date,
  closed_on date,
  source_system text,
  source_record_id text,
  verified_at timestamptz,
  verified_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT schools_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT schools_ownership_valid CHECK (ownership IN ('PUBLIC', 'PRIVATE', 'COMMUNITY', 'FAITH_BASED', 'OTHER')),
  CONSTRAINT schools_level_valid CHECK (level IN ('EARLY_CHILDHOOD', 'PRIMARY', 'JUNIOR_SECONDARY', 'SECONDARY', 'TVET', 'OTHER')),
  CONSTRAINT schools_status_valid CHECK (status IN ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'CLOSED', 'ARCHIVED')),
  CONSTRAINT schools_location_accuracy_valid CHECK (location_accuracy_m IS NULL OR location_accuracy_m >= 0),
  CONSTRAINT schools_dates_valid CHECK (closed_on IS NULL OR opened_on IS NULL OR closed_on >= opened_on),
  CONSTRAINT schools_hierarchy_requires_parent CHECK ((ward_id IS NULL OR sub_county_id IS NOT NULL) AND (sub_county_id IS NULL OR county_id IS NOT NULL)),
  CONSTRAINT schools_sub_county_matches_county FOREIGN KEY (sub_county_id, county_id) REFERENCES geo.sub_counties(id, county_id) ON DELETE RESTRICT,
  CONSTRAINT schools_ward_matches_sub_county FOREIGN KEY (ward_id, sub_county_id) REFERENCES geo.wards(id, sub_county_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX schools_official_code_uq ON registry.schools (official_code) WHERE official_code IS NOT NULL;
CREATE UNIQUE INDEX schools_source_record_uq ON registry.schools (source_system, source_record_id) WHERE source_system IS NOT NULL AND source_record_id IS NOT NULL;
CREATE INDEX schools_name_idx ON registry.schools (lower(name));
CREATE INDEX schools_geography_idx ON registry.schools (county_id, sub_county_id, ward_id, status);
CREATE INDEX schools_location_gix ON registry.schools USING gist (location) WHERE location IS NOT NULL;

CREATE TABLE registry.school_registry_identifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  issuer text NOT NULL,
  identifier_type text NOT NULL,
  identifier_value text NOT NULL,
  valid_from date,
  valid_to date,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_identifier_nonempty CHECK (length(btrim(issuer)) > 0 AND length(btrim(identifier_type)) > 0 AND length(btrim(identifier_value)) > 0),
  CONSTRAINT school_identifier_dates_valid CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from),
  UNIQUE (issuer, identifier_type, identifier_value)
);
CREATE INDEX school_registry_identifiers_school_idx ON registry.school_registry_identifiers (school_id);

CREATE TABLE registry.school_academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  code varchar(30) NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'PLANNED',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_academic_years_dates_valid CHECK (ends_on >= starts_on),
  CONSTRAINT school_academic_years_status_valid CHECK (status IN ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  UNIQUE (school_id, code),
  UNIQUE (id, school_id)
);
CREATE INDEX school_academic_years_current_idx ON registry.school_academic_years (school_id, status, starts_on DESC);
