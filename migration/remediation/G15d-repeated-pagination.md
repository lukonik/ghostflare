# Repeating Load more while a discussion page is pending

[Phase 8.5 · #154](https://github.com/lukonik/ghostflare/issues/154) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #145, #146, #148, #149 and #152.

**Two clicks before page two arrives request that page twice.** With the same questions and replies in both responses, the reader sees each thread once. The first response shows the next 20 questions. The second leaves the reading position and **Load more (1)** unchanged. One more click reaches question 41.

## Paired observations

The [browser comparison](../../packages/parity/test/repeated-pagination.test.ts) uses a plain public Source article under **All members**. The [fixture](../../packages/parity/paged-discussion.ts) gives one subscriber 41 questions with equal votes and distinct timestamps. A second subscriber answers question 22. Both sign in through a loopback mailbox. The test runs against Ghost 6.85.0 with SQLite and [two local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds), then the built Worker with local D1.

The guest and the questioner each open the article at 1280 × 800 and 390 × 844. Each tries a single click, two clicks with the responses released in click order, and two clicks with the second response released first. Playwright forwards the actual requests to the local publication and holds each response separately. It checks the list after each release before allowing another response through.

| Action | Browser and discussion |
| --- | --- |
| Open the article and scroll to the discussion | The article returns 200. The count and page one load. Best shows questions 1–20, **42 comments** and **Load more (21)**. Only the questioner sees the composer. |
| Click once or twice before page two arrives | Each click starts one page-two GET. The enabled button stays 300 pixels below the top of the viewport, within one pixel. The first 20 questions and remaining count stay in place. |
| Release the first available response | Questions 1–40 appear in order. Only question 22 contains the answer. **Load more (1)** remains enabled. Question 20 stays in place and question 21 is fully in view. |
| Release the other response on a two-click visit | The same 40 questions and single answer remain in order with one timestamp link per message. No additional read starts. |
| Position the button again and click once | One page-three GET adds question 41 below question 40. The last question is fully visible, the button disappears and the discussion still has 42 comments. |

The article address, sort order and count stay fixed. No highlight or loading message appears during manual pagination. The comparison checks the scroll offset and the previous last question’s position exactly after each append. It checks each page request’s path, method, limit of 20, page number and Best order. It allows a trailing slash, parameter order and either arrival order for the initial count and page requests. Each page returns 200. Both page-two responses are checked against the expected question and reply IDs, HTML, parent relationships and pagination. Fresh reads of all three pages confirm the saved discussion for each viewer after every visit.

## Source and correction

Ghost’s [pagination button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pagination.tsx#L7) dispatches an action on each click. [dispatchAction](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L120) passes the current state to [loadMoreComments](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L27). Until one response arrives, both actions [request page two](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L162). Each combines its result with the original questions and removes repeated IDs. The [upstream browser test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/pagination.test.ts#L16) covers a single click with 21 questions.

On [5e91407](https://github.com/lukonik/ghostflare/commit/5e91407508dad886271e57082bc121dd6de60ff2), the [Worker](../../apps/worker/src/source/comments.js) left the button enabled while ignoring the second click. The single-click control passed. Both two-click sequences stopped on the first desktop guest visit with only one request pending. The correction keeps one pending append and repeats the same GET for each manual click. The first successful JSON response supplies the rows and pagination. A later result cannot advance the cursor again. The [pending direct link](G15d-paged-answer.md#review-and-limits) still shares one read and the [fragment change during manual pagination](G15d-pending-fragment.md) still waits for that page.

## Review and limits

Independent code review pointed out that matching root IDs alone could miss an outdated or missing answer in a later response. The test now checks the stable fields of every question and reply returned by the page-two and page-three requests. It also checks the rendered thread, unique timestamp links and fresh API results separately. Independent re-review confirmed the stronger checks and found no blocking issue.

Independent visual review verified the names and dimensions of all 144 captures under `packages/parity/test-results/repeated-pagination/`. On the Worker, all 16 views matched byte for byte across the three sequences. The two Ghost builds produced 35 identical pairs out of 48. Eleven differences were in the view before page three and two while waiting for page two. Some sampled buttons differed in background shade.

The reviewer inspected eight matched Ghost and Worker pairs across both widths, both viewers and all four stages. The visible order, reply placement, remaining counts and final question agreed. The Worker’s guest subscription section sat about 49 pixels lower in `guest-repeated-pending-1280`. Footer icons sat about 48 pixels lower in `questioner-single-more-1280` and `questioner-repeated-last-1280`. Some comment rows were one to two pixels lower. These [earlier spacing differences](G15d-pending-fragment.md#review-and-limits) remain open. Stills do not establish focus or request timing.

Ghost applies each response to its original snapshot. The Worker accepts the first successful page. The comparison covers unchanged public data and successful reads with no intervening action. It leaves changes between reads, mixed success and failure, more than two clicks, requesting page three before both reads finish, keyboard order, moderation and notifications open. [#131](G15d-first-comment.md#whitespace-refusal) still needs a maintainer decision. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open. No exception was approved.

### Sorting during Load more

The [Ghost sort action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72) can request page one in a different order while an earlier page is pending. The sort response sets the order, rows and pagination. The earlier append sets rows and pagination alone. The Worker changes the menu label and queues the refresh behind the current read. The [earlier sorting comparison](G15d-linked-sorting.md) starts after the link settles. Whether the selected label, rows and next page agree when the reader chooses Oldest during a Best read still needs a browser comparison.

## Reproduce

Use the [reference startup, smoke test and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#repeat-load-more-while-waiting-for-a-discussion-page). To reproduce the original difference, export 5e91407 into a separate directory, add only the new test at the same path, install the frozen workspace and build there. Run the unchanged comparison with `PARITY_WORKER=1`.

For adjacent coverage follow the [discussion group commands](G15d-staff-replies.md#reproduce) with the [23 files from #153](G15d-edit-submission.md#reproduce) and `test/unavailable-submission.test.ts`. Use the pinned client on Ghost and the built Worker. Follow the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup). Use the same compile cache for the serial Worker suite at the default timeout.

## Verification

The initial negative run also reported errors when Playwright removed a route with responses still held. Waiting for delivery after removing the route still let cleanup mask the intended failure. The final test releases and awaits the deliveries before removing the route. An offline frozen install and build of the separate 5e91407 export reproduced the two missed reads with no cleanup errors. The single-click control passed there.

Both local Ghost clients passed all three sequences before the Worker change. With the stronger response checks, all three builds passed 12 visits each. Adding another page number to the observed requests caused three intended failures on the pinned client and three on the Worker. Restored comparisons passed.

The 24 adjacent files passed all 40 shared cases on both sites, including editing, sorting, unavailable links, submissions and changing a fragment during a pending manual read. Ghost skipped two Worker-only cases. Both passed on the Worker, covering deletion focus and following a direct link again during a pending page read. Including the three focused cases gives 43 shared passes per site and two additional Worker passes.

The reference pin, startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The client warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about chunk sizes. All 25 content comparisons, 188 database tests and 130 Worker tests passed. The unconfigured Worker smoke test took 4.097 seconds in warmup and 3.329 seconds in the serial suite at the default timeout.

All 240 migration checks passed. Inventory covered 10,202 paths in 69 groups with no missing or duplicate paths. The inventory digest was repeatable and the manifest regenerated cleanly. Independent review removed just the #154 issue, evidence, review and four operations in memory and recovered the 5e91407 manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 738 operations and 109 files.
