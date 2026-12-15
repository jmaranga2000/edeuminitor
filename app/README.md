# Government portal

Next.js App Router interface for government registry users. Sign-in uses local EduMonitor email/password accounts and server-managed Redis sessions. First-time accounts set a password and privileged administrators enroll an authenticator before using protected portal routes.

All protected data routes go through the API monolith. Role permissions and geographic scopes are enforced by the API for every request.

The Phase 2 school registry supports scoped draft creation, correction, submission, approval, rejection, and status tracking. The geography page browses only the approved API dataset; it does not embed county names or coordinates.
