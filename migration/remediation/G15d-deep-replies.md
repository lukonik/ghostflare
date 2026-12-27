# Following a long chain of replies

[Phase 8.5 · #158](https://github.com/lukonik/ghostflare/issues/158) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #137, #138, #145 and #157.

**Read more replies opens the rest of the exchange with the last visible answer at the top.** On desktop, a subscriber sees four reply levels before the link. On a phone, the link follows the third reply. Both local Ghost clients and the corrected Worker agreed.

## Browser comparison

The [shared comparison](../../packages/parity/test/deep-replies.test.ts) follows the [pinned navigation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/threads.test.ts#L4) with saved messages. On a public Source article under **All members**, two free subscribers alternate a question and six answers. Each answer refers to the original question. From the second answer on, it also refers to the preceding answer. The subscriber who wrote the first answer opens the plain article.

The [packaged and source builds of Comments UI 1.6.0](G15d-saved-comment.md#two-client-builds) ran first on Ghost 6.85.0 with SQLite. The Worker used local D1. Chrome ran at 1280 × 800 and 390 × 844. The table uses reply numbers in place of each publication’s own IDs. The test checks the actual addresses and timestamp links.

| Action | Desktop | Phone |
| --- | --- | --- |
| Open the article | Question and replies 1–4. Each level indents 36px. | Question and replies 1–3. Each level indents 32px. |
| Choose Read more replies | Link to reply 5. Show replies 4–6. | Link to reply 4. Show replies 3–6. |
| Use browser Back | Plain article URL. Question and replies 1–4. | Plain article URL. Question and replies 1–3. |
| Open again and choose ← Back | Center reply 4 in the original list at its own link. | Center reply 3 in the original list at its own link. |
| Open again and choose See full discussion | Restore the discussion heading, composer and Best order control at `#ghost-comments`. | Same heading, composer, sorting control and fragment. |

The count stays at seven. All three focused visits start at the discussion heading, show both return links and omit the main form and sorting control. No step marks a comment. The questioner’s fresh API read confirms the seven IDs, messages, authors, published statuses, original question and immediate reply relationships.

[Ghost’s content view](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/content.tsx#L51) selects the [depth limit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/helpers.ts#L36). The [reply tree](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx#L18) links the first hidden answer. The [thread graph](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/thread-graph.ts#L79) finds its ancestor and the [focused view](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/focused-thread.tsx#L13) starts a new tree from there. The [navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L203) distinguishes continuation, return to parent and ordinary timestamp links.

The [original Worker](https://github.com/lukonik/ghostflare/blob/ca15c97/apps/worker/src/source/comments.js#L927) displayed all six answers on the first desktop visit. [The revised renderer](../../apps/worker/src/source/comments.js) limits each view, derives the focused parent from the saved relationships and preserves the original question ID. [The styles](../../apps/worker/src/source/comments.css) keep successive levels indented and extend the connector to the link. No API, database or permission change.

## Browser Back and visual review

The first correction passed the content and URL checks. Independent visual review caught a different landing on desktop. The test centers the continuation link before the first click. A separate trace measured the discussion’s top relative to the viewport in CSS pixels. Negative values place the heading above the viewport.

| Viewport | Before opening | Ghost after Back | First Worker correction after Back |
| --- | ---: | ---: | ---: |
| 1280 × 800 | −485.33 | −65.33 | −485.33 |
| 390 × 844 | −313.42 | −313.42 | −313.42 |

On desktop the earlier scroll position was 899px. Chrome limited restoration to 479px while Ghost still showed the shorter thread. The Worker expanded its list before the browser settled and restored 899px. It also had 48px of extra article padding. On the phone the second article had related reading below it, leaving enough space for the previous position on both sites. The fixture does not isolate viewport width from article order.

Both Ghost clients passed the new landing check. The first Worker correction missed by 420.33px. The final Worker reads the browser position before expanding the thread and omits the extra padding while the focused view is active. Both widths passed within three pixels of the reference. No production code uses the measured offsets.

The visual reviewer checked all 42 subscriber captures again. The two Ghost builds produced identical images. The final desktop Back views agreed within about one pixel. The focused views aligned, including the footer. The [earlier spacing difference](G15d-unavailable-comment.md#position-and-review) remains in the ordinary desktop and parent views, where the Worker social links and footer sit about 48px lower. The phone captures showed no material difference.

## Guest Reply

Independent code review found that hiding the main composer also hid the Worker’s guest invitation. A guest following the continuation and choosing Reply on the last visible answer saw no sign-up control. Both Ghost builds showed **Sign up now** and **Sign in** in a [popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/reply-button.tsx#L15). The first Worker navigation fix failed this additional check.

The Worker now reveals its [existing inline invitation](G15d-discussion-prompts.md) and focuses sign-up. The shared check requires both choices, the unchanged focused URL and no reply editor. The [popup appearance, dismissal, voting prompts and sign-in return link](../gaps.md#g15) remain open. The guest check uses browser assertions only. No exception was approved.

## Reproduce

Follow [reference verification, smoke and shutdown](../../docs/reference.md), the [workspace checks](../../docs/workspace.md) and the [focused comparison](../../packages/parity/README.md#follow-deep-replies). To see the original difference, install and build a separate export of ca15c97 with only the new comparison added. Run the Worker command there. The deliberate change substitutes the last visible answer for the first hidden one in the observed link. The pinned Ghost client and Worker each caught it at both widths and passed the restored test.

For the [adjacent commands](G15d-staff-replies.md#reproduce) use the [23 files from #153](G15d-edit-submission.md#reproduce) plus `test/unavailable-submission.test.ts`, `test/repeated-pagination.test.ts`, `test/pending-sort.test.ts` and `test/reply-reads.test.ts`. Use the pinned client for Ghost. Keep the same Worker build through the comparisons. Follow the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and the [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The reference pin, startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Warnings concerned pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks. All 188 database and 130 Worker tests passed. The unconfigured preview took 2.798 seconds in warmup and 2.452 seconds in the final serial suite.

All 27 adjacent files passed on both sites. Their 50 shared cases include first and nested replies, edits, unavailable destinations, sorting, pagination and submissions. The [late Best page](G15d-pending-sort.md#late-page-decision) still has different expected outcomes. The Worker also passed the two checks skipped on Ghost for deletion focus and repeated navigation during a pending read. Including the new comparison, 51 shared cases passed per site and two additional cases passed on the Worker.

All 25 content comparisons and 244 migration checks passed. Independent inventory review found 10,202 paths across 69 groups. Repeated generation preserved the manifest. Removing only #158’s assignment, seven operations, evidence and review in memory recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 760 operations and 112 comparison files. The six earlier classification decisions remain open.

Independent code review found no blocker after the corrections. The [guest prompt](#guest-reply) and [footer differences](#browser-back-and-visual-review) remain separate from the subscriber navigation result.

## Direct links

The [pinned permalink test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L424) opens the article at reply 5 and expects that reply to be marked inside a focused thread. The continuation link in this comparison deliberately shows no mark. Compare direct entry, reload and return to the parent separately at both widths. Branching, unavailable parents, writing in a focused thread, off-page threads, resizing mid-visit and other browsers remain unchecked.

The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open.
