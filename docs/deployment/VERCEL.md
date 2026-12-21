# Single Vercel deployment

EduMonitor deploys as one standard Next.js Vercel project from the repository root:

- The App Router serves the government portal.
- `src/pages/api/[[...path]].ts` forwards `/api/*` requests into the NestJS API monolith.
- Vercel builds and deploys the portal and API together. There is no Vercel Services configuration or separate API deployment.

## Vercel project setup

1. Connect the repository to one Vercel project and set **Root Directory** to the repository root (`.`).
2. Set **Framework Preset** to **Next.js**, not **Services**.
3. Use `npm run build` as the build command and keep the default `.next` output directory. This compiles the Nest runtime before Next.js builds the catch-all API route.
4. Attach the production domain to this project.
5. Remove or retire old Vercel projects that deploy `src/app` and `src/api` independently after the unified deployment has been verified.

The API is a Next.js Pages API catch-all that initializes the existing Nest application in the same Vercel deployment. Local development continues to run the portal and Nest gateway as separate processes.

## Environment variables

Configure these for each Vercel environment that you deploy:

- `MONGODB_URI`: an environment-specific MongoDB connection string. Allow network access from Vercel.
- `AUTH_ENCRYPTION_KEY`: a private 32-byte key encoded as 64 hexadecimal characters.
- `GOVERNMENT_PORTAL_ORIGIN`: the exact HTTPS origin of the portal, with no path or trailing slash. The portal uses it for the server-side session check, and the API validates login request origins.
- `SESSION_COOKIE_SECURE=true`: use secure cookies on HTTPS.
- `EDUMONITOR_BACKGROUND_WORKERS=false`: keep long-running RabbitMQ consumers disabled in Vercel Functions.

`SESSION_IDLE_TTL_SECONDS`, `SESSION_ABSOLUTE_TTL_SECONDS`, `MONGODB_MAX_POOL_SIZE`, and `TRUST_PROXY_HOPS` are optional overrides. `REDIS_URL` is optional and is not required for authentication or API startup.

Do not define `NODE_ENV`; Vercel and Next.js set it. Do not set `SEED_LOGIN_ACCOUNTS=true` in Vercel. Do not set `EDUMONITOR_API_URL` or `EDUMONITOR_VERCEL_SERVICES`; they were only used by the former multi-service deployment.

For Preview deployments, set `GOVERNMENT_PORTAL_ORIGIN` to the exact HTTPS origin being tested. Never paste environment-variable values, database URLs, or passwords into logs or support messages.

## Local development

Run `npm run dev` from the repository root. Next.js serves the portal and rewrites `/api/v1/*` to the local Nest gateway's `/v1/*` routes. In production, the same `/api/v1/*` requests are handled by the Next.js API catch-all.

## Troubleshooting

- `GET /api/v1/health/live` should return `{"status":"ok"}`.
- A 404 for `/api/v1/...` usually means the Vercel project Root Directory or Framework Preset is incorrect, or the latest commit has not deployed.
- A 403 stating that the request origin is invalid means `GOVERNMENT_PORTAL_ORIGIN` does not exactly match the portal origin.
- A 5xx response means inspect the Vercel Function logs and confirm `MONGODB_URI`, MongoDB network access, and `AUTH_ENCRYPTION_KEY`.
- Remove `NODE_ENV` from all Vercel environment scopes before building; a manually configured `development` value causes `next build` to fail.
