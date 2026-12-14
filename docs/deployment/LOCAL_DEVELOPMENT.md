# Local Development

1. Install Node.js 20.19+, pnpm 10, and Docker Desktop.
2. Copy .env.example to .env and replace the example values with unique local-only passwords.
3. Run pnpm install.
4. Run pnpm infra:up and wait for MongoDB, PostgreSQL, Redis, and RabbitMQ health checks. On a fresh PostgreSQL volume, the init script creates a separate least-privilege Keycloak database role and database; PostgreSQL is retained only for Keycloak.
5. Run pnpm db:seed to initialize MongoDB government roles and permissions.
6. Do not start the full workspace yet: registry, geospatial, integration, and event-processing services still use legacy PostgreSQL repositories, while the example environment is configured for MongoDB application data. Finish the application database migration before treating this configuration as runnable.

MongoDB is exposed on 27017, PostgreSQL on 5432, Redis on 6379, RabbitMQ AMQP/management on 5672/15672, and Keycloak on 8080. Do not expose these ports to public networks. The API gateway uses the configured service URLs for registry/geospatial/integration (ports 4101-4103) and attendance/enrollment/staff/finance services (ports 4104-4107).
