-- Reference geography is intentionally empty until an authoritative source is approved.
CREATE TABLE geo.counties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(10) NOT NULL UNIQUE,
  name text NOT NULL,
  geom geometry(MultiPolygon, 4326),
  source_name text,
  source_version text,
  imported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT counties_code_nonempty CHECK (length(btrim(code)) > 0),
  CONSTRAINT counties_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT counties_geom_valid CHECK (geom IS NULL OR ST_IsValid(geom))
);
CREATE INDEX counties_name_idx ON geo.counties (lower(name));
CREATE INDEX counties_geom_gix ON geo.counties USING gist (geom) WHERE geom IS NOT NULL;

CREATE TABLE geo.sub_counties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  county_id uuid NOT NULL REFERENCES geo.counties(id) ON DELETE RESTRICT,
  code varchar(20) NOT NULL,
  name text NOT NULL,
  geom geometry(MultiPolygon, 4326),
  source_name text,
  source_version text,
  imported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sub_counties_code_nonempty CHECK (length(btrim(code)) > 0),
  CONSTRAINT sub_counties_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT sub_counties_geom_valid CHECK (geom IS NULL OR ST_IsValid(geom)),
  UNIQUE (county_id, code),
  UNIQUE (id, county_id)
);
CREATE INDEX sub_counties_county_name_idx ON geo.sub_counties (county_id, lower(name));
CREATE INDEX sub_counties_geom_gix ON geo.sub_counties USING gist (geom) WHERE geom IS NOT NULL;

CREATE TABLE geo.wards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_county_id uuid NOT NULL REFERENCES geo.sub_counties(id) ON DELETE RESTRICT,
  code varchar(20) NOT NULL,
  name text NOT NULL,
  geom geometry(MultiPolygon, 4326),
  source_name text,
  source_version text,
  imported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wards_code_nonempty CHECK (length(btrim(code)) > 0),
  CONSTRAINT wards_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT wards_geom_valid CHECK (geom IS NULL OR ST_IsValid(geom)),
  UNIQUE (sub_county_id, code),
  UNIQUE (id, sub_county_id)
);
CREATE INDEX wards_sub_county_name_idx ON geo.wards (sub_county_id, lower(name));
CREATE INDEX wards_geom_gix ON geo.wards USING gist (geom) WHERE geom IS NOT NULL;
