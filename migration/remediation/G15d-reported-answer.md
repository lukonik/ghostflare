# Suspending the author of a reported answer in Admin

[Phase 8.5 · #178](https://github.com/lukonik/ghostflare/issues/178) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15 and 21 · Requires #30, #31, #32, #36, #133, #137, #176 and #177.

**The owner can disable commenting for the subscriber who answered, leave their answer visible and later restore commenting.** The report stays on that answer. The subscriber who asked the question can still participate.

## Paired results

[Batch 132](https://github.com/lukonik/ghostflare/blob/f602281996a440c72e323104a039336a900b31fb/migration/sessions/phase-8.5.md#resume) assigned the [Admin comparison](G15d-suspended-report.md#moderating-a-reported-answer). The [browser test](../../packages/parity/test/reported-answer.test.ts) uses Ghost 6.85.0 on SQLite with the packaged and pinned Comments UI 1.6.0 clients in separate runs, then the Worker on local D1. All three use Chrome at 1280 × 800 and 390 × 844 with a local mailbox.

Under **All members**, a free subscriber asked “Which pier?” on a public Source article. A second free subscriber answered “Check the route first and the route again.” The two links point to `/maps/` and `/updates/`. The questioner replied “Thank you.” and used the answer’s menu to report it. Each width used a fresh article with the same two subscribers. The owner visited Admin Comments separately.

| Action | Ghost and the corrected Worker |
| --- | --- |
| Report the answer | The member client sent a bodyless JSON POST to the answer’s report path and received 204 with an empty body. The owner saw one direct reply and one report on the answer. |
| Click the ellipsis on that row | The menu offered View on post, View member and Disable commenting. Replies had no pin command. |
| Choose Disable commenting | The dialog named the answering subscriber. **Hide all previous comments** had focus and was clear. |
| Check the box and choose Cancel | The dialog closed. Focus returned to the document body. There was no Admin write. The report, public discussion and permission stayed unchanged. |
| Tab to Comment actions and press Enter | View on post took focus. Two Down arrows reached View member and Disable commenting in order. See the [earlier stops](#opening-the-report). |
| Press Enter again | The checkbox regained focus and was clear. Tab reached Cancel, then Disable comments. The phone displayed Disable comments above Cancel. |
| Confirm with Enter | One write disabled commenting for the answer’s author. Focus returned to the document body. A crossed-out speech bubble with the tooltip **Comments disabled** appeared beside that member’s name. On the second article both answers by the member acquired the indicator. |
| Reopen as both subscribers | The answering subscriber saw the disabled notice and the two other messages’ menus. The composer, votes, reply buttons and own menu were absent. A new reply returned 403 with `NoPermissionError` and the saved reason. The questioner retained all controls and liked and unliked the answer. Both writes returned 204. |
| Click the ellipsis and choose Enable commenting | A single write restored commenting. Both indicators cleared on the phone run. The ellipsis regained focus with a visible ring. Both subscribers saw the composer, three menus, voting and reply controls on fresh visits. The answering subscriber liked and unliked the question. Both requests returned 204. |

The dialog measured 512 × 198 pixels at (384, 64) on desktop and 390 × 230 at (0, 31.1875) on the phone. The checkbox was 16 pixels square. Both buttons were 32 pixels high. The desktop buttons shared a row at y = 206. On the phone, Disable comments started at y = 173.1875 and Cancel at y = 205.1875.

The owner’s browser made these two JSON POSTs without query strings. Both returned 200 with the answering subscriber’s ID and no expiry.

| Path below `/ghost/api/admin/members/{answer-author-id}/commenting/` | Body | Returned member |
| --- | --- | --- |
| `disable` | `{"reason":"Disabled from comment {answer-id}","hide_comments":false}` | `can_comment` false, `commenting.disabled` true and the submitted reason |
| `enable` | `{}` | `can_comment` true, `commenting.disabled` false and a null reason |

The staff queue filtered by `count.reports:>0` retained each answer’s ID, published body and one report. Its member permission changed with the action. Guest reads retained the exact thread, including IDs, authors, links, parent and immediate reply relationships. Neither the reason nor the report count appeared there.

## What changed

The [previous Worker](https://github.com/lukonik/ghostflare/blob/f602281996a440c72e323104a039336a900b31fb/apps/worker/src/admin/comments.tsx#L235-L375) showed a disclosure with text counts, including “1 reports”. It showed zero replies on the answer even though the questioner had replied directly to it. The confirmation was centered with its actions in a single row. Its close handler returned focus to the disclosure.

The [Admin implementation](../../apps/worker/src/admin/comments.tsx) uses the existing UI SDK menu, dialog, checkbox and tooltip. The list requests direct replies and reactions alongside reports. It preserves the member API, permissions and storage. The [previous moderation comparison](../../packages/parity/test/comments-browser.test.ts) now selects the same accessible commands on both sites.

Ghost’s [list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comments-list.tsx#L201-L233) renders the metrics and [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-menu.tsx#L34-L120). Its [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/disable-commenting-dialog.tsx#L22-L69) resets the choice when closed. The [member commands](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/members.ts#L521-L543) refresh the listed comments. The [header](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-header.tsx#L65-L75) uses the member’s current permission. [Upstream acceptance tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments-mutations.acceptance.test.tsx#L52-L154) cover cancellation, both choices and restoration.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [reported answer comparison](../../packages/parity/README.md#moderate-a-reported-answer-in-admin). To reproduce the old behavior, add just the new test to a disposable export of [f602281](https://github.com/lukonik/ghostflare/commit/f602281996a440c72e323104a039336a900b31fb). Build and run the Worker. Inspect the before capture for the disclosure and reply count. The old row lacks the separate report metric.

For adjacent comparisons, add `suspended-report.test.ts` to the [31 files from #177](G15d-suspended-report.md#reproduce). Run on both publications with the pinned client available. Keep the comments API and browser files in one serial group. Repeat the [content, database, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [Worker preview warmup and serial suite](G05f-read-more.md#worker-preview-startup).

## Verification and review

Both Ghost clients and the Worker passed the focused comparison at both widths. Substituting the question ID in a copy of the observed suspension reason produced a **Suspension reason** failure at each width on the pinned client and the Worker. The requests themselves were unchanged. Both restored runs passed.

Across 33 files, 83 shared cases passed per publication. The Worker passed eight more cases skipped on Ghost. The comparisons still record the open decisions on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision). The earlier Admin browser scenario also passed with the shared menu selectors.

The reference pin, startup, smoke and shutdown, frozen installs, builds, typecheck, lint and format checks passed. All 25 content observations agreed. All 188 database and 130 Worker tests passed serially. The offline preview took 15.762 seconds during warmup with other tests running. With the same Node compile cache, `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`, it passed at the default timeout in 3.560 seconds alone and 1.801 seconds in the full suite. It returned 200 for the homepage and 503 for unconfigured Admin setup. The pinned install warned about workspace settings and one dependency’s Node engine range. Vite warned about config imports and chunk size.

All 264 migration checks passed. Independent inventory review confirmed six new operations in `clients/admin`, one assignment, one evidence entry and one review entry. Earlier entries were preserved. Regeneration retained 10,202 paths in 69 groups with six pending decisions. The historical audit still covers 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 872 operations and 115 comparison files.

The first probe reused the same Admin hash and still showed the desktop list. The comparison now opens a fresh document for each article. Measuring Ghost during the opening animation returned a partial size. The assertion now waits for the settled dimensions. The first Worker correction was four pixels too tall. Matching the checkbox row’s line height fixed both widths.

Independent visual review found a missing focus ring after restoration and a heavy outline on the confirm button. The revised comparison checks the trigger’s shadow against its unfocused state and moves the pointer away before checking the keyboard path. Independent code review flagged a focus style that could disappear in forced colors. The menu now retains a transparent outline for that mode. The comparison now records the earlier Tab stops separately on each site. The visual reviewer checked the sizes of all 66 captures and confirmed the focus ring and checkbox corrections on both widths.

Inspect `{packaged,ghost,worker}-{before,actions,checked,keyboard,reopen,confirm,disabled,reader,questioner,enable,restored}-{1280,390}.png` in the ignored `packages/parity/test-results/reported-answer/` folder. The surrounding Admin pages still differ in navigation, filters, analytics, avatars, timestamps, link rendering and reply context. Precise transitions, screen readers, forced colors, bulk hiding, expiry, live permission changes within the article, failed writes, other moderation and notification delivery remain unverified here. The [release blockers](../sessions/phase-9.md) remain open. No exception was approved.

## Opening the report

Ghost’s [metrics](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-metrics.tsx#L85-L163) let the owner open the replies and reports. Between Hide and Comment actions, Tab reaches the direct reply link and then the report button. The Worker displays the two counts and goes straight to Comment actions. Opening the reply thread and opening report details need separate comparisons.

For the report, the [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-reports-modal.tsx) uses an [Admin query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/comments.ts#L239-L251) to read `comments/{id}/reports/`. The [endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/comment-reports.js) uses comment permissions. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L2396-L2434) check lists with and without reporters. The [Worker router](../../apps/worker/src/comments/index.ts#L180-L205) handles singular report submission and lacks the plural staff read.

Reuse the same reported answer and unreported question before suspension. Compare opening the positive count by pointer and keyboard as the owner, the author, post, linked text, reporter, times, count and dismissal. Compare the staff reads for one report and none. Verify the guest and both subscribers cannot read staff report details. Keep multiple reporters, deleted accounts, pagination, filtering, opening the reply thread, other moderation and notifications separate.
