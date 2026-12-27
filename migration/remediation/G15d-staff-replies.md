# Staff reply counts through moderation

[Phase 8.5 · #143](https://github.com/lukonik/ghostflare/issues/143) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 21 and 23 · Requires #31, #32, #36 and #141.

**The default Admin reply list omits `count.replies`.** The [previous Worker](https://github.com/lukonik/ghostflare/commit/e26ab4f152892fd7612c27a0036d1498d593b121) returned an extra zero on the first answer. The [mapper](../../apps/worker/src/comments/output.ts) now uses the same rule for both reply lists. A direct read or an explicit request for `count.replies` still returns the thread total.

## Paired observations

The [HTTP comparison](../../packages/parity/test/staff-replies.test.ts) used Ghost 6.85.0 on SQLite and the built Worker on local D1. On a public post under **All members**, one free subscriber asked a question, a second answered, and the first responded to that answer. The questioner liked the answer. The second subscriber disliked and reported the response. The Owner and questioner shared an email address in separate sessions. All sign-in messages stayed in the local mailbox.

On each site the Owner, a guest and the answering subscriber made five reads in each of four states. All 60 returned 200. In every state the default and explicit reply pages showed both rows in order, with a total of two on one page at limit 15. Both rows kept the question as `parent_id`. Only the response had an `in_reply_to_id`, the ID of the answer.

| Answer state | Owner sees the answer and snippet | Guest and subscriber see them | Question counts for staff | Question counts for readers |
| --- | --- | --- | --- | --- |
| Published | Yes | Yes | 2 / 1 | 2 / 1 |
| Hidden by Owner | Yes | No | 2 / 1 | 1 / 0 |
| Restored by Owner | Yes | Yes | 2 / 1 | 2 / 1 |
| Deleted by its author | No | No | 1 / 0 | 1 / 0 |

Each pair gives `count.replies` then `count.direct_replies` on the question. The question counts visible replies. The reply page also keeps any unavailable row needed to reach the published response. Where the answer was unavailable, its HTML was null and the response quoted `[removed]` on default reads. No unavailable answer text appeared anywhere in those responses.

| Request | Answer | Response |
| --- | --- | --- |
| Default Admin reply page | One direct reply, one like, no dislikes or reports | Zero direct replies or likes, one dislike, one report |
| Default reader reply page | One direct reply, one like | Zero direct replies or likes |
| Either page with `include=count.replies,count.direct_replies` | 0 / 1 | 0 / 0 |
| Individual answer and response | Default counts plus `replies: 0` | Default counts plus `replies: 0` |

The two default reply pages returned member identities. Email and moderation fields appeared only for staff. Only the subscriber who had disliked the response saw `disliked: true`. Explicitly asking for the two counts left member and snippet null and omitted the personal reaction flags. All three individual reads kept the expected text, relationships and default reactions, including the replies embedded in the question.

## Sources and review

The [Admin route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/routes.js#L65) calls [adminReplies](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-controller.js#L146) in oldest-first order. [getAdminReplies](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L700) includes hidden rows. The [default relations](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L283) distinguish a reply page from a direct read. [Count queries](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L381) and [snippet mapping](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L56) use the viewer’s permissions. The upstream [deleted reply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L986) and [thread count](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L1188) cases informed the live checks.

The [Worker route](../../apps/worker/src/comments/index.ts) already distinguished reply lists and the [D1 repository](../../packages/database/src/comments.ts) already selected both rows and computed the counts. Independent code review confirmed the scope of the mapper change and the controls for explicit includes and direct reads. The [workspace notes](../../docs/workspace.md) now clarify that the answer row survives deletion when the response remains published.

Independent visual review compared all 64 [middle reply](G15d-middle-reply.md) pairs from the pinned client and Worker by pixels and inspected four representative pairs. The notice, placeholder, highlight and controls matched in those views. The central discussion shifted down by up to two pixels on the Worker. The [known footer difference](G15d-permalink-reply.md#limits) of about 50px on desktop remains. Static captures do not establish animation timing.

The comparison checked member IDs, names, UUID presence and staff fields. Exact UUID values, portraits, expertise, other staff roles, longer threads, cross-page navigation, other include combinations and notifications remain outside these results. Keep [editing after a fragment change](G15d-answer-fragment.md#review-and-limits), [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) open. No new exception.

## Reproduce

Follow [reference setup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and the [staff count commands](../../packages/parity/README.md#compare-staff-reply-counts). Ghost passed first. Both sites caught an extra zero added to a copy of the default Admin counts and passed after restoration. The unmodified Worker failed the same check without the deliberate change.

For the adjacent checks, build the [pinned discussion client](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and run from the repository root.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER -ErrorAction SilentlyContinue
$group = @("test/middle-reply.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/answer-fragment.test.ts")
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity @group --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

All six shared cases passed on both sites, including [#141](G15d-middle-reply.md) and [#142](G15d-answer-fragment.md). Ghost skipped the Worker-only keyboard focus check, which passed on the Worker. The pin, smoke check, frozen installs, builds, typecheck, lint and formatting passed. The client build warned about pnpm settings, a dependency’s Node.js version range and Vite imports. The Worker build warned about large chunks.

## Verification

Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce). For the unconfigured build use the [preview warmup](G05f-read-more.md#worker-preview-startup) and run Vitest serially with `CI=true` and the default timeout. Keep the compile cache for the rerun.

All 25 content observations agreed. The 229 migration checks passed. The inventory covered 10,202 paths in 69 groups. Two regenerations produced the same manifest. Removing the five new operations, issue, evidence and review entries recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 test files and 95 proposals. Remediation adds 690 operations and 100 test files. Independent review confirmed the totals and preservation of earlier work.

All 188 database tests passed. The first two serial Worker runs passed 129 of 130 tests. Only [unconfigured preview](../../apps/worker/test/worker.test.ts) exceeded the five-second timeout. During [ADR 0014 escalation](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff) a diagnostic warmup took 6.446 seconds. An isolated default run timed out while the database suite was running. After it finished, preview passed alone in 4.425 seconds but timed out in another serial run. The architect repeated the isolated test and the full serial suite with a warm cache. Both passed at the default timeout. Vitest reported 4.452 seconds alone and 5.000 seconds in the suite, with all 130 tests passing. The homepage returned 200 and unconfigured Admin setup returned 503. Both [routes](../../apps/worker/src/worker.ts) bypass the comment mapper. The cause of the startup variation remains unconfirmed. No threshold or test assertion changed.
