# G06c · Post identifiers in comment relations

23 December 2026 · [#63](https://github.com/lukonik/ghostflare/issues/63) · [Audit proposal](../audit/follow-ups.md#g06--reader-access-and-caching) · [G06](../gaps.md#g06)

**A published discussion can identify the article even when its body is restricted.** When a client requests the post relation, Ghost returns the published post UUID to anonymous readers and members. Only staff get the excerpt. A UUID saved before withdrawal can still open a shared preview. Use a never-published draft for private revisions.

## Scope and source

[Stories 10–12, 18, 21 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) require the same identifiers, response fields and article access for each viewer. This extends the [#36 discussion comparison](../../packages/parity/README.md#compare-post-discussion-and-moderation) and the [#39 and #62 preview checks](G06c.md). The grant fixture comes from #32. The page workflow from #20 is a separate control.

- The [reader routes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/comments/routes.js) use the same browse operation for all discussions and a single post. Ghost's [Comment model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js) links the article by `post_id`. The [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js) loads post metadata by default for the moderation queue and retains ID and status on a single read. Compare the [Admin tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js) and [access tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/post-access.test.js).
- The [comment mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js) picks ID, UUID, title, feature image and URL. Staff receive a custom excerpt or up to 500 characters of plaintext. The [URL helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/url.js) substitutes the preview URL for a draft. The [framework](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/utils/options.ts) normalizes fields before fetching, while the mapper also checks the original scalar field list.
- The [D1 projection](../../packages/database/src/comments.ts) reads the UUID with the comment. Only staff queries select status and article excerpt data. [D1 tests](../../packages/database/test/comments.test.ts) verify the returned fields and the withdrawal guards. The [router](../../apps/worker/src/comments/index.ts) distinguishes lists, detail, writes and the moderation queue. The [mapper](../../apps/worker/src/comments/output.ts) uses the [shared parser](../../apps/worker/src/posts/listing.ts) to select the relation and its URL independently.

## Reproduction

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) prerequisites. Unset `PARITY_TARGET`. The [discussion fixtures](../../packages/parity/README.md#compare-post-discussion-and-moderation) use separate local publications, synthetic sessions and a local mailbox. Compare each post with that publication's Admin response, so the origins and generated IDs can differ. Run the commands from the repository root.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/comment-post.test.ts test/comment-access.test.ts --mode changed --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/comment-post.test.ts test/comment-access.test.ts --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/comments-api.test.ts test/private-site.test.ts test/page-uuid.test.ts test/comments-browser.test.ts
done
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

The changed run should fail at the anonymous thread UUID and the paid paragraph. It removes the identifier and inserts the protected text into copies of the responses. The ordinary run restores the comparison.

## Expected and observed

The initial [post relation](../../packages/parity/test/comment-post.test.ts) and [paid access](../../packages/parity/test/comment-access.test.ts) checks passed on Ghost 6.85.0. On [72826b9](https://github.com/lukonik/ghostflare/commit/72826b9b36b5c166e7bb7ae91b484e1bbe7bac5a) they failed 14 assertions before the first test stopped at the empty field selection. Eight lacked a UUID, two included an unrequested relation, three omitted a requested relation and one lost the comment ID. Two repository checks also failed before the D1 change.

| Caller and request | Ghost 6.85.0 | Corrected local Worker |
| --- | --- | --- |
| Member creates a comment and replies with `include=post` | The published UUID matches Admin. A moderation edit ignores the include | Same |
| Anonymous, member and staff thread, detail and replies, plus staff moderation list | Published UUID and permalink. Default detail omits the relation. Staff see the article excerpt | Same on public and members-only posts. Only the signed-in viewer sees the restricted paragraph on the article |
| Explicit fields | With `include=post` alone, selecting only `id` drops the post. Adding `post_id` restores the UUID. Selecting `url` as well restores the permalink | Same. Uppercase, repeated and bracketed includes and empty fields also match |
| Anonymous and former paid reader | After grant removal both still see the discussion and UUID without article text or excerpt. The former subscriber can correct or remove the old comment and retract a vote. New votes and comments return 403 | Same. Source also removes the discussion mount and body for that reader |
| Staff after withdrawal and another edit | Same post UUID, preview URL and custom excerpt. Clearing the excerpt uses the updated article text | Same on detail, thread, replies and moderation list |

## Withdrawn discussions

**A maintainer decision is needed for readers.** After withdrawal the regular permalink returned 404 for anonymous and signed-in readers on both sites. Ghost still returned the discussion and draft preview link on the thread, comment detail and reply list, including after a later draft edit. The relation itself contained no article body or excerpt. The Worker returned empty lists and a 404 on detail. Neither the draft UUID nor the edited paragraph appeared in those Worker responses.

Matching Ghost would let a reader discover a draft preview through comments even if they never saved the earlier UUID. Keeping the Worker publication check prevents that discovery and changes behavior for clients revisiting a conversation. It cannot revoke previously shared previews. Both outcomes remain explicit in the test. Neither this difference nor [private-site redirect caching](G06c.md#review-and-limits) has approval.

## Independent review and limits

A supplementary comparison checked response status, post keys, UUID and URL against Admin for 236 published requests per site. It covered member creation of comments, replies and edits, staff imports and moderation, and member and staff field variants on detail, thread and replies. There were 190 differences on the original build. All 236 matched after the first correction. All four staff reads of withdrawn comments matched. Four member reads retained the withdrawal difference above.

A separate reviewer checked 18 query combinations on each of five routes for a restricted post. Comparing the surrounding comment as well as the relation exposed 37 differences in 90 requests. Repeated fields returned extra text and timestamps, some narrow reads loaded an unselected member, and reader lists showed comment text without selecting status. The site-wide reader list also lost the post when no field matched a comment column. The expanded paired test reproduced the differences. All 90 then agreed on response status, field names, comment HTML type, member presence, UUID and URL selection and protected article text.

**Pinned and counted comments.** On a pinned root, the reviewer found 29 differences in the pin value across those 90 requests. The [Ghost comment tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js) cover `fields=id,pinned` without an include. When `post` is the only include, the list computes a requested pin. A single lookup needs `pinned_at` to report it. Adding a like count loads the post even with a narrow selection. The list then drops the count and the detail retains it. The paired test checks these values on the same pinned root.

**Final independent run.** All 225 requests per site agreed across 45 query combinations on Admin detail and thread and Members API detail, thread and site-wide list. The reviewer checked status, comment and post keys, HTML type, pin, status, reaction and count values, member presence, UUID and link selection and reader text protection. The reviewer had no member session. The shared fixtures cover signed-in readers separately. Both sites caught the two deliberate changes and passed the restored checks.

Long staff excerpts, nested moderation cases under G06f, custom routes, hosted D1, distributed caches, reporting identifiers and connected billing were outside this comparison. No release decision.
