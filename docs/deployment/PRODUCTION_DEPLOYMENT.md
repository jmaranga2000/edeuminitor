# Production Deployment

This document describes requirements, not a production-ready deployment. Local Compose credentials and HTTP endpoints are development-only.

Before production: approve domain ownership; confirm hosting/data-localization requirements and DPIA; provision separate dev/staging/production Vercel projects; configure Node.js 22, TLS 1.2+, WAF, secret management for AUTH_ENCRYPTION_KEY and integration keys, managed MongoDB replica set, Vercel Queues/Schedules, private object storage, network policies, centralized logs/metrics/traces, backup/PITR, disaster recovery, and least-privilege database roles. Configure EduMonitor local account provisioning, bootstrap the first administrator through the audited operator command, and confirm administrator MFA enrollment.

Run database migrations as controlled one-off operator jobs. Validate checksums and backups before applying. Do not have every application replica execute migrations at startup.

The supplied Docker Compose file is only for local development and must not be used as a production topology. Proposed go.ke names in the product brief require availability and authorization checks before use.
