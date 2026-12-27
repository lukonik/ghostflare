# Editing a question before posting from an unavailable link

[Phase 8.5 · #153](https://github.com/lukonik/ghostflare/issues/153) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134, #138, #139 and #151.

**Saving a question keeps the unavailable-link notice and the reader’s position.** Posting a second question then highlights the new text. A published link still selects its original destination on reload. A separate check caught an outdated answer in the first correction.

## Paired observations

The [comparison](../../packages/parity/test/unavailable-submission.test.ts) extends [#151](G15d-unavailable-submission.md). It runs in Chrome on Ghost 6.85.0 with SQLite and [both local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds), then on the built Worker with local D1. Each client runs four cases at 1280 × 800 and 390 × 844. The [fixture](../../packages/parity/comment-links.ts) publishes separate tall public Source articles under **All members**. Two free subscribers sign in through a local mailbox.

The second subscriber owns the ferry question. The link points to an absent ID or a different question by the first subscriber. In three separate visits that question is hidden by staff, deleted by its author or still published. None has replies. The reader waits for any initial highlight to fade before opening **Edit**.

| Step | Absent, hidden or deleted | Published control |
| --- | --- | --- |
| Follow link | The notice appears above the editor. The ferry question is the sole visible message. | The linked text appears centered and marked above the ferry question. The count is 2. |
| Save the revised ferry question | The notice remains. The count stays at 1. | The linked question stays first. No notice appears and the count stays at 2. |
| Post “Can I bring my bicycle?” | The new question briefly takes the highlight. It appears first. The count rises to 2. | The new question appears first without a mark. The count rises to 3. |
| Reload | Both questions keep their order and the notice returns without a mark. | The link centers and marks the original destination, now second. |

All three clients agreed. The address stayed fixed. **Save** kept the scroll offset, changed the paragraph from “first ferry” to “early ferry” and added one **(edited)** indicator to the same timestamp link. The [submission check](../../packages/parity/submit-question.ts) waited for full expansion and aligned the button 340 pixels from the top. The new text settled within six pixels of one editor header above center after the form closed. Reload used the [same landing checks as #151](G15d-unavailable-submission.md#scroll-position).

On entry and reload the article returned 200. The clients read the count, the first 20 questions in Best order and the linked ID. Only the absent ID returned 404. The check permits either initial count and page order, query parameter order and an optional trailing slash. One PUT of the ferry question ID and HTML returned 200. One POST returned 201 with the new top-level question. Neither action repeated the reads. Fresh guest listings confirmed each saved ID, order, text, authorship and empty reply list. Hidden and deleted text stayed out of the article, discussion, browser GET responses, edit response and guest reads. Direct guest reads returned null HTML for both moderated questions.

## Cause and correction

Ghost’s [edit form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L47) supplies the ID and HTML. The [edit action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) replaces the returned question and keeps the [initial selection and notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L363). The [highlight rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L198) allows a new mark when the unavailable link left no selection. The [upstream link tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L176) cover the initial notice.

On [2b90cd0](https://github.com/lukonik/ghostflare/commit/2b90cd0d38798fc871cc3f32e19e85a57805c966) the Worker reloaded the count and list after every edit. For the absent ID it also read the destination. For the hidden and deleted IDs it read the destination and its thread. The hidden notice briefly disappeared in the first run. A diagnostic run continued past the extra reads. All three unavailable links lost the highlight on the new question. The published control retained its expected behavior apart from the two extra reads.

The [Worker](../../apps/worker/src/source/comments.js) now reads the PUT response and replaces the loaded question at its existing index. It rebuilds that thread with the usual markup and reply handling. It leaves the other threads, count, address, notice and selection alone. Replies, detached rows, pending page loads, replacement drafts and incomplete or mismatched thread data retain the refresh path. This change leaves the API and access rules unchanged.

## An answer changes during the edit

Independent review found that the first fix updated just the question text and edit time. The [new check in the edit comparison](../../packages/parity/test/edit-comment.test.ts) starts with a visible question and one answer. The questioner opens the editor. The second subscriber changes the departure time from eight to nine through the member API before the questioner saves. Both requests finish separately.

The [Ghost model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L236) and [Worker repository](../../packages/database/src/comments.ts) include the current replies in the saved thread. Both Ghost clients immediately displayed nine. The first Worker fix returned nine in the PUT but still displayed eight. Replacing the entire returned thread corrected the display at both widths. Both rows showed **(edited)**, the count remained 2 and the guest read confirmed both revisions. The original unchanged-reply check also passed. Independent re-review found no blocker.

## Review and limits

Independent visual review checked all 96 captures in `packages/parity/test-results/edit-submission/`. The two Ghost builds produced 32 identical image pairs. On each client the absent, hidden and deleted visits produced identical images at each step and width. The reviewer compared ten final Ghost and Worker pairs, covering the edited and saved states for both distinct destinations at both widths, plus desktop reload for an absent question and phone reload for a published one. The discussion text, order, labels, counts, notice and highlights matched.

The Worker discussion sat about two pixels lower in some views. In `missing-saved-1280`, `published-edited-1280` and `missing-reload-1280` its social and footer area sat about 50 pixels lower. In `published-saved-390` the divider below Read more appeared at the bottom of the Ghost capture and outside the Worker view. The stills do not establish the cause, focus or animation timing.

The [earlier footer offset](G15d-unavailable-submission.md#review-and-limits) remains visible. Precise animation timing, keyboard order, focus within an active reply, overlapping saves, concurrent reply additions or removals, changing links or reopening the editor while saving, other moderation flows, rich editing and notifications remain separate. Review also noted that [Ghost’s reply submission](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132) fetches replies for the parent while the Worker refreshes loaded pages. The effect of that request difference on other discussions still needs comparison.

[Repeated clicks during Load more](G15d-pending-fragment.md#review-and-limits) remain unverified. The [#131 whitespace decision](G15d-first-comment.md#whitespace-refusal) and [#45 release review](https://github.com/lukonik/ghostflare/issues/45) stay open. No new exception.

## Reproduce

Use the [reference setup, smoke and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [discussion client build](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu). Follow the [unavailable submission commands](../../packages/parity/README.md#post-a-question-from-an-unavailable-link) with `-t "edits then posts"` for the new cases. Omit the filter on restored runs to include the #151 controls. Use the [edit commands](../../packages/parity/README.md#compare-edits-to-a-saved-comment) with `-t "picks up"` for the two-reader regression. Run the [adjacent commands](G15d-staff-replies.md#reproduce) with this group after the build finishes. Keep each port pair free until its fixture shuts down.

```powershell
$group = @("test/paged-question.test.ts", "test/paged-answer.test.ts", "test/edit-answer.test.ts", "test/comment-sorting.test.ts", "test/edit-comment.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/first-comment.test.ts", "test/saved-comment.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts", "test/unavailable-comment.test.ts", "test/linked-sorting.test.ts", "test/unloaded-fragment.test.ts", "test/linked-submission.test.ts", "test/submission-pagination.test.ts")
```

Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce). Use the [preview warmup](G05f-read-more.md#worker-preview-startup) and run the serial Worker suite with the same compile cache, CI mode and default timeout.

## Verification

Both local Ghost builds passed all four link states at both widths before the Worker change. The final Worker passed all eight visits. Adding the ferry question to the observed highlights caused four intended failures on the pinned client and four on the final Worker. Restored runs passed all eight cases per target, including the four #151 controls.

The 23 adjacent files contributed 32 more shared cases, including both question edits, manual pagination during a fragment change and the #152 page boundaries. The Worker also passed deletion focus and repeated navigation during a pending direct read. Across the focused and adjacent files this gives 40 shared cases and two Worker-only cases. The following retries are included in those totals.

- The first guest assertion in the revised-answer check expected a null edit time. The packaged client correctly returned a timestamp. The check now requires a timestamp for a revised answer and null for the untouched control. Both clients passed.
- A simultaneous Ghost run occupied the new comparison’s mailbox port. The fixture cleaned up its temporary project. Both edit cases passed together after the other run finished.
- The earlier unavailable-link check on Ghost missed the loader center by 124.22 pixels. It passed unchanged in a separate run. The cause is unconfirmed.
- The first Worker group overlapped the rebuild. The first-comment case could not open the build configuration during replacement. It passed on the finished build. The earlier cases and the pending reads were checked again on that build.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint, formatting and 25 content comparisons passed. The client warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker warned about chunk sizes. All 188 database tests and 130 Worker tests passed. Unconfigured preview took 5.883 seconds in the diagnostic warmup and 3.515 seconds at the default timeout.

All 239 migration checks passed. Inventory accounted for 10,202 paths in 69 groups. Regeneration preserved the manifest. Independent review recovered the previous manifest by removing the #153 issue, evidence, review and five operations in memory. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 734 operations and 108 files. This batch extends two existing comparisons.
