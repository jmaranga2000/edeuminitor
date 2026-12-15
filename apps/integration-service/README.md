# Integration service

The integration service provisions school-specific machine clients, issues scoped OAuth 2.0 client-credentials tokens, manages credential rotation/revocation, reports sync health, and registers verified HTTPS callbacks. Integration clients, callback state, sync history, and integration audit data are stored in MongoDB; current school status and geographic eligibility are read from the school registry in PostgreSQL.

All government administration requests arrive from the API gateway with a short-lived Ed25519 principal assertion. The service checks audience, signature, expiry, and one-time token ID before evaluating RBAC and geography. The public token route accepts only client_secret_basic and client_credentials. New integrations require approval before receiving tokens.

The owning attendance, enrollment, staff, and finance services expose scope-protected machine ingestion routes. Each accepted record commits with its idempotency receipt, sync log, and RabbitMQ outbox event in the same MongoDB transaction. See docs/integration/INGESTION_CONTRACT_V1.md and docs/integration/SCHOOL_CLIENT_ONBOARDING.md. Record no production credentials in this repository. The EduCBE source adapter and scheduled pull path remain pending an approved source mapping and sandbox.

