# Local Development

1. Install dependencies with npm ci.
2. Copy .env.example to .env and set Redis/RabbitMQ credentials plus a private AUTH_ENCRYPTION_KEY. Generate the key with openssl rand -hex 32.
3. Start MongoDB, Redis, and RabbitMQ with npm run infra:up.
4. Seed roles with npm run db:seed.
5. Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_NAME, then run npm run auth:bootstrap-admin. Save the one-time temporary password.
6. Start the portal and monolith API with npm run dev. The first sign-in requires a new password and TOTP enrollment for the initial administrator.

The local Compose stack exposes MongoDB on 27017, Redis on 6379, and RabbitMQ AMQP/management on 5672/15672. Do not expose these ports to public networks. Keycloak and PostgreSQL are not required by the runtime.
