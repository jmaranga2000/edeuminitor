import assert from "node:assert/strict";
import test from "node:test";
import { canonicalJson, eventEnvelopeChecksum, outboxRetryDelaySeconds } from "./event-utils.js";
import type { EventEnvelope } from "../contracts/index.ts";

const envelope: EventEnvelope = {
  eventId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  eventType: "school.registration.approved.v1",
  eventVersion: 1,
  occurredAt: "2026-01-01T00:00:00.000Z",
  producedAt: "2026-01-01T00:00:00.000Z",
  source: { system: "school-registry", schoolId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
  correlationId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  idempotencyKey: "school-review:dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  payload: { approvalStatus: "APPROVED", schoolId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
};

test("event checksums are stable across JSON object key order", () => {
  const first = eventEnvelopeChecksum(envelope);
  const second = eventEnvelopeChecksum({
    ...envelope,
    source: { schoolId: envelope.source.schoolId, system: envelope.source.system },
    payload: { schoolId: envelope.payload.schoolId, approvalStatus: envelope.payload.approvalStatus },
  });
  assert.equal(first, second);
  assert.equal(canonicalJson({ b: 2, a: 1 }), '{"a":1,"b":2}');
});

test("outbox retry delay grows exponentially and is capped", () => {
  assert.equal(outboxRetryDelaySeconds(1), 2);
  assert.equal(outboxRetryDelaySeconds(4), 16);
  assert.equal(outboxRetryDelaySeconds(12), 900);
  assert.throws(() => outboxRetryDelaySeconds(0), RangeError);
});
