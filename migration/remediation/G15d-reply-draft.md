# When another reply arrives before Save

[Phase 8.5 · #169](https://github.com/lukonik/ghostflare/issues/169) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134, #156, #157, #166 and #168.

**Ghost 6.85.0 discards the unsaved edit when the second answer appears.** The Worker keeps the edit and now restores keyboard focus. Waiting for the new answer to appear before editing produces the same result on all three clients. [Criterion 2 remains open](#draft-loss-decision).

## What the author typed and saved

The [browser comparison](../../packages/parity/test/deep-replies.test.ts) uses two free subscribers on a public Source article with **All members** selected. One asks “Which pier?” and the other answers “The west pier.” The answering subscriber opens the plain article, posts “Board at eight.” under the same question, then edits the first answer. Chrome fetches the real list containing both answers and holds delivery until the specified step.

The packaged and pinned Comments UI 1.6.0 clients ran first on Ghost 6.85.0 with SQLite. The Worker used local D1. Each result below held at 1280 × 800 and 390 × 844. Offsets count characters before the collapsed caret.

| Step | List arrives during editing on Ghost | List arrives during editing on the Worker | Edit after delivery on all three |
| --- | --- | --- | --- |
| Type “The east pier.” and move left ten places | Before “east” at 4 | Before “east” at 4 | Before “east” at 4 |
| Ready to continue after the highlight fades | “The west pier.” at 14 | “The east pier.” at 4 | “The east pier.” at 4 |
| Type `north` without clicking or refocusing | “The west pier.north” at 19 | “The northeast pier.” at 9 | “The northeast pier.” at 9 |
| Save and reload | “The west pier.north” | “The northeast pier.” | “The northeast pier.” |

The browser read the count and first Best page on entry and reload. Between them it made just three discussion requests. A POST to `/members/api/comments/` returned 201 and a new ID. The GET to `/members/api/comments/{question}/replies/?limit=100&page=1` returned 200 with both direct answers, the original wording and no next page. The PUT to `/members/api/comments/{answer}/` sent the first answer’s ID and the exact text above in one paragraph. It returned 200 and an edit timestamp.

The busy form stayed visible with the second answer locked and two messages counted. Delivery closed that form, raised the count to three and highlighted only “Board at eight.” Its paragraph settled within six pixels of center before and after the mark faded. The address stayed unchanged. Continued typing and Save held the reading position. Only the first answer gained an edited label. Both answers were in view on reload.

The questioner read the original answer after POST, after list delivery and immediately before Save. Only the PUT changed the stored text. The questioner verified that text after Save and again on reload, including the IDs, authors, presence of an edit timestamp on the first answer alone, published status, common parent and absence of an intermediate target. The [opposite response order](G15d-reply-edit.md) can show stale text after a successful save. Here the two sites send different revisions.

## Draft loss decision

**Baseline failure.** The pinned [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L146) supplies new reply objects. The [thread graph](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/thread-graph.ts#L22) copies each reply. [ReplyTree](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx#L69) keeps the same keys, but [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L16) derives its configuration from the comment object. [useEditor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/hooks.ts#L55) recreates the editor with the published HTML. The form focuses it at the end. This case combines the upstream [reply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L275) and [edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838) actions.

**Worker.** The [original script](https://github.com/lukonik/ghostflare/blob/b37a32f7f35b654a18831e14d34a5eb6f6b5b6f0/apps/worker/src/source/comments.js#L533) rebuilt the open editor from the saved draft. The pending test stopped on desktop with “The east pier.”, no focus and offset 14. Editing after delivery passed. The [correction](../../apps/worker/src/source/comments.js) carries the selection to the same answer’s editable field only when it held focus and the replacement contains the same text. Restoring focus without scrolling lets navigation center the new reply. In a separate Worker regression the author moved to the main comment field before delivery. Typing a question mark completed “When?” there and the draft remained unsent. No change to the API, permissions, storage or theme template.

**Maintainer decision required.** Keeping the draft avoids losing unsent text and preserves the intended insertion point. Matching the baseline would reset the text and selection, changing the content the reader may publish on the next Save. No exception is approved. Recheck both delivery orders, the actual PUT, the second reader’s view and reload after a decision. The tests assert each observed outcome separately. Passing both does not establish agreement.

## Independent review

Architecture review traced the reset through the editor configuration and recommended limiting restoration to the active answer in the replaced group. Code review confirmed the unresolved difference in what readers can publish. The reviewer found no additional blocker in the focus correction or the earlier response order tests and prompted a clarification that the questioner checks the presence of the edit timestamp.

Visual review covered 72 captures across 24 combinations of sequence, step and viewport. In `reply-draft-pending/`, compare `ghost-list-390.png` and `worker-list-390.png` for the reset, then `typed`, `put` and `reload` at both widths for its effect. Both Ghost builds agreed. In `reply-draft-settled/`, all three clients showed the same words. Only the second answer was highlighted on delivery. The Worker’s heading was outside the viewport on reload. The [plain reload positions](G15d-permalink-reply.md#navigation-and-review) and [desktop footer spacing](G15d-deep-replies.md#browser-back-and-visual-review) still differ. The browser checks establish focus and selection separately.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [typing comparison](../../packages/parity/README.md#keep-typing-when-replies-arrive). To see the original failure, build a disposable export of b37a32f with only the updated [input helper](../../packages/parity/comment-fixture.ts) and [deep reply tests](../../packages/parity/test/deep-replies.test.ts). Run the Worker case with `-t 'Keep typing'`.

For the adjacent comparisons use the [23 files from #153](G15d-edit-submission.md#reproduce) plus `unavailable-submission.test.ts`, `repeated-pagination.test.ts`, `pending-sort.test.ts`, `reply-reads.test.ts`, `discussion-prompts.test.ts` and `member-portal.test.ts`. Keep `comments-api` and `comments-browser` in the same serial group. Run the remaining deep reply cases separately. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

An initial probe replaced the answer with “The pier.” and expected the shorter draft to survive. Both Ghost clients restored the published answer. The final comparison enters the replacement by keyboard. Home followed by four right arrows left the caret at the end on the pinned client during setup. Ten left arrows from the verified end placed it at offset four before delivery. In an early Worker run both focus and sorting checks passed their assertions but Playwright reported four unhandled route errors during the sort. The comparison now keeps the route until delivery completes, then removes it. Both checks passed together without errors.

The pinned client and the Worker each detected four deliberate one-character shifts to the observed caret and four altered observations of the first answer in #168. No request or draft was altered by those checks. Both Ghost builds and the Worker passed both typing cases after route cleanup. The earlier edit cases also passed on the pinned client and Worker.

Across 30 files, 70 shared cases passed per site. These include the separate observations here and on [#155](G15d-pending-sort.md#late-page-decision). Six additional Worker cases passed for focus moved during delivery, sorting after posting, deletion focus, repeated navigation during loading, stale Portal controls and the longer newsletter directory.

The Ghost 6.85.0 pin, reference startup, smoke and shutdown, frozen installs, both builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 188 database and 130 Worker tests passed. The unconfigured preview took 4.366 seconds in warmup, 3.452 seconds alone and 3.231 seconds in the serial suite. The last two used the default timeout. Warnings covered upstream pnpm settings, a dependency’s Node.js range, Vite configuration, large chunks, SQLite’s experimental status and a busy local inspector port.

All 255 migration checks passed. Regeneration preserved the manifest. Independent inventory review found no omissions or duplicate paths across 10,202 files and gitlinks in 69 groups. Removing only #169’s assignment, evidence, review and five operations in memory recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 823 operations and 112 comparison files. Six classification decisions remain open.

## Editing beside a link

[The earlier edit check](G15d-edit-comment.md#review-and-limits) verifies an unchanged labeled link followed by Ctrl+Enter. A different path needs comparison. The [Ghost editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/editor.ts#L25) supports links. The Worker’s [edit handler](../../apps/worker/src/source/comments.js) passes changed text to `compose`, which builds a plain paragraph with line breaks. Reuse [the labeled link fixture](../../packages/parity/test/edit-comment.test.ts#L290) and the existing answer. Change ordinary words after “the route” and choose Save. Compare the label and destination, PUT, saved markup, edited label, reply and both subscribers’ reloads with the unchanged shortcut. This is a source finding. The changed paragraph needs paired browser evidence.

Changes inside the link, other rich markup, concurrent writes, redraws before POST finishes, longer lists, failures, moderation and exact animation timing remain separate. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release review](../sessions/phase-9.md) remain open.
