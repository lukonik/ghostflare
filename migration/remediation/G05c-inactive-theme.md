# G05c · Delete an inactive custom theme after a switch

30 December 2026 · [#331](https://github.com/lukonik/ghostflare/issues/331) · [Audit proposal](../audit/follow-ups.md#g05--theme-responsibilities-under-x01) · [G05](../gaps.md#g05)

**Deletion remains open.** Ghost removed the inactive theme. The Worker returned an empty 404 and kept it installed. The active site survived on both.

The [pinned themes endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/themes.js) and [upstream deletion test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/themes.test.js) establish the first response, invalidation and retained set. The [comparison](../../packages/parity/test/inactive-theme-delete.test.ts) records each site's initial theme names to keep [#317](https://github.com/lukonik/ghostflare/issues/317) separate. The [theme fixtures](../../packages/parity/theme-helpers.ts) use each engine's accepted syntax under [ADR 0009](../../docs/adr/0009-render-themes-with-liquidjs.md).

## Expected and observed

The Owner started on Source, uploaded bay and switched to it, then uploaded port and switched again. Each upload returned 201 with an inactive theme. A separate anonymous browser saw the original publication, Sunrise and then Noon. Only the now inactive bay was targeted. Neither request followed redirects.

| Operation | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| DELETE bay | Empty 204 and X-Cache-Invalidate of `/*` | Empty 404 without invalidation |
| Fresh theme list | Original names plus port | Original names plus bay and port |
| Repeat DELETE | 404 with NotFoundError, no invalidation | Empty 404 without invalidation |
| Repeat list | Bay still absent | Bay still present |

Both fresh lists and independent active reads identified port as the sole active theme. Source stayed installed and the anonymous page retained Noon.

## Reproduce and review

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md), Chrome and free ports 28384 and 2374. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Then run `pnpm build` and set PARITY_WORKER to 1. Run the following on each.

~~~sh
pnpm parity test/inactive-theme-delete.test.ts --mode strict
pnpm parity test/inactive-theme-delete.test.ts --mode changed-response
pnpm parity test/inactive-theme-delete.test.ts --mode changed-list
pnpm parity test/inactive-theme-delete.test.ts
pnpm parity test/themes.test.ts
~~~

Strict mode checks the four rows above against Ghost. Each mutation fails twice on each site, once per request. The restored diagnostic and upload, permission and switching controls pass. Independent review checked the two archives, original installed set, Owner and reader separation, active reads and response and membership assertions. No runtime change or exception. Active or default deletion, other actors, persistence after restart, repository installation and settings transfer remain separate.
