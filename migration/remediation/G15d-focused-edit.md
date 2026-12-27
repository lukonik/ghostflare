# Editing an answer in a focused Source discussion

[Phase 8.5 · #164](https://github.com/lukonik/ghostflare/issues/164) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134, #144, #153, #158, #159 and #163.

**Saving the fifth reply takes one PUT.** The answer changes in place. Its child stays visible and the article keeps the same address and reading position. Returning to the full discussion and opening the thread again shows the revision without another discussion request.

## Comparison

The [browser test](../../packages/parity/test/deep-replies.test.ts) uses two free subscribers on a public Source article under **All members**. The subscribers alternate one question and six replies. Each reply after the first answers the preceding message. The author of reply 5 opens the plain article and follows **Read more replies**. The two local Comments UI 1.6.0 builds on Ghost 6.85.0 with SQLite ran in Chrome before the built Worker on local D1. Each viewport used a fresh article.

| Step | 1280 × 800 | 390 × 844 |
| --- | --- | --- |
| Follow the link | Replies 4–6 appear. The fragment points to reply 5. Back points to reply 4. | Replies 3–6 appear. The fragment points to reply 4. Back points to reply 3. |
| Choose Edit on reply 5 | The editor has focus with a collapsed caret after “The west pier.” Save and Cancel are enabled. | Same text, caret and controls. |
| Change the text to “The east pier.” | The caret ends after the period. “Thank you.” stays visible below it. | Same text and visible response. |
| Save and reopen the thread | Only reply 5 shows **(edited)**. Replies 4–6 retain their levels, 36px apart. | Replies 3–6 retain their levels, 32px apart. Only reply 5 shows **(edited)**. |

Both Ghost clients and the corrected Worker kept the count at seven and the top of the discussion within one pixel of the viewport top. The focused view kept its address throughout the edit. The editor closed on save and the discussion document’s body had focus. No message was highlighted. The comparison takes captures without scrolling to arrange them.

The initial article visit read the count and the first discussion page. The edit sent one PUT to `/members/api/comments/{id}/` with a single comment containing reply 5’s ID and `<p>The east pier.</p>`. The 200 response retained the author, published status, question ID and immediate target of reply 4, with a new edit timestamp. The questioner separately read the full discussion through the members API and verified the seven IDs, authors, texts, publication states and relationships. Reply 6 still answered reply 5.

## Correction and review

On [the original Worker](https://github.com/lukonik/ghostflare/blob/0e057d45e6b3c5d3bd25631cd8eec6216cc6a067/apps/worker/src/source/comments.js#L880), the successful PUT was followed at each width by a count GET and a GET of the article’s first page in Best order with a limit of 20. The visible results passed. The request check detected both extra reads because the edited answer was outside the array of top-level questions.

Ghost’s [focused view](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/focused-thread.tsx#L48) passes the question through the [reply tree](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx#L55) to the [author’s form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L27). The [edit request](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287) returns one answer. [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) replaces that entry in the question’s reply list. The comparison combines the [upstream author edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838) with the [depth cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/threads.test.ts#L5).

The [Worker](../../apps/worker/src/source/comments.js) looks up the focused question, checks both reply relationships and finds the original answer by identity. It replaces the visible row with its existing children and updates the question’s reply list. A pending list read, disconnected row, replacement draft or mismatched response still triggers a refresh. The top-level question path still uses the returned thread. API permissions and storage are unchanged.

Independent code review confirmed the checks on the returned answer, the retained refresh path and the existing editor and posting assertions. Independent visual review compared all 30 captures. Both Ghost builds and the corrected Worker agreed on the messages, controls, edited labels, nesting and navigation. The Worker’s desktop discussion and footer appeared about one pixel higher in some views. Browser assertions checked focus and navigation separately.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused edit commands](../../packages/parity/README.md#edit-a-deep-reply). For the original failure, build a separate export of 0e057d4 with the updated [deep reply test](../../packages/parity/test/deep-replies.test.ts) and [comment fixture](../../packages/parity/comment-fixture.ts). Run the Worker comparison with `-t 'Edit the fifth'`. The unchanged earlier edit test in that export can still use its own caret helper.

Run the [29 adjacent files](G15d-guest-actions.md#reproduce) in four groups on the pinned client and the same Worker build. Files ran serially within each group. All four Ghost groups started together. Worker groups overlapped in pairs. Keep `comments-api` and `comments-browser` in the same group. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and the [Worker preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The packaged and pinned clients passed the new edit case before the original Worker failed both request checks. The corrected Worker passed. In changed mode the pinned client and Worker each detected 38 altered observations across nine tests, including a simulated count read after each edit. Vitest grouped them into 34 reports. Both sites passed all nine restored tests and the 54 shared adjacent cases. Four additional Worker cases passed across attempts, including the retry below. The [late Best page](G15d-pending-sort.md#late-page-decision) still has distinct expectations.

The reference pin, startup, smoke check and shutdown passed. Both frozen installs and builds, typecheck, lint, formatting, 25 content observations, 188 database tests and 130 Worker tests passed. The unconfigured preview took 4.218 seconds alone and 4.298 seconds in the serial suite at the default timeout after warmup. Warnings included pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks.

All 250 migration checks passed. The inventory covered 10,202 paths in 69 groups without omissions or duplicates. Regeneration preserved the manifest. Independent inventory review removed only #164’s six operations and associated records in memory and recovered the previous manifest exactly. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 796 operations and 112 comparison files. Six classification decisions remain open.

### Returning to an answer while page two loads

The [Worker-only navigation case](../../packages/parity/test/paged-answer.test.ts#L109) holds page two during a direct visit to an answer, changes the fragment to the discussion and returns to the answer before releasing the response. This case never opens an editor. The shared edit-and-reload case passed. The [previous intermittent failure](G15d-saved-votes.md#verification) recurred while other browser suites ran.

| Attempt | Distance of the answer from center after settling |
| --- | --- |
| Adjacent Worker suite | 9.89px |
| Filtered retry | 7.89px |
| Independent migration review, full file | 9.89px |
| Architecture review, filtered case | 10.89px |

The answer appeared and was marked each time. The [six-pixel check](../../packages/parity/comment-links.ts#L143) failed before the final URL and read-count assertions. The logs do not identify the failing viewport or direction of the offset. After the other comparisons finished, the unchanged case passed separately on a clean offline build of 0e057d4 and the corrected Worker. Both widths reached the correct address with one page-two request. Run `pnpm parity test/paged-answer.test.ts -t 'Following the link again' --reporter=verbose` with `PARITY_WORKER=1`. A passing isolated run leaves the timing difference open.

The [pinned navigation helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L113) defers scrolling to the discussion and can wait for the iframe to resize when locating an answer. The Worker starts a smooth scroll immediately and centers the newly available answer after the pending page arrives. Architecture review identified possible overlap between those movements. No frame trace established the cause. Compare a quick return, a return during motion and a visit that stays at the discussion. Measure the answer bounds, scroll position and loading indicator at both widths. Preserve the existing tolerance and the manual page-read controls.

## Editing in the full discussion

Independent review found a separate case on an ordinary article. Ghost’s [ThreadedReplies](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/threaded-replies.tsx#L15) passes the question to the same edit action. With no focused thread, the Worker still looks for the answer among top-level questions and falls back to a full refresh. [#144](G15d-edit-answer.md) checked the notice after following an unavailable question and switching to an answer. It did not assert the subsequent GETs on a plain article.

Compare a question, a direct answer and a nested response from two alternating subscribers. Open the plain public article under **All members** as the author of the first answer and edit that answer. Check the editor and caret, requests, visible response, position, marks, address, count and durable relationships at both widths. This finding awaits a browser comparison.

## Limits

This case covers an author editing a single plain answer after following the first continuation. Direct entry, parent edits, rich formatting, overlapping work, failures, unavailable parents, paid subscribers, moderation, other branches and longer threads remain separate. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open.
