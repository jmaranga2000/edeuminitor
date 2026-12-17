# EduMonitor Kenya

EduMonitor is a national education monitoring and reporting platform, separate from EduCBE. EduCBE remains a school-management source; EduMonitor receives approved data through its APIs and events and never connects to a school database directly.

## Architecture

EduMonitor uses a modular monolith backend. The Next.js government portal is the web client. One NestJS application hosts the government API, school registry, geography, integrations, attendance, enrollment, staff, and finance modules in one process. Controllers call domain services directly; the API does not proxy requests to separately deployed domain services.

The API monolith uses MongoDB through Mongoose for government identity, school registry, geography, integrations, audit, monitoring, finance snapshots, and event inbox/outbox data. MongoDB is the only EduMonitor application database. Redis supports opaque browser sessions, rate limits, and machine authentication. RabbitMQ remains the durable event broker. Government users sign in with EduMonitor-managed email/password accounts; Redis-backed server sessions carry the RBAC principal and geographic scopes. Privileged roles enroll a local TOTP authenticator. Keycloak and external OIDC are not used. See the architecture decision in docs/architecture/ARCHITECTURE.md and identity security guide in docs/security/PHASE_3_IDENTITY.md.

## Getting started

~~~sh
npm ci
npm run infra:up
npm run db:seed
npm run dev
~~~

Copy .env.example to .env.local before seeding. In development, SEED_LOGIN_ACCOUNTS=true creates local accounts for the national administrator, education officer, finance officer, data analyst, auditor, and integration administrator. The seed command generates a different random temporary password for every new account and prints each password once. Save the output securely; all accounts require a password change at first sign-in, and administrator roles also require authenticator enrollment. Re-running the seed does not reset existing passwords or roles. Regional accounts are not seeded until approved geography is imported.

Set a private AUTH_ENCRYPTION_KEY before enrolling administrator authenticators. Generate it with openssl rand -hex 32. For a controlled environment where local seeded accounts are disabled, set SEED_LOGIN_ACCOUNTS=false, seed roles with npm run db:seed:roles, then use BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_NAME with npm run auth:bootstrap-admin. Start local infrastructure with npm run infra:up; set EDUMONITOR_BACKGROUND_WORKERS=true when RabbitMQ is available and the in-process event consumer should start.

All source folders share the root `package.json`, `tsconfig.json`, lockfile, and `node_modules`. The portal and API modules are started together from the repository root:

All application code lives under the single `src/` directory: `src/app/` contains the Next.js portal; `src/api/` contains the NestJS gateway and auth; `src/domains/` contains the domain modules; `src/shared/` contains shared auth, contracts, database, geography, messaging, and security code; `src/workers/` contains background worker code; and `src/scripts/` contains maintenance and seed scripts. SQL migrations and infrastructure configuration remain in their dedicated root folders.

~~~sh
npm run typecheck
npm run build
npm run test
~~~

## Current milestone

The modular monolith keeps the current versioned integration API, scoped government access, transactional ingestion receipts, MongoDB outbox events, and direct domain APIs. The government portal currently covers school registry, geography, and integration management. Monitoring dashboards, approved reference geography, authorized source integration validation, financial reconciliation, and production deployment remain unfinished. No school/geography sample data or successful external integration is fabricated.

## External systems

EduCBE and other approved school systems remain separate external systems. Their source adapters publish only approved data to EduMonitor; they are not moved into this monolith.
