# School integration client lifecycle

The API gateway exposes the OAuth token endpoint at POST /api/v1/auth/token and integration administration under /api/v1/admin/integrations.

Integration administrators can perform the same scoped lifecycle from the government portal at `/integrations`; the dashboard never displays stored hashes or re-displays an issued secret.

## Provision and activate

1. An integration administrator with integrations.manage creates a client using schoolId, systemCode, and an explicit scope list.
2. The service checks that the school is active, approved, and within the administrator's geographic scope. It returns the client secret once and saves only a scrypt hash.
3. A separate approval action changes the client from PENDING_APPROVAL to ACTIVE. Client credentials cannot be exchanged before approval.
4. Store the returned secret in the school's approved secret manager. Do not send it in tickets, logs, or source control.
5. The school exchanges Basic credentials with grant_type=client_credentials and optional scope to obtain a 15-minute bearer token.
6. The integration list reports authentication time, recent sync result, and health state.

## Rotate or revoke

Rotation replaces the only valid client secret and returns the new secret once. Revocation disables new token grants. Existing access tokens expire within 15 minutes. Reissue any approved webhook secret separately when required.

## Callback registration

POST a callback URL and subscribed event names. The URL must be an HTTPS hostname on port 443 and cannot include userinfo, query, or fragment. The endpoint must accept GET with the edumonitor_challenge query parameter and return the challenge value as the exact plain-text body. The verifier pins the resolved public IP and rejects redirects and non-public DNS answers.

Once a callback is active, keep its returned secret in a secret manager. Verify delivery HMAC signatures against the raw request body and signed event ID, and reject timestamps outside the allowed five-minute window. Use the Redis event ID replay helper before applying a delivery.

## Current boundary

The client credential and callback registration lifecycle is implemented. School-specific attendance, enrollment, staff, and finance write endpoints will be delivered with their owning service contracts and event-ingestion phases; an issued scope does not create an endpoint that has not yet been built.

