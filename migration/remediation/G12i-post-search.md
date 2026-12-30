# G12i · Admin post search across staff roles

30 December 2026 · [#340](https://github.com/lukonik/ghostflare/issues/340) · Requires #30, #37 and #39 · [G12](../gaps.md#g12)

**The Ghost Author saw both drafts, including the Owner’s.** The Worker returned 404 for each staff request. Both sites denied the guest. The Author result needs a permission review before implementing the endpoint.

## Comparison

The [Ghost endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index.js) requests permission to browse posts. Its [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/search-index.js) selects eight Admin fields. The [paired test](../../packages/parity/test/admin-search-posts.test.ts) adapts the [upstream scenarios](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/search-index.test.js). The Owner created two drafts with different authors, one published post and one published page. Ordinary reads confirmed identity, authorship and publication status. The Author joined through a separate [invitation and sign-in](../../packages/parity/author-helpers.ts).

The test requested `GET /ghost/api/admin/search-index/posts/` with redirects disabled. It used the returning Owner to check the response after anonymous access.

| Actor | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Owner | 200, both drafts and the published post | 404 |
| Author | 200, the same three posts | 404 |
| Guest | 403, one NoPermissionError and no seeded record | Same |
| Owner again | 200, the original three posts | 404 |

Each Ghost row matched the ordinary read for id, uuid, title, slug, url, status, published_at and visibility. The index included no page, body or extra fields. All four Ghost responses and the Worker guest refusal were UTF-8 JSON with the same private, no-store and revalidation directives. The Worker staff replies lacked content type and cache headers. Status, type and cache account for nine strict differences. Staff row projections and membership are unreachable on the Worker. The [Worker dispatch](../../apps/worker/src/worker.ts) has no corresponding post index.

## Reproduce and review

Use the [workspace](../../docs/workspace.md), [local reference](../../docs/reference.md), Chrome, a captured mailbox and independent disposable publications. Use the [isolated transport](G04e-local-feature-metadata.md#reproduce) with no default route on 28270–28271, 28256–28257 and 2640–2641. Keep logs private. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Repeat locally after `pnpm build` with PARITY_WORKER set to 1.

~~~sh
pnpm parity test/admin-search-posts.test.ts --mode strict
pnpm parity test/admin-search-posts.test.ts
pnpm parity test/admin-user-listing.test.ts test/content-search-index.test.ts
~~~

The comparison always uses Ghost expectations. The restored run passes on Ghost and reproduces the same nine Worker differences. Both adjacent controls pass on both targets.

For each negative control, use a disposable test copy and restore it before the next run. These changes are separate from the mode flag.

1. On Ghost, after reading JSON and before the guest branch, remove only the other writer’s draft from the Author result by filtering out `other.id`. The Author count and membership checks fail. For the missing Worker response, substitute 403 only for the observed Author status. The status failure changes from 404 to 403 while the eight other differences remain.
2. On each site, add `result.posts = [own]` to the copied guest result before checking the refusal. Both the envelope and disclosure checks fail.

Independent review checked the role setup, the ordinary reads, field selection, negative controls and recorded failures. No permissions changed. Other indexes, ordering at scale, feedback and the search UI remain separate.
