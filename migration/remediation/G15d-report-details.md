# Opening a reader’s report in Admin Comments

[Phase 8.5 · #179](https://github.com/lukonik/ghostflare/issues/179) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #143, #176 and #178.

**The owner can see who reported an answer without changing the discussion.** The gray flag beside the question shows zero. The red flag beside the answer opens a dialog with the answer’s author at the top and the reporter below.

## Paired results

[Batch 133](https://github.com/lukonik/ghostflare/blob/7e546018848a69a55579da2e6b61e3923ba396dc/migration/sessions/phase-8.5.md#resume) assigned the [report comparison](G15d-reported-answer.md#opening-the-report). The [shared test](../../packages/parity/test/report-details.test.ts) ran in Chrome at 1280 × 800 and 390 × 844 on Ghost 6.85.0 with SQLite, first with the packaged Comments UI 1.6.0 and then with the build from the pin. The Worker used local D1. Both publications captured mail locally.

With **All members** selected, two free subscribers visited a fresh public Source article at each width. Ferry Passenger asked “Which pier?” and Harbor Reader answered “Check the route first and the route again.” Ferry Passenger replied “Thank you.” and reported the answer once. The bodyless JSON POST returned 204. The [same fixture](../../packages/parity/discussion-fixture.ts) supplies the [suspension comparison](G15d-reported-answer.md). Both subscribers retained commenting permission in this test.

| Owner action | Ghost and the corrected Worker |
| --- | --- |
| Hover over the question’s zero and click | The hint read **Reports**. No dialog opened and no reports request followed. The zero was absent from the tab order. |
| Hover over the answer’s one and click | The hint read **View reports**. One GET opened **1 report** with focus on **OK**. |
| Inspect the dialog | The top card showed HR, Harbor Reader, **Just now**, the article title and the linked answer. The second row showed FP, a red flag, Ferry Passenger and **Just now**. No email address, question or follow-up appeared. |
| Click OK | The dialog closed and focus returned to the document body. |
| From Comment actions, press Shift+Tab and Enter | The flag took focus and showed **View reports**. The same dialog reopened with OK focused. |
| Press Tab three times | Focus reached the first “the route” link, then the second and returned to OK. The destinations were `/maps/` and `/updates/`, both with `target="_blank"` and `rel="ugc noopener noreferrer nofollow"`. |
| Press Escape, reopen and click the backdrop | Both dismissals returned focus to the document body. Three openings used one staff GET. There were no comment or member writes from Admin. |

At desktop width the dialog measured 512 × 275 pixels at (384, 64). The 32-pixel-high OK button started at y = 283 on the right. On the phone the dialog measured 390 × 275 at (0, 31.1875). The title was centered, the article name was truncated and OK filled the inner width at y = 250.1875.

## Staff reads and privacy

The owner’s browser requested `GET /ghost/api/admin/comments/{answer-id}/reports/` without a query string. The response matched the direct staff request. The question used its own ID as a control.

| Viewer | Answer | Question |
| --- | --- | --- |
| Owner | 200 with one entry in `comment_reports` | 200 with an empty array |
| Guest | 403 | 403 |
| Questioner and reporter | 403 | 403 |
| Answer author | 403 | 403 |

The owner saw page 1, limit 15, one page and null next and previous links. The totals were one and zero. The report had a stable ID, the answer’s ID, the questioner’s member ID and equal creation and update times. The member object matched the questioner’s public UUID, synthetic email address, name, free status, permission, notification choices and empty engagement values. Its transient ID was distinct from the public UUID and stayed the same on both articles. The check uses each publication’s own IDs and timestamps. It checks the timestamp formats and the order of the answer and report, without comparing the clocks of independent runs.

Each denial returned the same `NoPermissionError` shape and authorization message. Repeated owner reads and the filtered queue were unchanged. The guest saw the same three saved messages, IDs, authors, links and reply relationships as before reporting. Guest and member discussion responses contained no report ID, transient ID, reporter email or report count. Both subscribers still saw the composer, three menus, reply controls and votes on reopening the plain article URL.

## Implementation and data

On [the previous Worker](https://github.com/lukonik/ghostflare/blob/7e546018848a69a55579da2e6b61e3923ba396dc/apps/worker/src/admin/comments.tsx#L83-L109), both counts were read-only and both staff reads returned 404. The [report table](../../packages/database/migrations/0020_comments.sql) stored only the comment and member IDs.

- Ghost’s [metrics](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-metrics.tsx) and [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-reports-modal.tsx) use the [reports query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/comments.ts#L239-L251). The [Worker dialog](../../apps/worker/src/admin/comment-reports.tsx) requests details on opening, keys the query by staff member, comment and count, and reconstructs the comment’s paragraphs, breaks, quotes and permitted links. It uses the [five-minute freshness interval](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/utils/query-client.ts).
- The [Ghost endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/comment-reports.js) checks comment permissions. [CommentsService.getCommentReporters](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L716-L729) verifies the comment and loads reporters newest first. [Upstream API tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L2380-L2434) cover a reported comment and an empty list. The [Worker](../../apps/worker/src/comments/index.ts) uses the existing Admin gate and private response policy. The [repository](../../packages/database/src/comments.ts) checks permissions again in the same D1 batch as the count and page.
- [Migration 0033](../../packages/database/migrations/0033_comment_reports.sql) assigns IDs to existing reports and records times for new ones. **Earlier submission times cannot be recovered.** The API returns null for those timestamps and Admin shows **Unknown**. [Local D1 tests](../../packages/database/test/comment-reports.test.ts) interrupted and retried an upgrade with 257 reports, including 256 without a surviving reporter. All survived with distinct IDs. A duplicate preserved the original report. A failed activity update rolled back its comment.
- For the tested UTC publication, the first comment of the day updates the reporter’s two activity times. See [Ghost’s activity updater](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members-events/last-seen-at-updater.js#L208-L231) and the [database limits](../../packages/database/README.md#opening-a-report-in-admin). Older activity can only be inferred from retained comments. Local tests also cover permission changes, revoked integration access and mail counts. Other publication time zones, non-comment activity, custom portraits, notes, location and broader engagement data need separate comparisons.

## Reproduce

Use the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [report comparison commands](../../packages/parity/README.md#open-a-report-in-admin-comments). To see the earlier behavior, bring the new comparison and the shared discussion fixture into a disposable export of [7e54601](https://github.com/lukonik/ghostflare/commit/7e546018848a69a55579da2e6b61e3923ba396dc). Build and run against that Worker. The first owner read returns 404. The answer’s flag has no button.

Use the [30 adjacent files](G15d-linked-text.md#reproduce) plus `report-comment.test.ts`, `suspended-report.test.ts` and `reported-answer.test.ts` on both publications with the pinned client available. Keep the comments API and browser files in one serial group. Run the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker suite](G05f-read-more.md#worker-preview-startup). For the latter, also set `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.

## Verification and review

Both Ghost clients and the Worker passed the focused comparison at both widths. Swapping the reporter for the answer’s author in a copy of the observed ID produced **Reporter identity** failures at both widths on the pinned client and Worker. Restored runs passed. The first test counted a staff preferences PUT during Ghost startup. The check now observes comment and member writes throughout. Extracting the shared fixture initially left the post ID out of the suspension test. Typecheck and the Ghost run caught it. The fixture now returns the ID and both suspension checks passed again.

Across the 34 comparison files, 84 shared cases passed on each publication. The Worker passed eight additional cases skipped on Ghost. The site-specific checks still record unresolved differences on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The reference pin, startup, smoke and shutdown, both frozen installs, builds, typecheck, lint and formatting passed. All 25 content observations agreed, and all 191 local database and 130 Worker tests passed serially. The offline preview took 15.697 seconds with a cold compile cache and a 20-second diagnostic allowance. At the default timeout it took 4.243 seconds alone and 3.955 seconds in the suite, returning 200 for the homepage and 503 for unconfigured Admin setup. The pinned install warned about workspace settings and one dependency’s Node range. Vite warned about large chunks.

Manifest regeneration verified 10,202 paths in 69 groups with six pending decisions. All 268 migration checks passed. Independent inventory review recovered every earlier manifest entry after removing the 15 new operations, four issue assignments and their evidence and reviews in memory. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 887 operations and 116 comparison files.

Independent visual review compared 36 captures and found extra link underlines, black tooltips and an outline around the focused count. The corrected links remain keyboard accessible. The count uses a white tooltip and defers to the tooltip for visible focus while it is open. The revised test checks the link decoration and keyboard hint. The reviewer confirmed all three corrections at both widths. Independent code review prompted fixes to the migration link and the initials fallback for one name or several words.

Inspect `{packaged,ghost,worker}-{zero,hover,open,keyboard,reopen,closed}-{1280,390}.png` in the ignored `packages/parity/test-results/report-details/` directory. The surrounding list, navigation, filters, row portraits, timestamps and reply context still differ. Screen readers, forced colors, loading failures, older messages, other staff roles, multiple reporters, deleted accounts, pagination, additional moderation and notification delivery remain unverified in paired runs. No exception was approved. [Release review](../sessions/phase-9.md) stays blocked.

## Opening the reply thread

The direct reply count before the reported flag is still a link only on Ghost. The [metrics](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-metrics.tsx#L85-L117) use a [thread link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/thread-link.ts). The [sidebar](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-thread-sidebar.tsx) reads the selected message and the thread separately. [Ghost’s tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L95-L135) cover opening an answer’s own thread and returning to the list.

Reuse the reported answer without suspension. Compare opening its direct reply count from the main list by pointer and keyboard, the URL, staff reads, post context, selected answer, immediate response, focus and dismissal at both widths. Check the zero beside “Thank you.” and preserve the report, permissions and public discussion. Keep navigating between threads, actions inside the sidebar, deep links on initial load, filtering and additional moderation separate.
