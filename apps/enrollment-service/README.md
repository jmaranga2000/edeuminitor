# Enrollment service

Serves paginated school enrollment snapshots and grade/stream/gender aggregate details from the enrollment-owned schema. Suppressed values remain null. Reads require a verified gateway principal with `enrollment.read`, with geographic scope applied in SQL.

Routes through the API gateway:

- `GET /v1/admin/enrollment/snapshots`
- `GET /v1/admin/enrollment/snapshots/:id`

The list accepts optional `schoolId`, `from`, and `to` filters plus bounded pagination. Data submission is not exposed until the EduCBE source contract is approved.
