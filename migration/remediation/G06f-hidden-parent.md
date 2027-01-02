# A visible reply to a hidden question after paid access ends

2 January 2027 · [#392](https://github.com/lukonik/ghostflare/issues/392) · [G06f](../gaps.md#g06) · Requires [#335](G06f-long-excerpt.md) through #63, #32 and #36

**The former subscriber could still read the reply but could no longer read the article or post another answer.** Both sites kept the hidden row and its reply count. Neither returned the hidden text to a reader.

## What the four callers saw

The [comparison](../../packages/parity/test/comment-access-hidden-parent.test.ts) follows the [pinned access tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/post-access.test.js) and [comments service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js). The [mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js) maps parent and reply relations recursively. The [Worker projection](../../apps/worker/src/comments/output.ts) also keeps the row while setting its hidden HTML to null for readers.

Two readers had separate complimentary grants. One posted a question on a published paid article. The other answered. An independent Owner hid just the question and then removed the question author’s grant. The test confirmed all four identities at each stage, including the paid status of the second reader and absence of a guest session.

| Stage | Article body and discussion mount | Parent and reply |
| --- | --- | --- |
| Both comments published | Both readers, never the guest | The two readers, guest and Owner saw both texts |
| Question hidden | Both readers, never the guest | Only the Owner saw the question text. All four saw the reply |
| First grant revoked | Only the second reader among the three article visitors | Redaction unchanged. A new reply by the first reader got 403 NoPermissionError and did not appear |

Each caller made four requests at each stage, covering the question, nested thread, direct reply with parent and reply list. All 48 reads per site returned 200 and one top-level item. The question retained one direct and one total reply. The reply retained its author and zero counts. Reader relations included the article ID, UUID, title, URL and null feature image. Staff alone received the exact 500-character excerpt. No relation contained the private suffix.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md), Chrome and isolated loopback mail. Leave `PARITY_TARGET` unset. Run the commands separately on fresh disposable Ghost installations with outbound traffic blocked and `PARITY_WORKER` unset. Then run `pnpm build` and repeat with `PARITY_WORKER=1`. Keep logs, identities, messages, credentials and captures private. Reserve 28292–28293 for the new case and 28635–28636, 2528–2529 and 2422–2423 for controls.

~~~sh
pnpm parity test/comment-access-hidden-parent.test.ts --mode strict
pnpm parity test/comment-access-hidden-parent.test.ts --mode changed-visibility
pnpm parity test/comment-access-hidden-parent.test.ts --mode changed-projection
pnpm parity test/comment-access-hidden-parent.test.ts
pnpm parity test/comment-access-long.test.ts test/comment-access.test.ts test/comments-api.test.ts
~~~

Changing the revoked author’s copied thread HTML failed only parent visibility. Adding an excerpt to the guest’s copied reply relation failed only that projection. Strict, restored and adjacent checks passed on both targets.

Independent review checked all three stages, including row presence, redaction, reply counts and the independent staff excerpt. This comparison covers a single hidden parent on an article that stayed published. Withdrawn articles, deeper nesting, multiple grants, other moderation actions and broader access policy remain open. No runtime change or exception.
