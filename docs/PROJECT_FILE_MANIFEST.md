# Project file manifest

EduMonitor is a modular monolith with one root Node project. All source directories share the root `package.json`, `package-lock.json`, and `tsconfig.json`; local development uses one root `node_modules`. Child directories do not define independent Node packages. Vercel builds its portal and API services separately from the same root manifest.

## Root configuration

- `package.json`: shared runtime and development dependencies, scripts, and Node requirements.
- `package-lock.json`: reproducible root installation.
- `tsconfig.json`: shared TypeScript settings for the portal, API, and imported domain modules.
- `vercel.json`: one Vercel project with the portal and API routed under the same domain.
- `.env.example`: local MongoDB, Redis, and RabbitMQ configuration template.

## Source folders

- `src/app/`: Next.js government portal routes and layouts.
- `src/components/`, `src/features/`, `src/hooks/`, and `src/lib/`: portal UI and browser/server helpers.
- `src/api/`: NestJS application entrypoint, auth, administration, routing, and lifecycle modules.
- `src/domains/`: school registry, geography, integrations, attendance, enrollment, staff, and finance modules imported directly by the API monolith.
- `src/shared/`: contracts, database, auth, geography, messaging, and security modules used across the monolith.
- `src/workers/`: background worker code; there are no separate npm packages.
- `src/scripts/`: migration, seed, development, and operational scripts.
- `adapters/`: external system adapter documentation and future adapter code.
- `database/`: MongoDB deployment and infrastructure definitions.
- `infrastructure/`: local development, monitoring, and deployment resources.
- `docs/`: architecture, security, integration, and deployment documentation.
- `.github/workflows/`: CI configuration.

The EduCBE school management applications remain external systems and are not part of the EduMonitor Node project.
