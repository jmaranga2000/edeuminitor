# Production Deployment

This document describes requirements, not a production-ready deployment. Local Compose credentials and HTTP endpoints are development-only.

Before production: approve domain ownership; confirm hosting/data-localization requirements and DPIA; provision separate dev/staging/production projects; configure TLS 1.2+, WAF, OIDC, KMS-backed secrets, managed Postgres/PostGIS, Redis, RabbitMQ, private object storage, network policies, centralized logs/metrics/traces, backup/PITR, disaster recovery, and least-privilege database roles.

Run migrations as a controlled one-off operator job. Validate checksums and backups before applying. Do not have every application replica execute migrations at startup.

The supplied Docker Compose file is only for local development and must not be used as a production topology. Proposed go.ke names in the product brief require availability and authorization checks before use.
