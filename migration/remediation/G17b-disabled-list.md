# Read the installation list with apps disabled

2 January 2027 · [#384](https://github.com/lukonik/ghostflare/issues/384) · [G17b](../gaps.md#g17) · Requires [#374](G17b-disabled-installations.md) and #40

**Staff now receive the private disabled-feature error for `GET /ghost/api/admin/apps/installations/`.** The earlier Worker returned an empty 404 with no cache policy. The new response carries one NotFoundError with the message “Resource could not be found.”

## Order and scope

Ghost applies [Admin authentication](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/middleware.js) before the [apps mount](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/routes.js) and [labs gate](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/labs.js). The [installation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/app-installations.test.ts) skip enabled behavior in this legacy configuration. The [Worker dispatch](../../apps/worker/src/auth/index.ts) handles just that canonical GET after its existing origin, session and token checks. No flag, installation, app login or other method changed.

The [paired comparison](../../packages/parity/test/app-installations-disabled.test.ts) verified the Owner and a separate invited account through role changes. It checked the identity on both sides of each staff read and the integration’s ability to list users.

| Credential | Ghost 6.85.0 and updated Worker |
| --- | --- |
| Owner, Administrator, Super Editor, Editor, Author and Contributor, by session and personal key | 404 NotFoundError in all twelve cases |
| Guest or signed-out Owner | 403 NoPermissionError, Authorization failed |
| Legacy integration with or without an Owner cookie | 403 NoPermissionError for the API token |
| Malformed token alongside an Owner cookie | 400 BadRequestError with INVALID_JWT |
| Wrong origin with an Owner cookie | 400 BadRequestError naming the expected and received origins |

Each response used UTF-8 JSON and private no-store cache controls with no redirect or invalidation. All nine error fields were checked, including the shape of the generated ID. The comparisons excluded HTML, credentials, fixture data and installation state. A separate initial request without the trailing slash got a 301 on Ghost and an empty 404 on the Worker. That redirect remains open.

## Reproduce

Use [local publications](../../packages/parity/README.md), a sealed Ghost network, a local mailbox and synthetic staff. Reserve 28266–28267, 2530–2531 and 2372–2373. Leave both target variables unset, then run `pnpm build`, set `PARITY_WORKER=1` and repeat. Run the session and guard checks separately on their shared ports.

~~~sh
pnpm parity test/app-installations-disabled.test.ts --mode strict
pnpm parity test/app-installations-disabled.test.ts --mode changed
pnpm parity test/app-installations-disabled.test.ts --mode changed-guest
pnpm parity test/app-installations-disabled.test.ts
pnpm parity test/staff-session.test.ts
pnpm parity test/staff-guards.test.ts
pnpm parity test/admin-tokens.test.ts
~~~

The two copied 200 responses failed only the Owner and guest status checks respectively. Strict and restored comparisons passed. Independent review checked guard ordering and the unchanged surrounding routes. Enabled apps, preview, permissions for other resources, registration and revocation remain separate.
