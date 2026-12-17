# School Registry Service

Owns school registration and approval routes under /v1/admin/schools. Every data route requires a verified government principal, permission, and geography scope. The gateway and downstream signed principal propagation are Phase 3 work; until then protected routes fail closed.

The UI and API support draft creation, correction, submission, approval, and rejection. Writes use transactions and append-only review and audit history. Submission, approval, and rejection enqueue versioned school-registration events in the same transaction through the transactional outbox. School coordinates must lie inside the active ward boundary before submission and approval. Duplicate official codes and normalized registry identifiers return conflicts.

This folder contains the school registry module used by the API monolith. Start the portal and API together with `npm run dev` from the repository root after migrations and identity are configured.
