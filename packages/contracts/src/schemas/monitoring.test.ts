import assert from "node:assert/strict";
import test from "node:test";
import { MonitoringListQuerySchema } from "./monitoring.js";

test("monitoring list query applies bounded pagination defaults", () => {
  assert.deepEqual(MonitoringListQuerySchema.parse({}), { page: 1, pageSize: 25 });
  assert.equal(MonitoringListQuerySchema.parse({ page: "2", pageSize: "100" }).pageSize, 100);
});

test("monitoring list query rejects invalid ranges and oversized pages", () => {
  assert.equal(MonitoringListQuerySchema.safeParse({ pageSize: 101 }).success, false);
  assert.equal(MonitoringListQuerySchema.safeParse({ from: "2026-03-10", to: "2026-03-09" }).success, false);
  assert.equal(MonitoringListQuerySchema.safeParse({ from: "2026-02-30" }).success, false);
});
