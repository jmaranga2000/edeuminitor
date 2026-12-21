# Security Baseline

- Use EduMonitor-managed password accounts, opaque MongoDB-backed sessions, and scoped RBAC for government users; school integrations use separate OAuth client credentials.
- Apply permissions and geographic scopes on every backend query. UI visibility is not authorization.
- Require MFA for privileged administrator roles and invalidate sessions after access or password changes.
- Hash passwords and machine secrets for verification; encrypt recoverable TOTP and webhook secrets with environment-managed keys. Never commit or log secrets.
- Validate requests with shared schemas and parameterized queries.
- Apply idempotency keys and append-only source/audit records.
- Sign callbacks, validate timestamps, reject replayed IDs, and constrain webhook destinations against SSRF and DNS rebinding.
- Minimize student data. Restrict transaction-level financial data more tightly than aggregates.
- Maintain access audit, data retention, secure backups, and incident response.

Security controls require implementation and verification before production data or integrations are enabled.
