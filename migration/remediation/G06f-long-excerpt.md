# G06f · Long staff excerpts after paid access ends

30 December 2026 · [#335](https://github.com/lukonik/ghostflare/issues/335) · Requires #63 through #32 and #36 · [G06](../gaps.md#g06)

**Only staff received the generated 500-character excerpt.** Revoking a complimentary grant hid the article body and discussion mount from the former subscriber. The published comment remained available through the comments API.

## Comparison

The [pinned mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L113-L130) and [Worker projection](../../apps/worker/src/comments/output.ts) restrict related post excerpts to staff. The [new comparison](../../packages/parity/test/comment-access-long.test.ts) extends the [upstream access checks](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/post-access.test.js) and [earlier relation evidence](G06c-comments.md). A single paid paragraph has a Z at character 500 and a private suffix starting with Q at 501. There is no custom excerpt.

Ghost 6.85.0 and the Worker gave the same results.

| Reader and operation | Result |
| --- | --- |
| Complimentary member | Confirmed identity and paid access. The full article and discussion mount were present. Creating the published root returned 201. |
| Staff detail before and after revocation | 200, exact first 500 characters ending in Z, no private suffix |
| Same member after revocation and an independent guest | The same account was free. The guest identity endpoint returned 204. Both article reads returned 200 without the introduction, excerpt, suffix or discussion mount. |
| Comment detail and list for both readers | Four 200 responses. Each retained the single root, author, published status and comment HTML. The post contained only ID, UUID, title, URL and null feature image. No protected text appeared in the raw responses. |

## Reproduction and review

Use the [frozen workspace](../../docs/workspace.md), [local reference](../../docs/reference.md), Chrome, captured mail and free ports 28635–28636, 2528–2529 and 2685–2686. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Run the commands below, then run `pnpm build`, set PARITY_WORKER to 1 and repeat. Use disposable publications and keep raw output private.

~~~sh
pnpm parity test/comment-access-long.test.ts --mode strict
pnpm parity test/comment-access-long.test.ts --mode changed-staff
pnpm parity test/comment-access-long.test.ts --mode changed-reader
pnpm parity test/comment-access-long.test.ts
pnpm parity test/comment-access.test.ts test/comment-post.test.ts
~~~

Both sites passed the strict and restored checks. Shortening the copied staff excerpt to 499 characters failed only the post-revocation boundary. Adding an excerpt to the former reader's copied detail failed only the public post projection. Independent review checked the separate identities, exact fields and raw responses. Keep the [withdrawal decision](G06c-comments.md#withdrawn-discussions), hidden ancestors, disabled comments, vote counts and other input shapes separate.
