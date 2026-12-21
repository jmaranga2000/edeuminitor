# EduMonitor Kenya

EduMonitor is a national education monitoring and reporting platform, separate from EduCBE. EduCBE remains a school-management source; EduMonitor receives approved data through its APIs and events and never connects to a school database directly.

## Architecture

EduMonitor is a Next.js modular monolith. The App Router serves both the government portal and the versioned government/integration API. Route handlers call the school registry, geography, integration, attendance, enrollment, staff, and finance services directly; there is no separate NestJS API or domain deployment.

MongoDB through Mongoose stores government identity, opaque browser sessions, rate limits, registry, geography, integrations, audit, monitoring, finance snapshots, and event inbox/outbox data. Vercel Queues delivers background events; Vercel Schedules recover pending outbox work. Government users sign in with EduMonitor-managed email/password accounts, and privileged roles enroll a local TOTP authenticator. Keycloak and external OIDC are not used. See the architecture decision in `docs/architecture/ARCHITECTURE.md` and the identity security guide in `docs/security/PHASE_3_IDENTITY.md`.

## Getting started

~~~sh
npm ci
npm run infra:up
npm run db:seed
npm run dev
~~~

Copy .env.example to .env.local before seeding. In development, SEED_LOGIN_ACCOUNTS=true creates local accounts for the national administrator, education officer, finance officer, data analyst, auditor, and integration administrator. The seed command generates a different random temporary password for every new account and prints each password once. Save the output securely; all accounts require a password change at first sign-in, and administrator roles also require authenticator enrollment. Re-running the seed does not reset existing passwords or roles. Regional accounts are not seeded until approved geography is imported.

Set a private `AUTH_ENCRYPTION_KEY` before enrolling administrator authenticators. Generate it with `openssl rand -hex 32`. For a controlled environment where local seeded accounts are disabled, set `SEED_LOGIN_ACCOUNTS=false`, seed roles with `npm run db:seed:roles`, then use `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_NAME` with `npm run auth:bootstrap-admin`. Start local MongoDB with `npm run infra:up`.

All source folders share the root `package.json`, `tsconfig.json`, lockfile, and `node_modules`. Start the portal and API together from the repository root:

All application code lives under `src/`: `src/app/` contains the Next.js portal and API routes; `src/api/` contains request routing and authentication services; `src/domains/` contains domain services; `src/shared/` contains contracts, database, geography, messaging, and security code; and `src/scripts/` contains maintenance and seed scripts. SQL migrations and infrastructure configuration remain in their dedicated root folders.

~~~sh
npm run typecheck
npm run build
npm run test
~~~

## Current milestone

The Next.js modular monolith keeps the versioned integration API, scoped government access, transactional ingestion receipts, MongoDB outbox events, and Vercel-managed event delivery. Monitoring dashboards, approved reference geography, authorized source integration validation, financial reconciliation, and production deployment remain unfinished. No school/geography sample data or successful external integration is fabricated.

## External systems

EduCBE and other approved school systems remain separate external systems. Their source adapters publish only approved data to EduMonitor; they are not moved into this monolith.
