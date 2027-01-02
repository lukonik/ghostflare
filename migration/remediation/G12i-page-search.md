# Page search and ordinary page reads

2 January 2027 · [#399](https://github.com/lukonik/ghostflare/issues/399) · [G12i](../gaps.md#g12) · Requires [#340](G12i-post-search.md)

**Four authenticated page searches returned both pages on Ghost and an empty 404 on the Worker.** The same staff sessions could read the draft and published page directly on both sites.

The [pinned endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index.js) browses pages and the [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/search-index.js) selects eight fields. The [Admin tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/search-index.test.js) exercise the page route. The [Worker dispatcher](../../apps/worker/src/worker.ts) lacks this index. Its [ordinary page read](../../apps/worker/src/posts/admin.ts) remains independent.

## Observations

The [page comparison](../../packages/parity/test/admin-search-pages.test.ts) created a private draft, a published page and a separate post. It checked identity before each staff visit and sent requests without following redirects.

| Caller | Ordinary page reads on both | Ghost page index | Worker page index |
| --- | --- | --- | --- |
| Owner | 200 for both | 200, two pages | Empty 404 |
| Author | 200 for both | 200, two pages | Empty 404 |
| Same staff user promoted to Editor | 200 for both | 200, two pages | Empty 404 |
| Guest | 403 for both | 403 NoPermissionError | 403 NoPermissionError |
| Returning Owner | 200 for both | 200, two pages | Empty 404 |

Ghost returned private, no-store JSON. Each row had just the ID, UUID, title, slug, URL, status, publication date and visibility. Neither the post nor body or credential fields appeared. The Worker staff responses had neither Content-Type nor Cache-Control. The guest index error on both sites contained no seeded record details.

## Reproduce

Use the [local workspace](../../docs/workspace.md) and [pinned reference](../../reference/compose.yaml). Start fresh for each case. Use Chrome, synthetic data and loopback only. Run Ghost 6.85.0 on an internal network without a default route, using the local image and loopback forwarder. Keep mail local and all observations private. Leave `PARITY_TARGET` and `PARITY_WORKER` unset. Then run `pnpm build`, set `PARITY_WORKER=1` and repeat.

~~~sh
pnpm parity test/admin-search-pages.test.ts --mode strict
pnpm parity test/admin-search-pages.test.ts --mode changed-page
pnpm parity test/admin-search-pages.test.ts --mode changed-denied
pnpm parity test/admin-search-pages.test.ts
pnpm parity test/admin-search-posts.test.ts
pnpm parity test/pages-api.test.ts
~~~

## Review and limits

The strict Worker run recorded twelve differences across the four staff requests. Ordinary mode checks each empty response. Independent review split the altered page check by what was observable. Substituting the published title on a copy of the Ghost draft and substituting 418 for the missing Worker status each failed exactly once. A separate altered guest error failed on both. Restored observations passed. The [post index](G12i-post-search.md) still has nine Worker differences. Ordinary page checks passed.

This comparison makes no staff access decision. Ordering, scheduled pages, result limits, other indexes and search UI remain open.
