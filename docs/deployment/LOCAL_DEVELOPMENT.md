# Local Development

1. Install dependencies with npm ci.
2. Copy .env.example to .env.local. Keep NODE_ENV=development and SEED_LOGIN_ACCOUNTS=true for local seeded accounts.
3. Set Redis/RabbitMQ credentials plus a private AUTH_ENCRYPTION_KEY. Generate the key with openssl rand -hex 32.
4. Start MongoDB, Redis, and RabbitMQ with npm run infra:up.
5. Run npm run db:seed. It seeds roles and creates local invited accounts with random temporary passwords, printed once in the terminal. Save them securely.
6. Start the portal and monolith API with npm run dev. Seeded users must change their password at first sign-in. National and integration administrators must also enroll an authenticator.

Seeded emails default to admin@edumonitor.local, officer@edumonitor.local, finance@edumonitor.local, analyst@edumonitor.local, auditor@edumonitor.local, and integrations@edumonitor.local. Override them with the corresponding SEED_*_EMAIL variables in .env.local.local.local. The seed command never resets passwords or modifies accounts that already exist. It refuses remote MongoDB hosts unless ALLOW_REMOTE_LOGIN_SEED=true is set explicitly for an isolated development/test database.

For an environment without local demo accounts, set SEED_LOGIN_ACCOUNTS=false, run npm run db:seed:roles, then bootstrap the initial administrator with BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, and npm run auth:bootstrap-admin. Do not enable SEED_LOGIN_ACCOUNTS outside development or test.

The local Compose stack exposes MongoDB on 27017, Redis on 6379, and RabbitMQ AMQP/management on 5672/15672. Do not expose these ports to public networks. Keycloak and PostgreSQL are not required by the runtime.
