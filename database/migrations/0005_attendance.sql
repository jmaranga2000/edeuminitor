CREATE TABLE attendance.attendance_submission_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id uuid NOT NULL REFERENCES integrations.school_integrations(id) ON DELETE RESTRICT,
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL,
  attendance_date date NOT NULL,
  source_submission_id text NOT NULL,
  idempotency_key text NOT NULL,
  payload_checksum char(64) NOT NULL,
  status text NOT NULL DEFAULT 'RECEIVED',
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  records_received integer NOT NULL DEFAULT 0,
  records_accepted integer NOT NULL DEFAULT 0,
  records_rejected integer NOT NULL DEFAULT 0,
  error_summary text,
  CONSTRAINT attendance_submission_status_valid CHECK (status IN ('RECEIVED', 'PROCESSING', 'ACCEPTED', 'PARTIAL', 'REJECTED', 'FAILED')),
  CONSTRAINT attendance_submission_counts_nonnegative CHECK (records_received >= 0 AND records_accepted >= 0 AND records_rejected >= 0),
  CONSTRAINT attendance_submission_completion_valid CHECK (processed_at IS NULL OR processed_at >= received_at),
  CONSTRAINT attendance_submission_idempotency_nonempty CHECK (length(btrim(idempotency_key)) > 0),
  UNIQUE (integration_id, idempotency_key),
  UNIQUE (school_id, source_submission_id),
  UNIQUE (id, school_id),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES registry.school_academic_years(id, school_id) ON DELETE RESTRICT,
  FOREIGN KEY (integration_id, school_id) REFERENCES integrations.school_integrations(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX attendance_submission_school_date_idx ON attendance.attendance_submission_records (school_id, attendance_date DESC);
CREATE INDEX attendance_submission_status_idx ON attendance.attendance_submission_records (status, received_at);

CREATE TABLE attendance.attendance_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL,
  attendance_date date NOT NULL,
  grade_code text NOT NULL,
  stream_code text NOT NULL DEFAULT '',
  enrolled_count integer NOT NULL,
  present_count integer NOT NULL,
  absent_count integer NOT NULL,
  late_count integer NOT NULL DEFAULT 0,
  excused_count integer NOT NULL DEFAULT 0,
  unknown_count integer NOT NULL DEFAULT 0,
  source_submission_id uuid,
  revision integer NOT NULL DEFAULT 1,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_daily_counts_nonnegative CHECK (enrolled_count >= 0 AND present_count >= 0 AND absent_count >= 0 AND late_count >= 0 AND excused_count >= 0 AND unknown_count >= 0),
  CONSTRAINT attendance_daily_counts_bounded CHECK (present_count + absent_count + excused_count + unknown_count <= enrolled_count),
  CONSTRAINT attendance_daily_late_subset CHECK (late_count <= present_count),
  CONSTRAINT attendance_daily_grade_nonempty CHECK (length(btrim(grade_code)) > 0),
  CONSTRAINT attendance_daily_revision_positive CHECK (revision > 0),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES registry.school_academic_years(id, school_id) ON DELETE RESTRICT,
  FOREIGN KEY (source_submission_id, school_id) REFERENCES attendance.attendance_submission_records(id, school_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX attendance_daily_natural_key_uq ON attendance.attendance_daily (school_id, academic_year_id, attendance_date, grade_code, stream_code);
CREATE INDEX attendance_daily_school_date_idx ON attendance.attendance_daily (school_id, attendance_date DESC);
CREATE INDEX attendance_daily_date_grade_idx ON attendance.attendance_daily (attendance_date, grade_code);

CREATE TABLE attendance.attendance_correction_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_daily_id uuid NOT NULL REFERENCES attendance.attendance_daily(id) ON DELETE RESTRICT,
  corrected_by uuid,
  correction_reason text NOT NULL,
  before_state jsonb NOT NULL,
  after_state jsonb NOT NULL,
  corrected_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_correction_reason_nonempty CHECK (length(btrim(correction_reason)) > 0)
);
CREATE INDEX attendance_correction_history_record_idx ON attendance.attendance_correction_history (attendance_daily_id, corrected_at DESC);

CREATE TABLE attendance.staff_attendance_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  attendance_date date NOT NULL,
  staff_category_code text NOT NULL,
  total_count integer NOT NULL,
  present_count integer NOT NULL,
  absent_count integer NOT NULL,
  on_leave_count integer NOT NULL DEFAULT 0,
  unknown_count integer NOT NULL DEFAULT 0,
  source_submission_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_attendance_counts_valid CHECK (total_count >= 0 AND present_count >= 0 AND absent_count >= 0 AND on_leave_count >= 0 AND unknown_count >= 0 AND present_count + absent_count + on_leave_count + unknown_count <= total_count),
  CONSTRAINT staff_attendance_category_nonempty CHECK (length(btrim(staff_category_code)) > 0),
  UNIQUE (school_id, attendance_date, staff_category_code),
  FOREIGN KEY (source_submission_id, school_id) REFERENCES attendance.attendance_submission_records(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX staff_attendance_school_date_idx ON attendance.staff_attendance_daily (school_id, attendance_date DESC);
