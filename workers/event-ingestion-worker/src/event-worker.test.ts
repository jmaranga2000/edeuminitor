import assert from "node:assert/strict";
import test from "node:test";
import { retryCount } from "./event-worker.js";

test("first delivery starts with no retries", () => {
  assert.equal(retryCount(undefined), 0);
});

test("retry count accepts valid headers and treats invalid headers as exhausted", () => {
  assert.equal(retryCount(3), 3);
  assert.equal(retryCount(-1), 5);
  assert.equal(retryCount("3"), 5);
});
