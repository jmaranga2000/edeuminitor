# Single Vercel project

EduMonitor is configured to deploy from one Vercel project and one public domain using Vercel Services. The project contains two build services:

- `portal` builds the Next.js government portal from `src/app/`.
- `api` builds the NestJS API monolith from `src/api/`. That Nest app composes the registry, geography, integrations, attendance, enrollment, staff, finance, and auth modules.

The repository has one root `package.json`, `tsconfig.json`, and npm lockfile; application folders contain source code only. Local development installs one root `node_modules`. Vercel builds the portal and API in separate service build environments, each using the root manifest and lockfile. The root `vercel.json` routes `/api/*` to the API service and all other paths to the portal. Both are part of one deployment, share project environment variables, and use the same public domain. Vercel Services is currently in Beta.

All application code is under the same root `src/` folder. Both Vercel services use the repository root (`.`) as their service root, so they share the same package manifest and TypeScript configuration. The portal builds from `src/app/`; the NestJS API entrypoint is `src/api/main.ts`.

Keep the portal's Vercel Output Directory at its default (`.next`) and let `vercel.json` run `npm run build:portal`. The portal build uses Next.js 16's default Turbopack pipeline; do not append `--webpack` or configure a custom output directory.

## Vercel project setup

1. Use the current portal Vercel project as the unified project so its existing domain stays attached. A fresh project is optional if you want to verify the migration before switching the domain.
2. Set the project's Root Directory to the repository root (`.`). Both service roots are already declared as `.` in `vercel.json`.
3. Set the Framework Preset to **Services** and let the root `vercel.json` control service builds and routing. Vercel requires both the Services preset and the `services` configuration block.
4. Enable Vercel Services for the project if the dashboard prompts for access. Use the current Vercel CLI for local `vercel dev`.
5. Keep the portal's production domain attached to this project. Configure that exact origin below.
6. Set the API's required environment variables on this project, redeploy, and verify sign-in. Retire the separate API Gateway project after the combined deployment works.

Vercel Services routes `/api/v1/...` to the API service without removing the `/api` prefix. The gateway therefore serves `/api/v1/...` on Vercel and retains `/v1/...` for local development. Browser API requests stay same-origin. The portal uses a private service binding for its server-side session check.

## Environment variables

Set these on the single Vercel project for the appropriate Production, Preview, and Development environments. Services share the project's variables.

Do not define `NODE_ENV` in Vercel. Vercel and Next.js select the correct value for each build. If `NODE_ENV=development` is present in the Vercel project's environment variables, delete that variable from every environment scope (Production, Preview, and Development), then redeploy. `NODE_ENV=development` belongs only in the local `.env.local` file used by development and seed scripts.

- `MONGODB_URI`: MongoDB connection string for this environment.
- `AUTH_ENCRYPTION_KEY`: deployment-specific 32-byte key encoded as 64 hexadecimal characters.
- `GOVERNMENT_PORTAL_ORIGIN`: exact HTTPS origin of the portal, such as `https://digidwel.com`, with no path or trailing slash. The API validates this against the login request's `Origin` header.
- `SESSION_COOKIE_SECURE=true`: use secure cookies on HTTPS.
- `EDUMONITOR_VERCEL_SERVICES=true`: make the gateway serve the `/api/v1/...` path delivered by Vercel Services.
- `SESSION_IDLE_TTL_SECONDS` and `SESSION_ABSOLUTE_TTL_SECONDS`: session lifetime settings, if overriding defaults.
- `MONGODB_MAX_POOL_SIZE`: optional MongoDB pool size override.
- `REDIS_URL`: optional. Redis is not required for authentication or API startup.
- `EDUMONITOR_BACKGROUND_WORKERS=false`: keep long-running RabbitMQ consumers disabled in Vercel Functions.

The portal's server-side session check uses the `EDUMONITOR_API_URL` service binding generated from `vercel.json`. Do not set `EDUMONITOR_API_URL` manually; the service binding supplies it. The old `API_GATEWAY_URL` setting is not used by this deployment.

For authenticated Preview deployments, set `GOVERNMENT_PORTAL_ORIGIN` to the exact preview origin being tested. The strict origin check rejects a mismatch.

## Local development

Run `npm run dev` from the repository root to start the portal and API gateway. The Next.js rewrite sends `/api/v1/*` to the local gateway's `/v1/*` routes. To exercise Vercel's shared-domain service routing locally, use `npx vercel@latest dev` from the repository root with `EDUMONITOR_VERCEL_SERVICES=true` in that process environment.

## Troubleshooting sign-in

- A 404 for `/api/v1/auth/login` usually means the Vercel project Root Directory is not the repository root, Vercel Services routing was not enabled, or the latest root `vercel.json` has not been deployed.
- A 403 stating that the request origin is invalid means `GOVERNMENT_PORTAL_ORIGIN` does not exactly match the portal origin.
- A 5xx error means inspect the API service logs and confirm the MongoDB connection string and network access allow Vercel.
- In Vercel, redeploy after changing project environment variables. Never paste secret environment values or temporary passwords into logs or support messages.
