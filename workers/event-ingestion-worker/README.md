# event-ingestion-worker

Consumes versioned event envelopes from the durable event-ingestion queue, inserts them into the event inbox, and acknowledges only after database processing. It also publishes pending outbox records with publisher confirms and marks them published only after broker confirmation.
