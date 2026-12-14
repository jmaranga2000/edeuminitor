# Phase 3 identity and access

Phase 3 connects the government portal to OIDC, issues server sessions, enforces permissions and geography scopes, and signs gateway-to-service principal assertions. It also creates a separate OAuth 2.0 client-credentials flow for school integrations.

## Local configuration

Use Node.js 20.19 or later and pnpm 10. From the repository root:

1. Copy .env.example to .env and replace every local development password.
2. Generate separate Ed25519 key pairs for gateway assertions and machine access tokens. From PowerShell, run:

    node -e "const {generateKeyPairSync}=require('node:crypto');for(const prefix of ['INTERNAL_AUTH','M2M_TOKEN']){const {privateKey,publicKey}=generateKeyPairSync('ed25519');console.log(prefix+'_PRIVATE_KEY='+Buffer.from(privateKey.export({type:'pkcs8',format:'pem'})).toString('base64url'));console.log(prefix+'_PUBLIC_KEY='+Buffer.from(publicKey.export({type:'spki',format:'pem'})).toString('base64url'))}"

3. Generate the webhook encryption key:

    node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url')+'\\n')"

4. Copy the first pair to INTERNAL_AUTH_PRIVATE_KEY and INTERNAL_AUTH_PUBLIC_KEY; copy the second pair to M2M_TOKEN_PRIVATE_KEY and M2M_TOKEN_PUBLIC_KEY. Only the API gateway receives the internal private key. Only the integration service receives the M2M private key. Services that verify a token receive its public key.
5. Put the webhook key in WEBHOOK_ENCRYPTION_KEY. Set WEBHOOK_ENCRYPTION_KEY_ID to a new unique label when the key changes.
6. Start infrastructure, apply migrations once, seed roles and permissions, then start workspace apps:

    pnpm infra:up
    pnpm db:migrate
    pnpm db:seed
    pnpm dev

The local Keycloak realm is imported from infrastructure/keycloak/edumonitor-realm.json. Its government portal client uses the authorization code flow with PKCE S256, no implicit flow, no direct password grant, no user self-registration, and a TOTP setup action.

## Government users and permissions

Login is OIDC only. The API will not create an account from an OIDC response. The identity must already exist in identity.government_users with the exact configured issuer and subject, and it must be ACTIVE. Role permissions and geographic scopes are loaded from PostgreSQL at the start of each request; access updates increment auth_session_version and invalidate existing sessions.

A national administrator can provision identities through POST /v1/admin/users. New records start as INVITED. After identity ownership checks and MFA enrollment, use PATCH /v1/admin/users/{id}/access to grant roles, scopes, and ACTIVE status. The issuer must match KEYCLOAK_ISSUER. The subject is the OIDC sub value from the approved identity record. User administration only lists users in overlapping assigned scopes. Delegation is limited to scopes the actor already has. The government portal cannot assign PLATFORM_ADMIN; platform operations require a separate realm, client, domain, and operator process.

Bootstrap the first national administrator through an approved, audited database operator procedure after creating their Keycloak account and enabling MFA. Seed system roles and permissions first. Do not create bootstrap credentials in source code or commit a real OIDC subject to this repository.

Sensitive administrative routes require an MFA-verified session. The identity provider must return an accepted AMR value (otp, mfa, hwk, or swk) or an ACR value listed in OIDC_MFA_ACR_VALUES. If the provider omits the assurance claim, the gateway denies administrator sign-in.

## Browser sessions

The gateway stores opaque session identifiers in Redis, not JWTs in browser storage. Defaults are 30 minutes idle and 8 hours absolute. Successful portal requests slide the idle cookie and Redis expiry without extending the absolute lifetime. Session and CSRF cookies are HttpOnly only for the session cookie, SameSite=Lax, and Secure in production. State/nonce and PKCE protect OIDC callbacks; callback state is single use. Unsafe session requests must include the exact portal Origin and matching CSRF cookie/header.

Set GOVERNMENT_PORTAL_ORIGIN to the portal's canonical origin, without a trailing path or slash. Set OIDC_REDIRECT_URI to the exact browser-facing callback URL, including /api/v1/auth/callback. The OIDC issuer must be reachable by both the gateway and the user's browser, and discovery endpoints must share its origin.

## Service identity

The gateway signs a 20-second Ed25519 assertion for one specific audience (school-registry, geospatial, or integration-service). Each service verifies the signature, audience, subject, expiry, principal schema, and consumes the token ID in Redis once. Never forward browser cookies or user Authorization headers to an internal service. Keep service ports on a private network and allow inbound access only from the gateway.

## School integration clients

Provisioning requires an ACTIVE and APPROVED school in the actor's assigned geography. New clients start PENDING_APPROVAL. Client IDs and secrets are generated randomly; secrets are scrypt-hashed and returned only on provisioning or rotation. Only active integrations can receive 15-minute Ed25519 OAuth access tokens. The token endpoint accepts only client_secret_basic and client_credentials. Requested scopes must be a subset of the approved scopes.

The government portal's `/integrations` dashboard searches only active, approved schools within the operator's assigned geography and provides scoped provisioning, approval, rotation, revocation, callback verification, and health visibility. Client credentials and callback secrets are shown only in the action response and are never included in dashboard listings.

Rotation replaces the stored credential immediately. Revocation prevents new token grants immediately; previously issued access tokens can remain valid for at most 15 minutes. Integration listings include current status, last authentication, latest sync result, and health summaries.

Webhook registration accepts HTTPS on port 443 only. The service resolves every address, rejects any non-public address, pins the verified address for the TLS request, does not follow redirects, and limits the verification response to 4 KiB. The endpoint must return the challenge string exactly as the body. The HMAC utility signs raw payloads as t=<unix-seconds>,v1=<hex-sha256> over timestamp + dot + event ID + dot + raw body; verification enforces a five-minute timestamp window and Redis rejects reuse of the signed event ID. Webhook ciphertext uses AES-256-GCM. Keep WEBHOOK_ENCRYPTION_KEY in a KMS-backed secret store in production and plan explicit ciphertext re-encryption during rotation.

## Production deployment

The checked-in Compose file is for local development and uses Keycloak start-dev and HTTP. Production must use TLS, a production Keycloak hostname/configuration, exact redirect and web origins, confidential OIDC client credentials stored outside source control, private service networking, managed PostgreSQL/PostGIS and Redis, secret/KMS management, backups, monitoring, and an approved data protection impact assessment. Set SESSION_COOKIE_SECURE=true and use HTTPS origins. Do not expose Redis or internal service ports publicly.

The service token keys are Ed25519. Rotate by publishing the new public key to every verifier before changing the gateway or integration signer, then remove the old key after the maximum 20-second or 15-minute token lifetime as applicable. The current verifier accepts one configured key; overlapping key rotation requires a versioned key ring before a zero-downtime production rotation.

