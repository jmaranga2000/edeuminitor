# EduCBE Integration Boundary

EduCBE is the first planned source adapter, not a database dependency. The adapter will use EduCBE-authorized APIs and signed callbacks. It will not connect to, query, or mutate EduCBE PostgreSQL directly.

## Planned data categories

Aggregate attendance, enrollment snapshots, teaching/non-teaching staffing, staff attendance, fee structures, confirmed financial transactions, refunds, reversals, and school profile changes. Personally identifying student data is excluded unless an approved use case and data-sharing basis require it.

## Contract requirements before activation

- School registry mapping and unique integration identity.
- OAuth client credentials with narrow scopes and rotation/revocation lifecycle.
- Stable source identifiers, event IDs, version numbers, update timestamps, and cursor pagination.
- Transactional source outbox; HTTP publishing happens after source commit.
- Signed callback timestamps, HMAC verification, replay prevention, and idempotent callback handling.
- Reconciliation status and quality issue records; no silent overwrite.

## Monitoring read services

The EduMonitor API gateway now exposes geographically scoped read endpoints for student/staff attendance, enrollment snapshots, staff statistics/categories, fee structures, payment transactions, refunds, reversals, and reconciliation records. The endpoints read the normalized domain tables; they do not yet accept source data or trigger a reconciliation run.

The existing EduCBE repository is unchanged by this new application. Endpoint schemas, scheduled-fetch semantics, callback contracts, and credentials must be approved and tested before claiming an operational integration or enabling writes.
