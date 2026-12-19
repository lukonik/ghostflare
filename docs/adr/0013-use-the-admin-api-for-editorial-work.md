# Use the Ghost Admin API for editorial work

Ghostflare Admin uses TanStack Query to call the same Ghost-compatible Admin API that integrations use. This makes everyday editorial work exercise the external contract and keeps business rules in one place, at the cost of an HTTP boundary within the application. Reserve TanStack Start server functions for framework-specific needs.

## Consequences

Staff sessions and integration tokens retain their [distinct permissions](0010-use-better-auth-for-staff-and-members.md). Browser tests exercise staff workflows, while API tests independently verify integration access and errors.
