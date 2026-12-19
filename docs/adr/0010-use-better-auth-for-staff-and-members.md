# Separate staff and member sign-in with Better Auth

Use separate Better Auth instances for staff and members so a person can hold both identities at the same email address without sharing sessions or privileges. Keep editorial permissions and subscription access in Ghostflare.

## Consequences

Preserve Ghost's Admin API session and verification flows through compatibility routes. Middleware must also accept Ghost-compatible integration and staff tokens and apply the corresponding permissions. Existing clients can keep their protocols while Better Auth owns credentials and sessions for people.
