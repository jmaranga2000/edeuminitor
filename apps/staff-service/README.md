# Staff service

Serves paginated staff snapshots grouped by configured staff category, employment status, and gender, plus the active staff-category reference list. Suppressed values remain null. Reads require a verified gateway principal with `staff.read`, and geographic scope is enforced in SQL.

Routes through the API gateway:

- `GET /v1/admin/staff/snapshots`
- `GET /v1/admin/staff/categories`

Snapshots accept optional `schoolId`, `from`, and `to` filters and bounded pagination. Student and staff attendance records are served by the attendance service. Data submission is not exposed until the EduCBE source contract is approved.
