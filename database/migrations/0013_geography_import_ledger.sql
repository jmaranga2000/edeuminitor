CREATE TABLE geo.reference_data_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name text NOT NULL,
  source_version text NOT NULL,
  source_licence text NOT NULL,
  approval_reference text NOT NULL,
  dataset_checksum char(64) NOT NULL,
  counties_count integer NOT NULL,
  sub_counties_count integer NOT NULL,
  wards_count integer NOT NULL,
  imported_by uuid NOT NULL REFERENCES identity.government_users(id) ON DELETE RESTRICT,
  imported_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geography_import_counts_valid CHECK (counties_count = 47 AND sub_counties_count > 0 AND wards_count > 0),
  UNIQUE (source_name, source_version, dataset_checksum)
);
CREATE INDEX geography_import_history_idx ON geo.reference_data_imports (imported_at DESC);
