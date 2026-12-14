# Attendance service

Serves paginated student daily attendance and staff attendance records from the attendance-owned PostgreSQL schema. All administrative reads require a verified gateway principal with `attendance.read`; school and geographic scopes are enforced in the data query.

Routes through the API gateway:

- `GET /v1/admin/attendance/students`
- `GET /v1/admin/attendance/staff`

Both routes accept optional `schoolId`, `from`, and `to` filters plus `page` (default 1) and `pageSize` (default 25, max 100). Data submission is not exposed until the EduCBE source contract is approved.
