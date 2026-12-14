ALTER TABLE eventing.event_outbox
  ADD COLUMN source_system text NOT NULL DEFAULT 'edumonitor',
  ADD COLUMN source_integration_id uuid,
  ADD COLUMN source_school_id uuid,
  ADD CONSTRAINT event_outbox_source_system_nonempty CHECK (length(btrim(source_system)) > 0);

CREATE INDEX event_outbox_publishing_lease_idx
  ON eventing.event_outbox (next_attempt_at)
  WHERE status = 'PUBLISHING';
