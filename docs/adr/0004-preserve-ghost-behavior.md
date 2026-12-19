# Preserve Ghost's external behavior while changing its architecture

We will preserve Ghost's business rules, Admin design and interactions, and the Content and Admin API contracts so staff and existing API clients can use the port without changing their workflows. This leaves room to reorganize modules and replace frameworks, persistence and authentication internally. Document each intentional difference, including its effect on users or clients.

## Consequences

API compatibility includes paths, parameters, filters, authentication flows, permissions, status codes, response bodies and errors. A client should be able to use credentials issued by the new publication without changing its code. Transferring credentials from an existing installation falls under publication import.
