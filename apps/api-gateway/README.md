# EduMonitor API monolith

One NestJS application hosts government authentication, user administration, school registry, geography, integrations, attendance, enrollment, staff, and finance modules. Human portal users authenticate with locally managed email/password accounts and Redis-backed sessions. The global principal guard enforces permissions, geographic scopes, session MFA state, origin, and CSRF checks. School integrations retain a separate OAuth client-credentials flow.
