CREATE TABLE enrollment.student_enrollment_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES registry.schools(id) ON DELETE RESTRICT,
  academic_year_id uuid NOT NULL,
  as_of_date date NOT NULL,
  source_system text NOT NULL,
  source_snapshot_id text NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'RECEIVED',
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  data_quality_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT enrollment_snapshot_status_valid CHECK (status IN ('RECEIVED', 'PROCESSING', 'ACCEPTED', 'PARTIAL', 'REJECTED', 'FAILED')),
  CONSTRAINT enrollment_snapshot_completion_valid CHECK (processed_at IS NULL OR processed_at >= received_at),
  UNIQUE (school_id, source_system, source_snapshot_id),
  UNIQUE (school_id, idempotency_key),
  FOREIGN KEY (academic_year_id, school_id) REFERENCES registry.school_academic_years(id, school_id) ON DELETE RESTRICT
);
CREATE INDEX enrollment_snapshot_school_date_idx ON enrollment.student_enrollment_snapshots (school_id, as_of_date DESC);

CREATE TABLE enrollment.school_grade_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES enrollment.student_enrollment_snapshots(id) ON DELETE RESTRICT,
  grade_code text NOT NULL,
  stream_code text NOT NULL DEFAULT '',
  gender_code text NOT NULL DEFAULT 'NOT_REPORTED',
  enrolled_count integer,
  active_count integer,
  withdrawn_count integer,
  is_suppressed boolean NOT NULL DEFAULT false,
  suppression_reason text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT grade_enrollment_counts_nonnegative CHECK ((enrolled_count IS NULL OR enrolled_count >= 0) AND (active_count IS NULL OR active_count >= 0) AND (withdrawn_count IS NULL OR withdrawn_count >= 0)),
  CONSTRAINT grade_enrollment_suppression_consistent CHECK ((is_suppressed AND enrolled_count IS NULL AND active_count IS NULL AND withdrawn_count IS NULL) OR (NOT is_suppressed AND enrolled_count IS NOT NULL)),
  CONSTRAINT grade_enrollment_grade_nonempty CHECK (length(btrim(grade_code)) > 0),
  UNIQUE (snapshot_id, grade_code, stream_code, gender_code)
);
CREATE INDEX school_grade_enrollments_snapshot_grade_idx ON enrollment.school_grade_enrollments (snapshot_id, grade_code);
