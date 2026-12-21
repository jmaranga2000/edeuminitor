# Local Development

1. Install dependencies with `npm ci`.
2. Copy the root `.env.example` to `.env.local`. Keep `SEED_LOGIN_ACCOUNTS=true` for local seeded accounts. Do not store `NODE_ENV` in `.env.local`; set it to `development` only in the shell that runs `npm run db:seed` (for PowerShell, `$env:NODE_ENV = "development"`).
3. Set `MONGODB_URI` and a private `AUTH_ENCRYPTION_KEY` in the root `.env.local`. The Next.js app and maintenance scripts load environment values from the repository root. Authentication state and rate limits are stored in MongoDB.
4. Generate the key with `openssl rand -hex 32`.
5. Start MongoDB with `npm run infra:up`.
6. Run npm run db:seed. It seeds roles and creates local invited accounts with random temporary passwords, printed once in the terminal. Save them securely.
7. Start the Next.js portal and API with `npm run dev`. Seeded users must change their password at first sign-in. National and integration administrators must also enroll an authenticator.

Seeded emails default to admin@edumonitor.local, officer@edumonitor.local, finance@edumonitor.local, analyst@edumonitor.local, auditor@edumonitor.local, and integrations@edumonitor.local. Override them with the corresponding SEED_*_EMAIL variables in .env.local. The seed command never resets passwords or modifies accounts that already exist. It refuses remote MongoDB hosts unless ALLOW_REMOTE_LOGIN_SEED=true is set explicitly for an isolated development/test database.

For an environment without local demo accounts, set SEED_LOGIN_ACCOUNTS=false, run npm run db:seed:roles, then bootstrap the initial administrator with BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, and npm run auth:bootstrap-admin. These root database commands load the root .env.local file. Do not enable SEED_LOGIN_ACCOUNTS outside development or test.

The local Compose stack exposes MongoDB on port 27017 only. Queue-triggered jobs require a linked Vercel project and `vercel dev`; the ordinary Next.js development server does not emulate Vercel Queues or Schedules. Legacy Redis, RabbitMQ, and `EDUMONITOR_BACKGROUND_WORKERS` variables are no longer used.
