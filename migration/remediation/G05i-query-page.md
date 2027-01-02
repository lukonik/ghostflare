# G05i · A filtered query inside a tag archive

**Update, 2 January 2027.** The [second query page](G05i-second-page.md) now passes the upload, rendering, access and outer pagination checks. The following observations describe the original comparison.

30 December 2026 · [#338](https://github.com/lukonik/ghostflare/issues/338) · Requires #52 and #29 through #28 · [G05](../gaps.md#g05)

**Ghost rendered the second South pair on North page one. The Worker refused the upload.** Both preserved the outer archive and denied guests the paid text on every reachable page.

## Comparison

The [Ghost helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/get.js) passes the page option and member context to the API. The [helper tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/helpers/get.test.js) and [theme tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/themes.test.js) inform the [paired archive comparison](../../packages/parity/test/theme-query-page.test.ts). The [Worker parser](../../apps/worker/src/themes/liquid.ts) expects a bounded limit at the end of a tag query. Its [renderer](../../apps/worker/src/posts/public.ts) requests page one for that query. X01 permits Liquid syntax only. The missing behavior remains open.

The Owner published nine articles out of date order, saved a South draft and granted a local reader complimentary access. Independent review caught that North pagination alone could hide a swap of the two North entries. The revised comparison first activates a plain archive on the same publication. Each row checks exact titles and resolved links as a guest, the entitled reader and the guest again. The paid paragraphs belong to entries 9 and 5. Only the entitled reader received the corresponding text when that entry appeared.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Plain archive, North page 1 | 8 then 6, four matches on two pages | Same |
| Plain archive, South pages 1 through 3 | 9 and 7, 5 and 3, then 1 | Same |
| First South query, limit 2 on North page 1 | 9 and 7 | Same |
| Upload with an explicit inner page 2 | 200, one new inactive name, first query still active | 422 ThemeValidationError, installed names unchanged |
| After the upload | First pair before activation, then 5 and 3 after activation | First theme remained active with 9 and 7. No candidate to activate |

The active name was checked independently at every transition. North retained page 1, limit 2, two pages, four articles, no previous page and next page 2. The draft never entered either result set.

## Reproduce and review

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md), Chrome, captured local mail and disposable sites on ports 28338–28339 and 2644–2645. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Repeat after `pnpm build` with PARITY_WORKER set to 1. No payment or external delivery is involved.

~~~sh
pnpm parity test/theme-query-page.test.ts --mode strict
pnpm parity test/theme-query-page.test.ts --mode changed-inner
pnpm parity test/theme-query-page.test.ts --mode changed-outer
pnpm parity test/theme-query-page.test.ts test/uploaded-archives.test.ts
~~~

Strict mode passed on Ghost. The sole Worker failure was the expected upload status of 200 against 422 after checking the refusal. Substituting Ferry 1 for the first copied result failed membership and links on each site. Changing the outer metadata to North page two failed pagination separately. The restored comparison and [archive control](../../packages/parity/test/uploaded-archives.test.ts) passed on both targets. Independent review checked both lists, the separate identities and the unchanged active upload on refusal. Worker rendering and access on the second query page remain unverified.
