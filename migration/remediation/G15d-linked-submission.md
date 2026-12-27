# Posting a question after following a comment link

[Phase 8.5 · #150](https://github.com/lukonik/ghostflare/issues/150) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #135, #138, #145 and #146.

**A new question appears above all the threads the reader has loaded.** Submitting it moves the reader to their question. The address keeps the original link. Reloading returns to the linked message.

## Paired observations

The [shared comparison](../../packages/parity/test/linked-submission.test.ts) runs at 1280 × 800 and 390 × 844 on Ghost 6.85.0 with SQLite and [two local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds), then on the built Worker with local D1. Each visit uses a fresh tall public Source article under **All members**. The [fixture](../../packages/parity/paged-discussion.ts) gives one free subscriber 41 equally ranked questions one second apart and a second subscriber one published answer to question 22. Both use a local mailbox.

The questioner opens the link to the question, the link to the answer or the article without a fragment. They wait for the mark to disappear, type “Can I bring my bicycle?” in the main editor, wait for the editor to expand and click the submit button. The following outcomes agreed.

| Step | Direct question or answer link | Plain article |
| --- | --- | --- |
| Arrival | The count, first page, linked message and second page return 200. Best shows questions 1–40 and the answer under question 22. Only the linked text is centered and marked. Load more shows 1. | The count and first page return 200. The reader sees questions 1–20 and Load more shows 21. No mark. |
| Save | One POST returns 201. The new question appears above all 40 questions. The original thread remains intact. No message is marked. Load more still shows 1. | The same single POST puts the new question above all 20 questions. Only the new text is marked. Load more still shows 21. |
| Reload | The original reads repeat. The linked message returns to the center with a mark. The new question and original questions 1–39 are loaded. Load more shows 2. | The new question remains in view without a mark. The original questions 1–19 follow it. Load more shows 22. |

All articles returned 200. The count rose from 42 to 43, including the answer. The submitted paragraph was published under the questioner’s identity with no parent or reply target. The submit button became inactive. A fresh read by the second subscriber verified all 42 top-level IDs, bodies and positions across three pages of 20, 20 and 2. The same published answer remained under the same question.

The browser check uses each publication’s IDs and checks methods, paths, query parameters, statuses and the submitted comment. It ignores optional trailing slashes, query parameter order and the relative start order of the count and first page. The second subscriber’s API checks are separate from the browser request counts.

## Where the new question lands

The first comparison clicked as soon as the button was available. Both Ghost clients initially passed a check for the center of the viewport. In later runs the pinned client missed by about 10–25 pixels. Two altered cases stopped there before checking the deliberate change. In the first Worker correction all three saves missed center by about 40 pixels. Moving the scroll after the form closed met that initial expectation on the Worker.

Independent review and [ADR 0014 diagnosis](../../docs/adr/0014-track-and-verify-the-port.md) traced the timing to the [form’s animated padding](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L415) and the [first frame resize](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L284). With the form fully expanded, the center check consistently failed on Ghost. A separate measurement with the button at 260 pixels recorded the following results for all three visits on each unmodified Ghost client.

| Viewport | Open form | Closed form | Center of the saved paragraph |
| --- | --- | --- | --- |
| 1280 × 800 | 198 px | 158 px | 41.89 px above center |
| 390 × 844 | 206 px | 158 px | 50.48 px above center |

Ghost starts centering the row with the header open. The row moves up as the form closes. The final test waits for the header to become opaque and for the 40 or 48 pixel expansion. It places the submit button 340 pixels from the top so the reader must scroll to reach the destination. The test requires a downward scroll, the original form height and two identical paragraph positions within six pixels of one header height above center. It leaves both clients’ layout, scrolling and transitions alone. Direct visits and linked reloads retain the [six-pixel center check](../../packages/parity/comment-links.ts). The plain reload checks that the whole saved paragraph remains visible.

## Source and correction

Ghost’s [main form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/main-form.tsx#L25) submits the paragraph. The [add action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L113) prepends the returned question, increments the count and selects the new scroll target. The [pagination button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pagination.tsx#L16) still uses the last page response. The [highlight rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L198) respects the original link. The [upstream submission test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/comment-submission.test.ts#L5) checks that a new question comes first.

On [f090860](https://github.com/lukonik/ghostflare/commit/f090860fd5ef35ac0bb6414a6076535ff1827ab6) both desktop link cases saved the question, then fetched the count and two pages again. The Worker marked and centered the old target. The last visible question changed from 40 to 39. The plain control fetched the count and first page again, dropped question 20 and left the new question unmarked. These runs stopped on desktop.

The [Worker](../../apps/worker/src/source/comments.js) now renders the published response at the start of the list and updates the total without another read. Questions and replies share the saved-message navigation rule. The Worker starts the scroll while the header is still visible, matching the fully expanded Ghost form. A missing count, pending read, existing copy, unpublished response or unavailable-link notice keeps the previous refresh path.

## Review and limits

The initial visual review found that scrolling to the plain discussion while Ghost was loading stopped at different positions on the two sites. The desktop heading appeared about 260 pixels lower on Ghost. The plain control now waits for the list to fill the frame, then aligns the count 100 pixels from the top before capturing the initial state. This adjustment applies only to setup. The test never adjusts the landing after submission or reload.

The reviewer checked 12 Ghost and Worker pairs initially and all six plain pairs after recapture. The refreshed plain arrivals aligned at both widths. The linked destinations, reply placement, saved marks and reload visibility agreed in the sampled views. The Worker’s text sat about two or three pixels lower in several saves and landings, including `question-saved-390`. On the phone this left tiny fragments of the preceding article line at the top edge. This spacing remains open. Screenshots cannot establish keyboard focus.

All 54 expected captures were present. The two Ghost builds produced byte-identical files for 15 of 18 states, including every save and reload. Differences in `question-arrival-1280` and `answer-arrival` at both widths were confined to the rectangle around the marked paragraph. Both clients marked the correct text.

Independent code review caught the header timing and a risk of losing an unavailable-link notice. The latter prompted the refresh guard. [Ghost’s initial state](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L365) stores a missing notice separately from the linked ID. Compare posting from [an unavailable link](G15d-unavailable-comment.md) separately. Check the notice, mark, scroll position and reload with another thread still visible.

Fast submissions during expansion, exact animation timing, precise plain reload offsets, interrupted reads and clicking Load more after submission remain unverified. The last case can return a question already on screen because the page boundary moved. Ghost [deduplicates the merged list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L54). The Worker checks DOM IDs on append. Keep other orders, [repeated manual clicks](G15d-pending-fragment.md#review-and-limits), keyboard order, deletion fallback, richer edits, moderation and notifications separate. [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) remain open. No new exception.

## Reproduce

Follow the [reference setup, smoke and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#post-a-question-after-following-a-comment-link). Use the [adjacent commands](G15d-staff-replies.md#reproduce) with this group.

```powershell
$group = @("test/paged-question.test.ts", "test/paged-answer.test.ts", "test/edit-answer.test.ts", "test/comment-sorting.test.ts", "test/edit-comment.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts", "test/unavailable-comment.test.ts", "test/linked-sorting.test.ts", "test/unloaded-fragment.test.ts", "test/first-comment.test.ts", "test/saved-comment.test.ts")
```

Run the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce). For the unconfigured Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) followed by the serial suite using the same compile cache, `CI=true` and the default timeout.

## Verification

Both Ghost clients and the Worker passed six visits each. In all three cases on the pinned Ghost client and the Worker the altered count failed at **Saving makes only one discussion request**. The unchanged checks then passed. After aligning the plain arrival, the plain control passed on all three builds again and both altered runs failed at the intended assertion.

All 25 shared adjacent cases passed on each site. The Worker also passed both checks for deletion focus and following a direct link again during a pending read. Ghost skipped these two cases. The Worker group started during the corrections. On the final build all ten cases in `permalink-reply`, `linked-sorting`, `unavailable-comment`, `parent-link`, `middle-reply` and `unloaded-fragment` passed again, including the manual pending read.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The client build warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about large chunks. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. The preview check took 3.218 seconds in warmup and 2.184 seconds in the default suite.

All 236 migration checks passed. Inventory covered 10,202 paths in 69 groups with no omissions or duplicates. Repeated generation preserved the manifest. Independent review recovered the previous manifest by removing only the issue, evidence, review and four new operations from a copy. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 720 operations and 106 files.
