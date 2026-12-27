# Sorting while Load more is pending

[Phase 8.5 · #155](https://github.com/lukonik/ghostflare/issues/155) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #145, #146, #147 and #154.

**Oldest starts as soon as the reader chooses it.** When the sort finishes before the earlier page, Ghost 6.85.0 can leave one question out of reach. The Worker keeps the sorted pages available. [Criterion 2 remains open](#late-page-decision).

## What the reader sees

The [browser comparison](../../packages/parity/test/pending-sort.test.ts) opens a plain public Source article with commenting set to **All members**. The [fixture](../../packages/parity/paged-discussion.ts) gives one subscriber 41 questions with equal votes and distinct dates. A second subscriber answers question 22. Numbers here refer to the original Best order, from 1 (newest) to 41 (oldest).

Each [local Comments UI 1.6.0 build](G15d-saved-comment.md#two-client-builds) ran on Ghost 6.85.0 with SQLite. The built Worker ran on local D1. The guest and the questioner each tried three sequences at 1280 × 800 and 390 × 844 in Chrome. Playwright fetched the real local responses and controlled when the browser received each one.

| Action | Both Ghost builds and the Worker |
| --- | --- |
| Open the article | The count and first page arrive. Best shows questions 1–20, **42 comments** and **Load more (21)**. Only the questioner has a composer. |
| Click Load more | One Best page-two request starts. The 20 questions stay in place. The list remains at full opacity and the button stays enabled. |
| Wait for that page, then choose Oldest | Questions 1–40 appear, with the answer under 22 and **Load more (1)**. Choosing Oldest immediately changes the label, closes the menu, dims the list and requests Oldest page one. |
| Choose Oldest before Best page two arrives | Oldest starts a separate page-one request. The label changes and the original 20 questions dim. **Load more (21)** stays enabled. |
| Release Best first while Oldest is pending | Questions 1–40 appear with the answer under 22 and **Load more (1)**. The label remains Oldest and the list stays dim. |
| Release Oldest in any sequence | Questions 41–22 appear at full opacity with the answer under 22 and **Load more (21)**. |

When Best arrived before Oldest, including the settled control, the next click requested Oldest page two and appended questions 21–2. One more click fetched page three, added question 1 and removed the button. All 41 questions and the answer appeared exactly once.

Throughout the visits, the address and count stayed fixed and no mark or loading message appeared. The comparison places **Load more** 400 pixels from the top before each click and the sorting control 260 pixels from the top before choosing Oldest. It checks the scroll offset after each response. It checks the displayed text, timestamp links and nesting against the seeded IDs. For the held reads and subsequent pages it checks GET, path, order, page, limit of 20, status 200, pagination, IDs, HTML and parent relationships. It allows a trailing slash, query parameter order and either order for the initial count and page requests. No write or extra count request occurred. Fresh reads of all three Best pages confirmed that every question and the answer remained published.

## Late page decision

**Baseline failure.** If Oldest arrived first, the later Best response restored questions 1–40 and **Load more (1)** beneath the Oldest label. The next click requested Oldest page three. That page contained question 1, already visible. Both Ghost builds dropped the duplicate and removed the button. Question 41 had disappeared. The answer was still under question 22 and the heading still read **42 comments**.

**Worker.** After Oldest arrives the Worker ignores the earlier page. It keeps questions 41–22, the answer and **Load more (21)**. The next click fetches Oldest page two. Page three remains available and adds question 1.

**Maintainer decision required.** Retaining the sorted pages keeps the label, rows and next request consistent. Reproducing the pinned behavior would hide a published question from the current list until the reader sorts again or reloads. No exception is approved. Recheck both response orders and pagination after a decision. The passing `sort-first` test asserts each observed outcome separately. It does not establish agreement.

## Source and correction

The pinned [sorting menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/sorting-form.tsx#L26) changes its label on selection. [setOrder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72) requests page one and returns the order, rows, pagination and loading state. [loadMoreComments](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L27) combines its response with the rows present when it started, removes repeated IDs and returns only rows and pagination. [dispatchAction](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L120) merges each result into the current state. The [button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pagination.tsx#L7) uses the last pagination returned. Upstream tests exercise [Oldest](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L755) and [pagination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/pagination.test.ts#L16) separately.

On [776cc38](https://github.com/lukonik/ghostflare/commit/776cc380afe677bc3b9638835e3373ccbaacc106) the Worker disabled the button during the settled sort. With a page pending, the label changed but only one request started. The [Worker discussion](../../apps/worker/src/source/comments.js) now tracks a sort separately from a manual read. An earlier page can append without clearing the sort’s loading state. Once the sort succeeds, a late page cannot overwrite its rows or advance its cursor. A finished read clears only its own pending state. The server, access rules and storage are unchanged.

## Review and limits

Independent code review checked the request ordering, list replacement and checks for both outcomes. The reviewer flagged wording that suggested the menu stayed open. The manifest and audit now specify that the menu closes without moving the page. No blocking code finding remained. The decision above still prevents closure.

Independent visual review verified the names, readability and dimensions of all 196 captures in `packages/parity/test-results/pending-sort/`. The reviewer compared six Ghost and Worker pairs and four packaged and pinned pairs across both widths, viewers and response orders, including the settled control. The sampled Ghost builds agreed. Four additional Worker views show the final page in the sort-first sequence.

- In `guest-sort-first-both-390` Ghost shows questions 1–5 under Oldest and the Worker shows 41–37. In `questioner-sort-first-next-1280` the Ghost list ends at question 40. The Worker shows the continuation in Oldest order.
- In `questioner-settled-more-1280` the question, nested reply and button line up. The Worker’s social icons and footer start about 48 pixels lower. In `guest-page-first-intermediate-1280` the dimmed rows differ vertically by about one pixel by the second question. These [earlier spacing differences](G15d-repeated-pagination.md#review-and-limits) remain open. The stills do not establish keyboard focus or request timing.

The comparison uses successful reads and unchanged data. It leaves overlapping sorts, changing fragments, changes between reads, failed requests, additional clicks while the sort is pending, exact animation timing, keyboard order and moderation open. See also [repeated clicks](G15d-repeated-pagination.md), [whitespace refusal](G15d-first-comment.md#whitespace-refusal) and the [release gate](../sessions/phase-9.md).

## Reproduce

Follow the [reference check, startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#sort-while-load-more-is-pending). To reproduce the original failures, export 776cc38 into a separate directory, copy only the new test to the same path, install the frozen workspace and build there. Run the test with `PARITY_WORKER=1`.

For adjacent coverage follow the [discussion group commands](G15d-staff-replies.md#reproduce) with [the 23 files from #153](G15d-edit-submission.md#reproduce), `test/unavailable-submission.test.ts` and `test/repeated-pagination.test.ts`. Use the pinned client on Ghost and the built Worker. Follow the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup). Keep the same compile cache for the serial Worker suite.

## Verification

At the initial 260-pixel position for both controls, the signed-in desktop page stopped scrolling with the button at 299.48 pixels. Both Ghost builds passed all 12 visits with the button at 400 pixels. The separate 776cc38 export reproduced the disabled button and both missed requests. The first revised Worker run passed the settled control and reported `Route is already handled` on both overlaps. Keeping interception active through both deliveries fixed the test. With the revised interception both Ghost clients and the Worker passed all 12 visits each. Adding an extra page-one request to the recorded sequence caused all three intended failures on the pinned client and all three on the Worker. The restored comparisons passed.

All 25 adjacent files passed on each site. The 43 shared cases include prior edits, direct links, sorting, submissions, manual pagination and repeated clicks. The Worker also passed the two cases skipped on Ghost, deletion focus and following a direct link again during a pending page read. With the three focused cases, the totals are 46 shared passes per site and two additional Worker passes.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The client warned about pnpm configuration, a dependency’s Node.js range and Vite imports. The Worker warned about large chunks. All 25 content observations, 188 database tests and 130 Worker tests passed. The unconfigured preview took 2.669 seconds in warmup and 3.005 seconds in the serial suite at the default timeout.

All 241 migration checks passed. The inventory accounted for 10,202 paths in 69 groups with no omissions or duplicates. Repeated generation preserved the inventory digest and manifest. Independent review removed only the #155 assignment, five operations, evidence and review in memory and recovered the previous manifest. The original audit still covers 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 743 operations and 110 files. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.
