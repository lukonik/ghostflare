# The installation list with apps disabled

2 January 2027 · [#374](https://github.com/lukonik/ghostflare/issues/374) · [G17b](../gaps.md#g17) · Requires #40

The [later disabled list check](G17b-disabled-list.md) supersedes the Worker fallback result below. The canonical GET now returns the typed staff error.

**A 404 alone conceals the difference.** Ghost returned a private JSON feature error to the Owner. The Worker reached a bare fallback with no body, media type or cache policy.

## Default configuration

The [pinned defaults](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/config/defaults.json) select legacy authentication. The [installation suite](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/app-installations.test.ts) skips under that engine. The [Admin router](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/routes.js#L251) authenticates before the [apps flag](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/labs.js) can return NotFoundError. The [Worker dispatcher](../../apps/worker/src/worker.ts#L24) authenticates but has no installation handler.

The [comparison](../../packages/parity/test/app-installations-disabled.test.ts) checked an active Owner and a separate guest through the current-user endpoint before and after requesting `GET /ghost/api/admin/apps/installations/`. Redirects were disabled. The guest received 403 NoPermissionError and private, no-store JSON on both. On Ghost the Owner received 404 NotFoundError with the same cache policy. Each typed denial had one nine-field error and no error codes. Neither site redirected, returned an HTML page or exposed the checked credential markers.

## Reproduce

Use fresh isolated Ghost 6.85.0 with a local mailbox on 28266–28267, `PARITY_TARGET` and `PARITY_WORKER` unset. Repeat after `pnpm build` with `PARITY_WORKER=1` on local bindings. Keep all flags at their defaults.

~~~
pnpm parity test/app-installations-disabled.test.ts --mode strict
pnpm parity test/app-installations-disabled.test.ts --mode changed
pnpm parity test/app-installations-disabled.test.ts --mode changed-guest
pnpm parity test/app-installations-disabled.test.ts
pnpm parity test/admin-tokens.test.ts
~~~

Ghost passed strict mode. The Worker matched both statuses but failed the Owner cache, media, nonempty body, envelope, fields, message, code and error type checks. Both ordinary runs required the measured responses. On each site the two changes substituted 200 separately for the Owner and guest, failed the matching status check and passed after restoration.

## Review and limits

Independent review checked the ordering and fallback, and prompted an explicit active-status assertion and case-insensitive credential screening. The credential controls used their own disposable publications. No preview, app credential, installation, manifest retrieval or app session was requested. The result says nothing about enabled permissions.
