# G06e · Reordering a byline on two warm author feeds

30 December 2026 · [#333](https://github.com/lukonik/ghostflare/issues/333) · Requires #20, #27 and #29 with #22 through #27 · [G06](../gaps.md#g06)

**Both feeds showed the new primary writer on their first response after the save.** The same article stayed in each feed.

## Comparison

The [pinned generator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/rss/generate-feed.js#L69-L73) uses the post ID and primary author. The [reference cache](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/rss/cache.js) checks the feed data for changes. The [Worker feed](../../apps/worker/src/posts/rss.ts) reads anonymous posts for each writer. The [comparison](../../packages/parity/test/author-feed-order.test.ts) adapts the [generator tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/frontend/services/rss/generate-feed.test.js) to two published XML feeds.

The Owner published one article with the Owner first and an invited Author second. Both anonymous author feeds were read twice. Using the latest post revision, the Owner reversed only the author IDs. The test requested both feeds together before repeating either read or checking the saved post. It never retried a stale response.

| Phase | Owner feed creator | Invited Author feed creator |
| --- | --- | --- |
| Initial and warm | Owner | Owner |
| First after reorder | Invited Author | Invited Author |
| Repeat | Invited Author | Invited Author |

All eight responses on each site returned 200. Each feed kept its own writer and publication title and Atom self URL. Its sole item kept the same GUID and article link and exactly one Dublin Core creator. A new Admin read confirmed the reversed order and primary writer.

## Reproduction and review

Use the [frozen workspace](../../docs/workspace.md), [local reference](../../docs/reference.md), Chrome, captured mail and free ports 28433–28434, 2388–2389 and 28367–28368. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Run the commands below, then run `pnpm build`, set PARITY_WORKER to 1 and repeat. Use disposable publications and keep raw output private.

~~~sh
pnpm parity test/author-feed-order.test.ts --mode strict
pnpm parity test/author-feed-order.test.ts --mode changed-creator
pnpm parity test/author-feed-order.test.ts --mode changed-membership
pnpm parity test/author-feed-order.test.ts
pnpm parity test/authors-api.test.ts test/content-coauthors.test.ts
~~~

Both ordinary and strict comparisons passed on Ghost 6.85.0 and the Worker. Changing only the first reordered secondary feed to the old creator failed the creator assertion. Removing its copied item failed membership. The restored checks passed. Independent review checked the request order, namespace lookups and item identity. This covers warm reads without proving a cache hit, eviction timing or concurrent updates. Other feeds, aliases, pagination and protected content remain open.
