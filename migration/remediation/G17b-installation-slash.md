# Installation list without the final slash

2 January 2027 · [#402](https://github.com/lukonik/ghostflare/issues/402) · [G17b](../gaps.md#g17) · Requires [#384](G17b-disabled-list.md) and #40

**For an Owner or an Editor, Ghost redirected to the canonical installation list. The Worker returned an empty 404.** Neither site exposed an installation. The [comparison](../../packages/parity/test/app-installations-slash.test.ts) requested each path directly with redirect following disabled.

## Authentication and path handling

In the pinned [apps route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/routes.js), [Admin authentication](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/middleware.js) precedes the [trailing slash middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/shared/middleware/pretty-urls.js). The disabled feature gate runs on the canonical route. The [upstream installation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/app-installations.test.ts) cover a separate enabled configuration. After the [Worker access check](../../apps/worker/src/worker.ts), the [handler](../../apps/worker/src/auth/index.ts) recognizes the exact list path ending in a slash.

Each actor made four GETs under `/ghost/api/admin/apps/installations`, crossing the two spellings with an absent query or `?limit=2`. Independent current-user checks before and after established the Owner, a separate active Editor, a guest and the Owner after sign-out.

| Request | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Staff, slash omitted | 301, relative path with slash inserted before any query, public cache for one year | 404, no Location or cache policy |
| Staff, canonical | 404, private JSON NotFoundError | Same |
| Guest or signed out, either path | 403, private JSON NoPermissionError | Same |

The four slashless staff responses had empty bodies and no media type on both sites. The redirect contained only the expected local path and optional query. Error responses had no redirect. Full refusal envelopes matched after checking the generated ID shape, including the absence of credentials, private account fields and app data. No response invalidated the cache.

## Reproduce

Use sealed disposable Ghost and a fresh Worker with captured local invitations. Reserve 28490–28491, 28266–28267 and 2372–2373. Run the last two commands separately because they share ports. Leave `PARITY_TARGET` and `PARITY_WORKER` unset first, build with `pnpm build`, then repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/app-installations-slash.test.ts --mode strict
pnpm parity test/app-installations-slash.test.ts --mode changed
pnpm parity test/app-installations-slash.test.ts --mode changed-guest
pnpm parity test/app-installations-slash.test.ts
pnpm parity test/app-installations-disabled.test.ts
pnpm parity test/staff-guards.test.ts
pnpm parity test/staff-session.test.ts
~~~

## Review and limits

The copied Owner destination lost its slash and the copied canonical guest status became 200. Each change failed only its intended check. Ghost passed strict mode. On the Worker the four staff requests differed in status, exact destination and cache, giving twelve strict failures. Ordinary mode checks those measured responses. Independent review checked the authentication order, exact destinations, role checks and direct refusals.

The comparison leaves the route unchanged. No credential-bearing query, redirect hop, enabled operation, consent flow or access decision was tested.
