# Government Authentication and RBAC

Government portal access uses EduMonitor-managed accounts, opaque MongoDB-backed sessions, and role-based authorization with geographic scopes. Keycloak and OIDC are not part of the runtime.

## User provisioning

There is no public registration endpoint. For local development, copy `.env.example` to `.env.local` with `SEED_LOGIN_ACCOUNTS=true`, set `NODE_ENV=development` in the shell for the seed command, then run:

~~~sh
npm run db:seed
~~~

The seed creates role definitions and invited national-scope demo users for the administrator, education officer, finance officer, analyst, auditor, and integration administrator roles. It generates a unique random temporary password for each new account and prints each only once. All seeded accounts must change their password at first sign-in; national and integration administrators must also enroll an authenticator. Re-running the seed leaves existing accounts and passwords unchanged. Do not use these demo users outside development or test; the seed refuses to create them in other environments and blocks remote MongoDB targets unless ALLOW_REMOTE_LOGIN_SEED=true is explicitly set.

For controlled environments, set SEED_LOGIN_ACCOUNTS=false. Seed roles with npm run db:seed:roles, set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_NAME, and run npm run auth:bootstrap-admin. The command creates a national-scope invited account and prints a random temporary password once. The user must set a personal password and enroll an authenticator before accessing the portal. The command refuses to run when a local national administrator account already has a password.

Administrators with users.manage can provision accounts through POST /api/v1/admin/users. The request contains email, display name, role codes, and geographic scopes. The response includes a one-time temporary password; deliver it to the user through an approved secure channel. New accounts must change that password on first sign-in. POST /api/v1/admin/users/{id}/reset-password issues a replacement one-time password and invalidates existing sessions. Access changes also increment the account session version.

Existing provider-linked records can be prepared for local auth with npm run db:migrate-government-users-local-auth. This removes their old provider identifiers, clears passwords/MFA, and invalidates sessions. Run it only after taking a database backup. Bootstrap a national administrator, then reset existing users and confirm their email addresses before inviting them back.

## Passwords and MFA

Passwords require at least 12 characters and are hashed with Node scrypt using a random salt. The login endpoint applies MongoDB-backed rate limits to source IP and normalized email. It does not support account self-registration or password recovery by email.

Users with national, integration, or platform administrator roles must enroll TOTP before using protected portal routes. The secret is encrypted with AES-256-GCM using AUTH_ENCRYPTION_KEY, a 32-byte key represented by 64 hexadecimal characters. Generate a unique key for each environment, for example with openssl rand -hex 32; keep it in a secret manager and back it up securely. Losing this key requires administrators to reset MFA enrollment.

The portal exposes the temporary enrollment secret only during authenticated setup. The user adds it to an authenticator application and confirms with a six-digit code. The API allows a small clock window and rate limits login attempts. Password changes and MFA enrollment rotate sessions.

## Sessions, CSRF, and RBAC

The API stores opaque random session identifiers in MongoDB, not JWTs in browser storage. Defaults are 30 minutes idle and 8 hours absolute. Successful portal requests slide the idle expiry without extending the absolute lifetime. The session cookie is HttpOnly, SameSite=Lax, and Secure in production; the CSRF cookie is readable by the portal client. Unsafe requests require the exact configured GOVERNMENT_PORTAL_ORIGIN, matching CSRF cookie/header values, and a valid server-side session.

Role permissions are loaded from MongoDB. County, sub-county, ward, and school scopes are validated against the stored geography. User management can only grant scopes contained within the actor's own scopes. The UI does not grant access; every protected API request checks the current account, role permissions, scopes, and session version.

School integration clients continue to use their separate OAuth 2.0 client-credentials flow. That machine identity mechanism is independent from government-user sessions.

## Environment

Set GOVERNMENT_PORTAL_ORIGIN, SESSION_COOKIE_SECURE=true for HTTPS deployments, SESSION_IDLE_TTL_SECONDS, SESSION_ABSOLUTE_TTL_SECONDS, AUTH_ENCRYPTION_KEY, and MONGODB_URI. Auth sessions, rate limits, and replay protection use MongoDB. Use TLS for the portal/API, private MongoDB networking, and production secret management. Never place a real encryption key or temporary password in source control.
