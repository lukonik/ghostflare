# Following a response when its answer is unavailable

[Phase 8.5 · #141](https://github.com/lukonik/ghostflare/issues/141) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #137, #138, #139 and #140.

**The response keeps its link and its place in the discussion.** Hiding or deleting the answer leaves a placeholder without actions. Readers following the answer link reach a notice. Following the response link still centers and highlights the response. The Worker needed a correction to the counts returned by the reader API.

## Paired observations

The [fixture](../../packages/parity/comment-links.ts) published a 32-paragraph public Source post per width under **All members**. A free subscriber asked about a Sunday ferry, a second subscriber answered and the questioner responded “Thank you.” The [comparison](../../packages/parity/test/middle-reply.test.ts) used separate Chrome contexts for a guest and the answering subscriber at 1280 × 800 and 390 × 844. Sign-in mail stayed in the loopback mailbox. Ghost 6.85.0 ran on SQLite with the [packaged and pinned Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds). The Worker ran on local D1.

Each build passed 64 visits across two readers, two widths, four states, two links and two actions, opening and reloading. Every article returned 200 and retained its URL and fragment.

| Answer state | Count | Answer link | Response link |
| --- | ---: | --- | --- |
| Published | 3 | Answer centered and marked | Response centered and marked |
| Hidden by staff | 2 | Notice above the controls, no mark | Response marked below “This comment has been hidden.” |
| Restored by staff | 3 | Same answer centered and marked again | Response centered and marked |
| Deleted by its author | 2 | Notice above the controls, no mark | Response marked below “This comment has been removed.” |

The question and response kept Like, Dislike and Reply. The subscriber also had a menu on each published row. Neither reader had buttons on the unavailable answer. The response remained two levels in, 72px from the question text on desktop and 64px on the phone. The first packaged run measured the edge of Ghost’s [padded wrapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L504) and saw 40px instead of 36px to the placeholder. Measuring the paragraph itself gave one 36px step on desktop and 32px on mobile on both sites.

The [landing check](../../packages/parity/comment-links.ts) measured settled positions before capture without scrolling the test page into place. Published targets landed within six pixels of center. For unavailable answers the discussion started within one pixel of 76px above the midpoint. The notice can leave the placeholder below the fold. Reloading the response after hiding the answer and reloading the restored answer also confirmed that each highlight cleared.

## Reader API

The [pinned client test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/content.test.ts#L138) supplies a deleted reply and a surviving child. Here both readers fetched the real post list, three direct reads, the question’s replies and the replies with `include=count.replies,count.direct_replies` in each state. All six reads returned 200.

| Observation | Published or restored | Hidden or deleted |
| --- | --- | --- |
| Question’s `count.replies` / `count.direct_replies` | 2 / 1 | 1 / 0 |
| Question’s reply page | Two rows, total 2 | Same rows and total, including the placeholder |
| Answer HTML / direct replies | Saved HTML / 1 | `null` / 1 |
| Response snippet / direct replies | Answer text / 0 | `[removed]` / 0 |

Both replies kept the question’s `parent_id`. Only the response had an `in_reply_to_id`, the original answer ID. The [mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L58) redacts the snippet and body independently. No unavailable text appeared in the reader responses, article HTML or rendered thread. The [source read filter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L276) suggests a deleted ID could return 404. In these runs even the direct read returned 200 with status `deleted` and null HTML. The test follows the running reference. The cause of that discrepancy is unverified.

[Ghost’s default relations](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L283) load direct counts and reactions for a reply page. On [01f39b8](https://github.com/lukonik/ghostflare/commit/01f39b83801b7d99986732cbae94712a01df8ad8) the Worker added `replies: 0` to each row’s count. The regression check failed on the first answer. The [route](../../apps/worker/src/comments/index.ts) now identifies the replies endpoint for the [output mapper](../../apps/worker/src/comments/output.ts). Both sites omit that key on default reader reply lists and keep it on direct reads and explicit includes. The [database selection](../../packages/database/src/comments.ts) and [Source thread](../../apps/worker/src/source/comments.js) already preserved the published descendant. See the [server count tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1605), [thread graph](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/thread-graph.ts#L39) and [unpublished row](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L258).

## Review

Independent code review confirmed the reader count correction and its explicit-include control. The visual reviewer compared all 64 pinned and Worker pairs by pixels and inspected representative captures. The Worker discussion sat about one to two pixels lower in some views. The [known desktop footer difference](G15d-permalink-reply.md#limits) of about 50px remains. Across the two Ghost builds, 51 pairs were pixel-identical. The other 13 differed only within highlighted text. The captures do not establish animation timing.

## Limits

Independent review identified an unverified [staff reply list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L691) difference. Compare the default Admin replies endpoint with explicit counts separately. This change leaves staff output alone.

The [reverse fragment change](G15d-parent-link.md#limits) also remains open. Ghost’s [hash handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L202) sets a scroll target for a published answer. The Worker clears the notice at the start of every jump. Check whether a notice from opening an unavailable question persists when only the fragment changes to the answer. Longer threads, other deleted replies, pagination, off-page links and other moderation actions remain separate. No new exception. [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) remain open.

## Reproduce

Follow [reference startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and the [middle reply commands](../../packages/parity/README.md#compare-links-to-answers-with-a-visible-response). Keep `$client` for the adjacent links and replies. Run the packaged client, pinned client and Worker in turn.

```powershell
$links = @("test/parent-link.test.ts", "test/unavailable-comment.test.ts", "test/permalink-reply.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts")
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  pnpm parity @links --reporter=verbose
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  pnpm parity @links --reporter=verbose
  Remove-Item Env:PARITY_COMMENTS_BUNDLE
  $env:PARITY_WORKER = "1"
  pnpm parity @links --reporter=verbose
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Follow the [sorting instructions](G15d-comment-sorting.md#reproduce) with `test/comment-sorting.test.ts` added to the first adjacent group. Use the same database, content, inventory, manifest and audit checks. For the Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) on the preview test alone, then set `CI=true` and run the serial suite at the default timeout with that cache.

Both sites detected the deliberately substituted answer text in the response snippet. Restored comparisons and all six adjacent link and reply cases passed on each build. The other 24 shared cases passed on both sites. The Worker also passed the three additional cases for stale Portal controls, a large newsletter directory and Source design. All ten tests in the first Worker group passed, but Vitest exited with an error. Playwright reported “Route is already handled!” during the sorting test. All ten tests passed on an unchanged repeat with a clean exit. The cause remains unverified. All 25 content observations agreed.

The pin, reference smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The isolated client warned about package manager settings, a dependency’s Node.js range and Vite configuration. The Worker build warned about large chunks. All 188 database and 130 Worker tests passed. Preview took 5.550 seconds in warmup and 4.010 seconds at the default timeout.

All 227 migration checks passed. Inventory covered 10,202 paths in 69 groups. Repeated generation preserved the manifest. Removing only #141’s issue, evidence, review and four operations in each of the two groups recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 test files and 95 proposals. Remediation adds 680 operations and 98 files, including eight operations and one test file for #141.
