# Following a comment link while Load more is pending

[Phase 8.5 · #149](https://github.com/lukonik/ghostflare/issues/149) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #138 and #145–148.

**A link to a question or answer on page two waits for the page the reader already requested.** The address changes immediately. When the page arrives, only the linked message is centered and highlighted. The browser makes no separate request for that message until reload.

## Paired observations

The [shared test](../../packages/parity/test/unloaded-fragment.test.ts) runs on isolated public Source articles with **All members** selected. It uses a loopback mailbox, Ghost 6.85.0 with SQLite and [two local Comments UI builds](G15d-saved-comment.md#two-client-builds), and the built Worker with local D1. The [fixture](../../packages/parity/paged-discussion.ts) gives one subscriber 41 equally ranked questions dated one second apart and another subscriber one published answer to question 22. The guest and questioner each read all three pages through the API.

At 1280 × 800 and 390 × 844, each viewer tries the question and the answer separately. Playwright waits for the page-two request, holds its real response, then changes only the fragment and waits for the browser to handle it. The test releases the response after checking the first page. It captures the viewport before release, after the landing and after reload. The following outcomes agreed on both Ghost clients and the corrected Worker in all eight pending visits per build.

| Action | Requests and reader experience |
| --- | --- |
| Open the tall article and scroll to the discussion | The article returns 200. The count and first page load. Best shows questions 1–20 and 42 comments. The test positions **Load more (21)** 300 pixels below the top of the viewport. |
| Click Load more and follow either link before page two arrives | Only the page-two request is pending. The address changes. The enabled button, remaining count, list and scroll offset stay the same. No loading line, missing-comment notice or highlight appears. |
| Release the response | The single page-two GET returns 200. Questions 1–40 remain in Best order with the one answer under question 22. The count stays at 42 and **Load more (1)** is available. Only the linked text is centered and marked. The address stays unchanged. |
| Reload | The article returns 200. The browser reads the count, first page, target and second page. The same 40 questions, reply, count, remaining question and highlighted destination return. |

In [the settled control](G15d-unloaded-fragment.md) the link changes before the click. Both sequences wait for the same page and reach the same message. The Newest control retains the address without replaying a previous jump. The comparison checks methods, paths, query parameters and statuses using each publication’s own IDs. It ignores trailing slashes, parameter order and the relative start order of the first page and count. It checks unchanged scroll offsets exactly. The [landing check](../../packages/parity/comment-links.ts) requires two identical measurements within six CSS pixels of center.

## Source and correction

Ghost’s [pagination control](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pagination.tsx#L21) stays enabled while [loadMoreComments](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L27) waits for the next page. The [fragment handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L204) stores the destination. The [navigation effect](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L266) checks for it when the rows arrive. The upstream [permalink](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L543) and [pagination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/pagination.test.ts#L19) tests cover the individual actions.

On [ef39ea2](https://github.com/lukonik/ghostflare/commit/ef39ea2c2ab341ed7aaa674adabeae1abd803c1a), the Worker fetched the question separately during the desktop guest visit. A second run also measured a 22-pixel scroll shift, a disabled button and an extra loading line. The [Worker](../../apps/worker/src/source/comments.js) now records whether the reader requested the pending page with Load more. In that case the button stays enabled, the list stays in place and the new fragment waits for the matching row. Repeating a direct link while navigation itself requests the page still [shares the pending read](G15d-paged-answer.md#review-and-limits).

## Review and limits

Independent visual review found an underline on **Load more (21)** in the Worker’s pending view. The added hover check measured `underline` on the Worker and `none` on Ghost. The general comment button rule had higher specificity than the existing pagination override. The [revised selector](../../apps/worker/src/source/comments.css) applies the override only to that button.

The visual reviewer sampled 22 images initially and seven matched Ghost and Worker pairs after recapture. All 72 pending-sequence captures were present. The two Ghost clients produced identical files for all 24 states. The underline was gone in the three pending pairs sampled after the fix, including `guest-answer-pending-390` and `guest-question-pending-1280`. The linked message alone was marked in the sampled landings.

The Worker still landed about two to three pixels lower in sampled views such as `questioner-answer-pending-reload-390`. The desktop guest subscription section sat about 49 pixels lower in `guest-question-pending-1280` even though Load more aligned. These spacing differences remain open. Across all three sequences, 55 of 56 pairs from the two Ghost builds were byte-identical. The remaining settled control, `guest-answer-fragment-loaded-1280`, differed by 162 pixels around the question’s voting control. Both highlighted the answer. Static captures do not establish keyboard focus, requests or address changes.

Independent code review found no blocker for the single click. A second click before the page arrives needs separate comparison. The Worker ignores another manual request while one is pending. Ghost’s button can dispatch the action again. The number of browser requests in that sequence remains unverified.

[Submitting a new top-level question after following a link](G15d-linked-sorting.md#review-and-limits), sorting during pending navigation, failures, other pagination, other off-page targets, longer threads, keyboard order, deletion fallback, exact animation timing, richer editing, moderation and notifications remain separate. Leave [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) open. No new exception.

## Reproduce

Use the [reference setup, smoke test and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#follow-a-link-to-an-unloaded-thread-on-the-same-page). Run the full file for the two controls or append `-t pending` for this sequence alone. For adjacent coverage use the [same group as #148](G15d-unloaded-fragment.md#reproduce), including `test/linked-sorting.test.ts`.

Follow the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce). For the unconfigured Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) and run the serial suite with the same compile cache, `CI=true` and the default timeout.

## Verification

Each build passed 24 journeys across the pending, settled and sorted sequences. The pinned Ghost client and Worker each caught three altered observations. The pending case added a target lookup to the observed requests. The other cases inverted the presence of the mark. Restored comparisons passed. Both Ghost clients passed the additional hover assertion. It first failed on the Worker during the pending sequence, then passed after the CSS correction.

Both targets passed all 20 shared adjacent cases. Ghost skipped the two Worker checks for deletion focus and following a direct link again during a pending page read. Both passed on the Worker. The adjacent group used the navigation fix before the hover correction. After the correction the Worker passed all six cases again in `test/paged-answer.test.ts`, `test/paged-question.test.ts`, `test/comment-sorting.test.ts` and `test/linked-sorting.test.ts`.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The client build warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about large chunks. All 25 content observations, 188 database tests and 130 Worker tests passed. The unconfigured preview took 3.185 seconds in warmup and 1.813 seconds in the default suite.

All 235 migration checks passed. Inventory covered 10,202 paths in 69 groups with no omissions or duplicates. Regeneration preserved the manifest. Independent inventory review removed the four #149 operations and their issue, evidence and review entries from a copy and recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 716 operations and 105 files. This batch extends the comparison registered for #148.
