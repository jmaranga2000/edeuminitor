import assert from "node:assert/strict";
import test from "node:test";
import { CreateSchoolSchema, UpdateSchoolSchema } from "./school.js";
import { GeoSchoolQuerySchema } from "./geography.js";

const ids = {
  countyId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  subCountyId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  wardId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};

test("school registration validates geography, location pair and school attributes", () => {
  const result = CreateSchoolSchema.safeParse({
    name: "Example Test School",
    ownership: "PUBLIC",
    levels: ["PRIMARY"],
    instructionMode: "DAY",
    ...ids,
    physicalAddress: "Test Road, Sample Town",
    latitude: -1.2,
    longitude: 36.8,
  });
  assert.equal(result.success, true);
});

test("school registration rejects a partial coordinate pair", () => {
  const result = CreateSchoolSchema.safeParse({
    name: "Example Test School",
    ownership: "PUBLIC",
    levels: ["PRIMARY"],
    instructionMode: "DAY",
    ...ids,
    physicalAddress: "Test Road, Sample Town",
    latitude: -1.2,
  });
  assert.equal(result.success, false);
});

test("school updates reject empty changes", () => {
  assert.equal(UpdateSchoolSchema.safeParse({}).success, false);
});

test("viewport queries require all four valid bounds", () => {
  assert.equal(GeoSchoolQuerySchema.safeParse({ west: 33, south: -5, east: 42, north: 5 }).success, true);
  assert.equal(GeoSchoolQuerySchema.safeParse({ west: 33, east: 42 }).success, false);
  assert.equal(GeoSchoolQuerySchema.safeParse({ west: 42, south: -5, east: 33, north: 5 }).success, false);
});
