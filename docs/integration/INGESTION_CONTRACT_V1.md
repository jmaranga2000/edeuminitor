# Inbound monitoring API — contract version 1

Base path: `/api/v1`. All writes accept one aggregate or source record per request. The machine client must first obtain a 15-minute bearer token from `POST /api/v1/auth/token`; tokens are checked for signature, expiry, integration status, school approval, and the required scope. Ingestion is limited to 120 requests per integration per minute through MongoDB-backed rate limiting.

| Endpoint | Required scope | Owning service |
| --- | --- | --- |
| `POST /api/v1/ingestion/attendance` | `attendance.write` | attendance |
| `POST /api/v1/ingestion/staff-attendance` | `staff.write` | attendance |
| `POST /api/v1/ingestion/enrollment` | `enrollment.write` | enrollment |
| `POST /api/v1/ingestion/staff` | `staff.write` | staff |
| `POST /api/v1/ingestion/fee-structures` | `finance.write` | finance |
| `POST /api/v1/ingestion/finance/transactions` | `finance.transactions.write` | finance |
| `POST /api/v1/ingestion/finance/summaries` | `finance.write` | finance |

All requests use `Content-Type: application/json` and an `Authorization: Bearer <token>` header. The school and system identities are taken from the verified token; clients cannot select a different school in the payload.

## Idempotency and corrections

Every request has `contractVersion: 1` and a stable `idempotencyKey`. Repeating the same key and payload returns the original receipt with `duplicate: true`. Reusing the key with a different payload returns HTTP 409. Accepted writes, their receipt, sync log, integration health update, and versioned MongoDB outbox event share one transaction; MongoDB must run as a replica set. The Next.js deployment publishes the outbox to Vercel Queues with bounded retries and dead-letter handling. Delivery remains at least once; consumers deduplicate by event idempotency key.

Attendance is one daily grade/stream aggregate per request. A changed report for an existing date requires a new key and a `correctionReason` of at least five characters. The prior aggregate is retained in the monitoring correction history before the current value is revised. Enrollment, staff, fees, financial summaries, and transactions are immutable snapshots/records; a duplicate or changed source identity is rejected instead of silently overwriting history.

## Payload fields

The authoritative Zod definitions are in `src/shared/contracts/schemas/ingestion.ts`.

- Attendance: academic year, date, grade/stream, enrolled, present, absent, late, excused, and unknown counts. Counts are bounded and cross-checked; late cannot exceed present.
- Staff attendance: date, staff category, total, present, absent, on-leave, and unknown counts.
- Enrollment: source snapshot ID, academic year, as-of date, optional total, and grade/gender rows. Suppressed values remain `null` with a reason; named learners are not accepted.
- Staff: source snapshot ID, academic year, as-of date, and staff category/employment/gender aggregates. Suppressed counts remain `null` with a reason.
- Fee structures: source record ID, academic year, effective dates, currency, status, and fee items. Amounts are decimal strings with at most two fractional digits.
- Finance transactions: external transaction ID, academic year, transaction type, channel, amount, status, timestamp, optional fee structure source ID, and optional SHA-256 student reference hash. Names and un-hashed student IDs are rejected. Pending and failed payments are retained as reported but must not be counted as confirmed collections.
- Finance summaries: source record ID, academic year, reporting period, currency, and independently nullable expected, confirmed collection, refund, reversal, and outstanding amounts. Null is preserved as missing information.

Accepted responses have this shape:

```json
{
  "receiptId": "uuid",
  "resourceType": "student_attendance",
  "resourceId": "uuid",
  "duplicate": false
}
```

## Current implementation boundary

These push endpoints, Mongo persistence, transactional monitoring outbox, and managed-queue publisher path are implemented in source. The EduCBE source-side OAuth client/mappers/outbox publisher, scheduled pull synchronization, callback consumer, and reconciliation execution have not been completed. The local school-system folders use MongoDB/Mongoose; no approved source payload mapping, production credentials, callback registration, or sandbox confirmation was supplied. Do not treat this contract as government-approved or as an end-to-end tested integration until owners approve it and runtime validation succeeds.
