# Single Vercel deployment

EduMonitor deploys as one standard Next.js Vercel project from the repository root:

- The App Router serves the government portal and the versioned `/api/v1/*` API.
- API handlers call the domain services directly; there is no NestJS server or separate API deployment.
- Vercel Queues handles event delivery and Vercel Schedules periodically recovers pending MongoDB outbox entries.

## Vercel project setup

1. Connect the repository to one Vercel project and set **Root Directory** to the repository root (`.`).
2. Set **Framework Preset** to **Next.js**.
3. Use `npm run build` as the build command and keep the default `.next` output directory.
4. Attach the production domain to this project.
5. In Vercel, use the Node.js 22 runtime for the Next.js functions and enable Vercel Queues and Schedules for the project.
6. Remove or retire the previous portal/API projects only after this deployment and its production checks pass.

## Environment variables

Configure these for each Vercel environment:

- `MONGODB_URI`: an environment-specific MongoDB connection string. Allow network access from Vercel.
- `AUTH_ENCRYPTION_KEY`: a private 32-byte key encoded as 64 hexadecimal characters.
- `GOVERNMENT_PORTAL_ORIGIN`: the exact HTTPS origin of the portal, with no path or trailing slash. The portal uses it for session checks, and the API validates login and CSRF request origins.
- `SESSION_COOKIE_SECURE=true`: use secure cookies on HTTPS.
- `M2M_TOKEN_PRIVATE_KEY` and `M2M_TOKEN_PUBLIC_KEY`: signing and verification keys for machine integration tokens.
- `WEBHOOK_ENCRYPTION_KEY` and `WEBHOOK_ENCRYPTION_KEY_ID`: encryption configuration for registered webhook secrets.

`SESSION_IDLE_TTL_SECONDS`, `SESSION_ABSOLUTE_TTL_SECONDS`, `MONGODB_MAX_POOL_SIZE`, and `INTEGRATION_INGESTION_RATE_LIMIT` are optional overrides. Sessions and rate limits are stored in MongoDB; Redis is not used.

Vercel Queues uses the project's deployment identity; do not add queue credentials to source control. The `edumonitor-events` queue invokes the private event consumer. A 15-minute Vercel Schedule triggers the `edumonitor-outbox` publisher as recovery for interrupted post-response publishes. Messages are delivered at least once, retained for up to seven days, and deduplicated in the application inbox. Failed or poison messages are sent to `edumonitor-event-dead-letter`.

Do not define `NODE_ENV`; Vercel and Next.js set it. Do not set `SEED_LOGIN_ACCOUNTS=true` in Vercel. For Preview deployments, set `GOVERNMENT_PORTAL_ORIGIN` to the exact HTTPS origin being tested. Never paste environment-variable values, database URLs, or passwords into logs or support messages.

## Local development

Run `npm run infra:up`, then `npm run dev` from the repository root. Next.js serves both the portal and `/api/v1/*` routes on port 3000. To exercise Vercel Queue consumers locally, link the project with the Vercel CLI, pull its development environment, and run `vercel dev`; ordinary `next dev` does not emulate Vercel's queue triggers.

## Troubleshooting

- `GET /api/v1/health/live` should return `{"status":"ok"}`.
- A 404 for `/api/v1/...` usually means the Vercel project Root Directory or Framework Preset is incorrect, or the latest commit has not deployed.
- A 403 stating that the request origin is invalid means `GOVERNMENT_PORTAL_ORIGIN` does not exactly match the portal origin.
- A 5xx response means inspect the Vercel Function logs and confirm `MONGODB_URI`, MongoDB network access, and the authentication/integration keys.
- Queue events remain in the MongoDB outbox if publishing fails. Check the Vercel Queue consumer logs and the `edumonitor-event-dead-letter` topic for terminal failures.
- Remove `NODE_ENV` from all Vercel environment scopes before building; a manually configured `development` value causes `next build` to fail.
