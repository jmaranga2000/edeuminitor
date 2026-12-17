import assert from "node:assert/strict";
import test from "node:test";
import { canManageSchoolLocation, geographyScopePredicate } from "./geo-scope.js";
import { GeographyScopeSchema } from "./principal.js";

const countyId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const subCountyId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const wardId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

test("school queries are denied when the principal has no geography scope", () => {
  assert.deepEqual(geographyScopePredicate("COUNTY", "s", []), { sql: "FALSE", values: [] });
});

test("county-scoped school query binds the county ID", () => {
  const scope = GeographyScopeSchema.parse({ level: "COUNTY", countyId });
  assert.deepEqual(geographyScopePredicate("COUNTY", "s", [scope]), {
    sql: "(s.id = $1)",
    values: [countyId],
  });
});

test("national scope is explicit and does not create an unbound parameter", () => {
  const scope = GeographyScopeSchema.parse({ level: "NATIONAL" });
  assert.deepEqual(geographyScopePredicate("COUNTY", "s", [scope]), { sql: "TRUE", values: [] });
});

test("scope aliases cannot inject SQL", () => {
  assert.throws(() => geographyScopePredicate("COUNTY", "s; DROP TABLE registry.schools", []), /Invalid SQL alias/);
});

test("school managers can only create within their assigned geographic level", () => {
  const scope = GeographyScopeSchema.parse({ level: "SUB_COUNTY", subCountyId });
  assert.equal(canManageSchoolLocation([scope], { countyId, subCountyId, wardId }), true);
  assert.equal(canManageSchoolLocation([], { countyId, subCountyId, wardId }), false);
});
