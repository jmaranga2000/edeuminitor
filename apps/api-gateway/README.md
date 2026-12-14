# API gateway

NestJS API edge. It proxies the school registry and geography APIs and applies the government principal permission guard. Those routes deliberately fail closed until Phase 3 configures OIDC authentication, derives a trusted principal, and signs internal service identity propagation. Only the health endpoint is public.
