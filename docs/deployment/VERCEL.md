# Vercel Projects

EduMonitor is deployed as multiple Vercel Projects connected to the same monorepo. Configure each project with its own Root Directory; do not deploy all workspaces as one Vercel project.

## Portal project

- Root Directory: `app`
- Framework: Next.js
- Set `API_GATEWAY_URL` to the API Gateway deployment origin, for example `https://<api-gateway-domain>`. Use the origin only, without `/v1` or a trailing slash.
- Include workspace source outside the Root Directory so `@edumonitor/contracts` and root lock/workspace files are available during install and build.

The portal rewrites `/api/v1/*` requests to `API_GATEWAY_URL/v1/*`. On Vercel, a missing or localhost API URL now stops the portal build with a configuration error instead of silently routing sign-in to localhost.

## API Gateway project

- Root Directory: `apps/api-gateway`
- Framework: NestJS
- Build Command: `npm run build` (the gateway builds its workspace packages before compiling its function)
- Include workspace source outside the Root Directory for `packages/*`.
- Set `GOVERNMENT_PORTAL_ORIGIN` to the portal deployment's exact HTTPS origin, with no trailing slash.
- Configure `MONGODB_URI` for the intended database. Redis is optional and not needed by the API services.
- Set `SESSION_COOKIE_SECURE=true` for HTTPS.
- Set `AUTH_ENCRYPTION_KEY` as a private 32-byte key encoded as 64 hex characters. Use a deployment-specific secret; do not copy the local development key.

The API checks the browser request's Origin against `GOVERNMENT_PORTAL_ORIGIN`. A mismatch rejects sign-in even when the email and password are correct.

## Troubleshooting sign-in

In the Vercel dashboard, check the Production environment variables for both projects, then redeploy each project after changing them. In the portal project's deployment logs, confirm the build used the API Gateway origin. In the API Gateway project's runtime logs, inspect the login request for workspace-package resolution, MongoDB, origin, or password errors. Never paste secret environment values or temporary passwords into logs or support messages.
