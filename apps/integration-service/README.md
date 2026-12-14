# Integration service

The integration service provisions school-specific machine clients, issues scoped OAuth 2.0 client-credentials tokens, manages credential rotation/revocation, reports sync health, and registers verified HTTPS callbacks.

All government administration requests arrive from the API gateway with a short-lived Ed25519 principal assertion. The service checks audience, signature, expiry, and one-time token ID before evaluating RBAC and geography. The public token route accepts only client_secret_basic and client_credentials. New integrations require approval before receiving tokens.

The full setup and operational policy are documented in docs/security/PHASE_3_IDENTITY.md and docs/integration/SCHOOL_CLIENT_ONBOARDING.md. Record no production credentials in this repository. Data ingestion endpoints will be added with the later owning-service contracts.

