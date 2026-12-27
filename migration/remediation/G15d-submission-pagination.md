# Loading more questions after posting

[Phase 8.5 · #152](https://github.com/lukonik/ghostflare/issues/152) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #138, #145, #146 and #150.

**A new question moves the page boundary. The reader sees each question once.** After the last page, reloading the plain article shows the discussion heading, editor and new question. Reloading a direct link returns to the original question or answer.

## Paired observations

The [comparison](../../packages/parity/test/submission-pagination.test.ts) uses Ghost 6.85.0 with SQLite, [both local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) and the built Worker with local D1. Each build ran six visits in Chrome. The [fixture](../../packages/parity/paged-discussion.ts) creates a separate tall public Source article under **All members** for each visit. A free subscriber asks 41 questions at distinct times. A second subscriber answers question 22. Both use a local mailbox.

At 1280 × 800 and 390 × 844 the questioner opens the plain article, a direct link to question 22 or a direct link to the answer. They wait for any initial highlight to fade and [post a new question](../../packages/parity/submit-question.ts) from the fully expanded editor. The visits agree on the results below. Question numbers refer to the original Best order. The newly saved question stays first.

| Visit and action | Response | What the reader sees | Load more |
| --- | --- | --- | --- |
| Plain, save | POST 201 | New question, then 1–20. Only the new text gets a temporary mark. | 21 |
| Plain, first click | Page 2 returns 20–39 | Question 20 stays in place. Questions 21–39 follow, with the answer under 22. | 2 |
| Plain, second click | Page 3 returns 40 and 41 | Both questions follow 39. | Hidden |
| Either link, save | POST 201 | New question, then 1–40 with the original answer. No mark. | 1 |
| Either link, first click | Page 3 returns 40 and 41 | Question 40 stays in place. Only 41 is added. | Hidden |
| Plain, reload | Count and first page | New question, then 1–19. No mark. | 22 |
| Either link, reload | Count, first page, linked message and second page | New question, then 1–39 and the answer. Only the original destination is centered and marked. | 2 |

The count rose from 42 to 43 including the answer. One click sent one GET in Best order with limit 20. All page reads returned 200. The server reported 42 top-level questions on three pages. Each click preserved the address, scroll position and vertical position of the previous last paragraph. The first added question was in view without a highlight. The second subscriber’s fresh reads confirmed all IDs, text and the answer relationship across pages of 20, 20 and 2.

The test compares each publication’s own IDs in the response and in the visible timestamp links. It checks the complete sequence of bodies separately. It permits query parameter order, a trailing slash and either start order for the count and first read. A deliberate duplicate in the observed links failed all three cases on both the pinned client and the Worker. Removing the duplicate restored the passing results.

## Plain reload

Independent review found a gap in the first check. The submitted paragraph stayed visible on [065c46e](https://github.com/lukonik/ghostflare/commit/065c46ebe56efd24f1da73d8921d8c05a2fb025b), but the heading disappeared at both widths. The editor also disappeared on the phone. The comparison now waits for two equal positions and checks the heading, count, form and saved paragraph against the viewport.

The following trace measured the top of the discussion in pixels relative to the viewport after reloading from the last page. The desktop article had only the footer below it. The phone article also had related reading. The comparison does not isolate width from the content below the discussion.

| Viewport | Ghost reserved frame | Ghost loading indicator | Ghost settled | Worker before correction |
| --- | ---: | ---: | ---: | ---: |
| 1280 × 800 | 11.48 | 259.48 | 11.48 | −35.52 |
| 390 × 844 | −232.61 | 15.39 | 15.39 | −232.61 |

Ghost [reserves 400 pixels](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/frame.tsx#L52) before sizing the frame to its content. The loading indicator and bottom inset take 152 pixels. Chrome limits the restored position to the available document height. The Worker reserves 400 pixels until the rows arrive. In the original Worker captures the saved paragraph was 47 pixels higher on desktop and 248 pixels higher on the phone.

The first correction sampled the scroll at the window load event. The desktop heading still started at −35.52 pixels. After [ADR 0014 escalation](../../docs/adr/0014-track-and-verify-the-port.md), a trace showed that Chrome still reported zero at load and restored the scroll before the next animation frame. The [Worker](../../apps/worker/src/source/comments.js) now records the position on that frame. On the first paged read it checks for an automatic plain reload at the bottom of the reserved layout, with the top of the discussion clipped. It uses the space above the remaining content to account for the frame and loading indicator. It leaves later appends and linked navigation alone.

Both widths passed the strengthened check. A Worker-only control delayed the first page on another reload. After two frames the reader scrolled from the restored position to the bottom. Releasing the request preserved that new position.

## Sources and review

Ghost’s [add action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L113) prepends the question. [Load more](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L27) keeps the first copy of each ID and updates [the remaining count](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pagination.tsx#L16) from the new response. The [upstream pagination test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/pagination.test.ts#L5) covers 21 questions. The Worker already skipped rendered IDs during append. Its internal list can retain repeated entries. The verified behavior concerns the visible discussion, the displayed count and fresh reader data. Both clients increment the existing count after the POST and leave it unchanged on append.

The visual reviewer compared the questioner’s views at both widths before and after pagination and on reload. All 66 captures were present. The two Ghost builds produced 20 identical pairs out of 22. The two question reloads differed by file hash without a meaningful visible change. Before and after the last click, the linked question and answer produced identical captures within each build.

The reviewer confirmed that the revised plain reloads show the heading, 43 comments, empty editor, inactive button, Best and the new question without a mark. The phone views aligned. The Worker’s desktop content sat about one or two pixels lower. The linked views still differ by about two or three pixels. The [earlier desktop footer spacing](G15d-unavailable-comment.md#position-and-review) leaves the Worker footer about 48 pixels lower in some views. Screenshots alone cannot establish keyboard focus.

## Limits

A reader who scrolls away and returns to the original bottom during a slow read ends at the same offset. The position check cannot distinguish that reversal. A first response before window load, other browsers, exact plain reload offsets, other article lengths, repeated manual clicks and sorting during pending navigation need separate evidence. Keep [editing before another submission](G15d-unavailable-submission.md#review-and-limits), rapid saves, richer edits, keyboard order, moderation, notifications and the [#131 decision](G15d-first-comment.md#whitespace-refusal) open. No new exception. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

## Reproduce

Use the [pinned checkout, reference smoke test and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#load-more-questions-after-posting). Use the [adjacent commands](G15d-staff-replies.md#reproduce) with the group below.

```powershell
$group = @("test/paged-question.test.ts", "test/paged-answer.test.ts", "test/edit-answer.test.ts", "test/comment-sorting.test.ts", "test/edit-comment.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts", "test/unavailable-comment.test.ts", "test/linked-sorting.test.ts", "test/unloaded-fragment.test.ts", "test/first-comment.test.ts", "test/saved-comment.test.ts", "test/linked-submission.test.ts", "test/unavailable-submission.test.ts")
```

Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce). For the unconfigured Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) and the serial suite with the same compile cache, CI mode and default timeout.

## Verification

Both sites passed all 32 shared adjacent cases, including a fragment change during a pending manual page read. Ghost skipped two Worker-only cases. The Worker also passed deletion focus and a second direct link during a pending read. The first Worker group spanned the correction. All 18 cases in the first nine files to run passed again on the final build. Those files covered unloaded fragments, linked sorting, unavailable and linked submissions, permalink replies, parent and unavailable links, paged questions and hidden or deleted answers with responses.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The discussion client reported warnings about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about chunk sizes. All 25 content comparisons, 188 database tests and 130 Worker tests passed. The isolated preview ran twice in warmup at 2.917 and 3.177 seconds and took 3.339 seconds in the default suite.

All 238 migration checks passed. Repeating generation preserved the manifest. Inventory covered 10,202 paths in 69 groups. The historical audit retained 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 729 operations and 108 comparison files. Independent inventory review recovered the previous manifest by removing only the #152 issue, evidence, review and five operations from a copy. The discussion group remains in progress.
