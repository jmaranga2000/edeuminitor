# Security Baseline

- Separate OIDC identities for government users and OAuth client credentials for school integrations.
- Apply RBAC plus geographic scopes on every backend query. UI visibility is not authorization.
- Use short-lived access tokens, MFA for privileged roles, credential rotation/revocation, and strict scope issuance.
- Hash client secrets for verification; encrypt secrets that must be recovered for outbound calls using KMS. Never commit or log secrets.
- Validate requests with shared schemas and parameterized SQL.
- Apply idempotency keys and append-only source/audit records.
- Sign callbacks, validate timestamps, reject replayed IDs, and constrain webhook destinations against SSRF and DNS rebinding.
- Minimize student data. Restrict transaction-level financial data more tightly than aggregates.
- Maintain access audit, data retention, secure backups, and incident response.

Security controls require implementation and verification before any production data or integration is enabled.
