# Kenya school location reference data

EduMonitor stores the 290 IEBC constituencies in its existing `SubCounty` collection so school records can keep the current county → sub-county → ward relationship. The selector should describe this level as **Constituency / sub-county** because the 290 records are electoral constituencies, not the 409 National Government administrative sub-counties.

## Sources

- County and constituency codes and names, plus the 2022 County Assembly Ward code/name list: Independent Electoral and Boundaries Commission (IEBC), *Registered Voters per County Assembly Ward, 2022 General Election*. The source transcription included here is `source/reference/iebc-2022-registered-voters-per-caw.txt`; voter totals are not copied to the imported database.
- Boundary geometry: *Administrative Wards in Kenya 1450*, American Red Cross, distributed through HDX, CC BY 4.0. The county and constituency outlines in the source bundle are derived by dissolving the ward polygons. Coordinates are WGS 84 / EPSG:4326.
- The adapted source bundle is from [DebunkTech/kenya-map](https://github.com/DebunkTech/kenya-map). Its `data/README.md` documents source lineage, code normalization, geometry checks, and source caveats. Boundary data retain their own source licenses; the repository code license does not replace those terms.

## Known source gaps

The IEBC 2022 reference contains 1,450 official wards. The available boundary bundle has polygons for 1,448 of them and two unmatched polygons. The prepared snapshot keeps all official ward names and codes and excludes the unmatched polygons:

- `0216` Sala — Mandera County, Lafey constituency
- `0756` Terik — Nandi County, Aldai constituency

The prepared geometry generator also found and removed three short local
self-crossing spikes, removed 100 consecutive duplicate vertices, and split
one point-touching ring into separate polygon components. It only repairs a
crossing when the intervening loop spans no more than 500 metres and at most
three edges; any larger or less local crossing stops generation for review.
The split preserves both polygon components. These checks keep MongoDB's
`2dsphere` indexes from rejecting the snapshot while leaving the remainder
of each boundary unchanged.

These two wards are included in the school selector with `geometry: null`. EduMonitor's school approval workflow checks the submitted GPS point against a ward polygon, so approval for a school assigned to either ward must wait until those official boundaries are supplied and reviewed. The import validator allows only these two missing ward geometries and rejects any other gap.

## Prepare and import

From the repository root, prepare the GeoJSON snapshot and its SHA-256 manifest:

```powershell
npm run data:prepare-kenya-geography
```

Then import it as a national geography administrator with an active MFA-enrolled account and the `geography.manage` permission:

```powershell
$env:GEOGRAPHY_IMPORT_ACTOR_ID = "<national-admin-user-uuid>"
npm run import-geography -- database/reference-data/kenya/iebc-2022
Remove-Item Env:GEOGRAPHY_IMPORT_ACTOR_ID
```

The importer uses `MONGODB_URI` from `.env.local` or the process environment, checks the source hashes, validates all 47 counties, 290 constituencies, and 1,450 wards, records the actor and source in the audit log, and refuses an import that would invalidate current school assignments or approved-school GPS checks.
