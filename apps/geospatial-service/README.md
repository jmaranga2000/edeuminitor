# Geospatial Service

Owns geographic reference APIs and school map queries. Geography and school results are filtered by the authenticated principal's geographic scopes. School map results include active, approved schools with stored coordinates.

The operator importer accepts a complete GeoJSON snapshot in WGS84 / EPSG:4326 with counties.geojson, sub-counties.geojson, wards.geojson, and dataset-manifest.json. The manifest identifies the source, licence, approval reference, completeness, coordinate reference system, and each file's SHA-256 hash. PostGIS validates geometry constraints and school points against the resulting ward boundaries. The import requires an active MFA-enrolled national user with geography.manage permission and writes an audit event. It never downloads or invents source records.

Run npm run import-geography --workspace=@edumonitor/geospatial-service -- <approved-dataset-directory> only after the source and its use have been approved. Do not commit the data files or credentials.
