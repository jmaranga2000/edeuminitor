import { z } from "zod";

export const EventEnvelopeSchema = z.object({
  eventId: z.string().uuid(),
  eventType: z.string().regex(/^[a-z][a-z0-9]*(?:\.[a-z0-9_-]+)+\.v[1-9][0-9]*$/),
  eventVersion: z.number().int().positive(),
  occurredAt: z.string().datetime({ offset: true }),
  producedAt: z.string().datetime({ offset: true }),
  source: z.object({ system: z.string().min(1), integrationId: z.string().uuid().optional(), schoolId: z.string().uuid().optional() }),
  correlationId: z.string().uuid(),
  idempotencyKey: z.string().min(1).max(200),
  payload: z.record(z.string(), z.unknown()),
}).strict();

export type EventEnvelope = z.infer<typeof EventEnvelopeSchema>;
