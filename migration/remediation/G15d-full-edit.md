# Editing a visible answer in the full Source discussion

[Phase 8.5 · #166](https://github.com/lukonik/ghostflare/issues/166) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134, #137, #144, #153 and #164.

**One PUT saves the answer and keeps the response below it.** On an ordinary article the Worker used to fetch the discussion count and the first page again. The corrected Worker uses the saved answer directly, as both Ghost clients do.

## Comparison

The [browser test](../../packages/parity/test/deep-replies.test.ts) uses two free subscribers, a public Source article and **All members**. At each width the first subscriber asks “Which pier?”, the second answers “The west pier.” and the first replies “Thank you.” The second subscriber opens the article without a fragment. The test scrolls the answer into view once before editing. It runs in Chrome with both local Comments UI 1.6.0 builds on Ghost 6.85.0 with SQLite, then the built Worker with local D1.

| Step | Observed on both Ghost clients and the corrected Worker |
| --- | --- |
| Open the article | The count and first page load. All three messages appear, indented by 36px per level at 1280 × 800 and 32px at 390 × 844. No message is marked or labeled as edited. |
| Choose Edit on the answer | The editor has focus. The caret is collapsed after the period. Save and Cancel are enabled. The nested response remains visible. |
| Replace the answer with “The east pier.” | The caret ends after the new period. The response stays below the form. The address, scroll position and count stay the same. |
| Save | The form closes and the discussion document’s body has focus. Only the answer shows **(edited)**. The texts, links and levels remain in order. The article stays at the same position with no fragment or highlight. |
| Read again as the questioner | All three messages retain their IDs, authors and published status. Both replies still belong to the question. The answer has no intermediate target and the final response still points to the revised answer. |

The PUT to `/members/api/comments/{id}/` carries a single comment with the answer ID and `<p>The east pier.</p>`. The 200 response has the revised paragraph, an edit timestamp and the same author and relationships. The questioner’s independent read uses the members API outside the editing browser’s request log.

## Source and review

Ghost’s [ThreadedReplies](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/threaded-replies.tsx#L15) passes the question through [ReplyTree](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx#L55). The [author’s editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L27) positions the caret and dispatches the [edit request](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287). [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) replaces one entry in the question’s flat reply list. The [edited label](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L348) follows the timestamp. The comparison extends the [upstream author edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838) to an answer with a child.

The [original Worker](https://github.com/lukonik/ghostflare/blob/6ba09dad6302cd5a7154df4a83850870c73038c0/apps/worker/src/source/comments.js#L890) looked for the answer among the top-level questions unless the thread was focused. At both widths the edit succeeded but the browser then requested the count and page 1 in Best order with a limit of 20. The request comparison caught both extra GETs.

The [Worker](../../apps/worker/src/source/comments.js) now distinguishes replies by their root ID. In the full discussion it finds the published question in the loaded list. A [focused edit](G15d-focused-edit.md) still looks up the active thread. Both paths check the returned relationships, locate the original answer by identity and reuse its children. Pending list reads, disconnected rows, superseding drafts and mismatched responses retain the refresh fallback. Question edits still use the returned thread. No API, permission or storage change.

Independent code review confirmed the replacement checks and the focused edit assertions. Independent visual review compared 24 captures. Both Ghost builds looked alike at all four stages. The Worker’s answer and following content sat about one pixel higher. On desktop the [known footer difference](G15d-deep-replies.md#browser-back-and-visual-review) remained. Social icons sat about 48px lower, putting footer text below the capture. Compare `ghost-open-1280.png` with `worker-open-1280.png`. The browser assertions check focus, caret and address separately.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [full discussion commands](../../packages/parity/README.md#edit-an-answer-in-the-full-discussion). For the original failure, build a separate export of 6ba09da with only the updated `packages/parity/test/deep-replies.test.ts`. Use `-t 'Edit a visible'` on the Worker. For the two edit controls use `-t 'Edit the fifth|Edit a visible'` with `--mode changed`. Remove both options for the full restored file.

Run the [29 adjacent files](G15d-guest-actions.md#reproduce) with the pinned client and the same Worker build. Keep each group serial, including the shared port for `comments-api` and `comments-browser`. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and the [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The packaged and pinned clients passed the new comparison before the original Worker failed at both widths. The corrected Worker passed the same comparison. In changed mode the pinned client and Worker each caught four simulated count requests, one per width for the focused edit and the full discussion edit. The browser sent no additional request.

Both sites passed all 10 restored cases and all 55 shared cases in the 29 adjacent files. The Worker also passed four checks for deletion focus, repeated navigation while loading, stale Portal controls and the longer newsletter directory. The [late Best page](G15d-pending-sort.md#late-page-decision) still has different expected results. The four Ghost groups ran concurrently. The Worker ran two groups at a time.

The pin, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. Unconfigured preview took 3.774 seconds during warmup, 2.664 seconds alone and 3.351 seconds in the serial suite at the default timeout. Warnings concerned pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks.

All 252 migration checks passed. The inventory covered 10,202 paths in 69 groups with no omissions or duplicates. Regeneration preserved the updated manifest. Independent inventory review removed only #166’s six operations and associated records in memory and recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 807 operations and 112 files. Six classification decisions remain open.

## Overlapping reply read

Independent review identified an untested order of requests. Start another reply under the same question. Hold its replies GET after the server has returned the previous answer text. Edit the answer and let the PUT complete before releasing that older response. The Worker’s `showSavedReply` checks whether the group remains connected. An edit in place can leave it connected. Ghost’s [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132) also takes replies from a separate read. Compare the displayed and stored texts after each response and on reload before drawing a conclusion about stale text. The [existing stale-list comparison](G15d-stale-replies.md) covers a missing new reply.

## Limits

This case covers one plain answer, its visible response and a published question. Editing other levels, branching, moderation, direct links, unavailable parents, rich formatting, simultaneous changes and failed requests need separate evidence. The [initial loading layout](G15d-pending-answer.md#limits), [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open.
