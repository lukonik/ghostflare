# Reporting an answer while commenting is disabled

[Phase 8.5 · #177](https://github.com/lukonik/ghostflare/issues/177) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #137 and #176.

**A subscriber who cannot comment can still report another member’s answer.** The notice now offers the publication’s default support link. The subscriber can see their previous like, but cannot change it until staff restore commenting.

## Paired results

[Batch 131](https://github.com/lukonik/ghostflare/blob/137e8a96cad5bbddca9af1b3708c5db78b09a8a9/migration/sessions/phase-8.5.md#resume) assigned the [suspension comparison](G15d-report.md#reporting-while-commenting-is-disabled). We ran the packaged and pinned Comments UI 1.6.0 builds separately on Ghost 6.85.0 with SQLite, then the Worker on local D1. Each ran in Chrome at 1280 × 800 and 390 × 844. Sign-in used a local mailbox.

Under **All members**, a free subscriber asked “Which pier?” on a public Source article. A second free subscriber answered “Check the route first and the route again.” The two links pointed to `/maps/` and `/updates/`. The questioner replied “Thank you.” and liked the answer. The [comparison](../../packages/parity/test/suspended-report.test.ts) used a fresh article at each width and reopened its plain URL in the questioner’s original session.

| Action | Both Ghost clients and the corrected Worker |
| --- | --- |
| Open the discussion before suspension | The composer, all three reply buttons and both vote buttons on every message were present. The questioner’s own menus offered Edit and Delete. The answer’s menu offered reporting. The answer had one like and the action was **Remove like**. |
| Disable commenting for the questioner through the local Admin API with `hide_comments: false` | The response returned 200, the same member ID, `can_comment: false`, the supplied reason and no expiry. All three messages stayed published. |
| Reopen the article | **Commenting disabled** replaced the composer. “You can't post comments in this publication. Contact support for more information.” appeared underneath. There was no sign-up prompt. The notice measured 720 × 173.5 pixels on desktop and 341 × 141.5 on the phone. |
| Inspect the controls | Neither of the questioner’s messages had a menu. All vote and reply buttons were absent. Read-only like counts showed 0, 1 and 0. Only the answer’s thumb was filled. |
| Press Shift+Tab from Best | The accent-colored **Contact support** link took focus. Its destination was `mailto:noreply@127.0.0.1` on both widths, without the local port. No mail application opened. |
| Tab forward | Focus moved through Best, the first two timestamps and both links to the answer’s ellipsis. Space opened the menu. Tab reached Copy link on the pinned client and Worker, followed by **Report comment** on desktop or **Report** on the phone. The packaged client offered the report command alone. |
| Try to post, reply, edit the question, delete it, remove the like or dislike the answer through the member API | Each returned 403 with `NoPermissionError`, “Your commenting ability has been disabled.” and the supplied reason in `context`. The public discussion and staff report queue were unchanged. |
| Press Enter on the report command and confirm once | The panel showed **Sent** and closed. One report for the linked answer reached the staff queue. The questioner still saw the notice on reload. |
| Enable commenting through Admin and reopen | The same member regained the composer, reply and vote buttons and both author menus. The answer retained its report and like. Removing and reinstating the like each returned 204. |

The browser made one bodyless JSON POST to `/members/api/comments/{answer-id}/report/` without a query string. The response was 204 with zero bytes. The staff listing at `/ghost/api/admin/comments/` filtered by `count.reports:>0` added only the selected answer, with its original parent, HTML, published status and one report. The earlier desktop report stayed intact during the phone run.

Guest API reads checked the IDs, authors, HTML, published status, edit state, like counts and reply relationships through suspension, reporting and restoration. The suspension reason and the answer’s report count stayed out of these reads.

## What changed

The [previous Worker](https://github.com/lukonik/ghostflare/blob/137e8a96cad5bbddca9af1b3708c5db78b09a8a9/apps/worker/src/source/comments.js#L685-L697) stopped after “You can't post comments in this publication.” It displayed the saved count with an unfilled thumb. Without the discussion column’s responsive styles, the phone used desktop row spacing.

Ghost [reads the member’s permission](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L371) and [chooses the notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/content.tsx#L76-L81). The [disabled member tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/disabled-member.test.ts) cover the link, read-only counts and removal of author actions. The [comment controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L532-L565) pass the saved vote to [LikeCount](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/like-count.tsx).

The [default support setting](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json#L374-L376) is `noreply`. Ghost’s [address helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings-helpers/settings-helpers.js#L100-L141) supplies the publication domain. The [client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L413-L429) reads the calculated setting. The [Worker](../../apps/worker/src/source/comments.js#L685-L699) derives the default from the article hostname, removing a leading `www.`. It shares the [responsive layout](../../apps/worker/src/source/comments.css) with the discussion invitation and uses the saved vote to style the count. The permission checks, report endpoint and storage are unchanged.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [suspension comparison](../../packages/parity/README.md#report-an-answer-while-commenting-is-disabled). To reproduce the original failure, take a disposable export of [137e8a9](https://github.com/lukonik/ghostflare/commit/137e8a96cad5bbddca9af1b3708c5db78b09a8a9) and bring over only the new comparison and [shared discussion fixture](../../packages/parity/discussion-fixture.ts). Build that Worker and run the normal comparison. It stops at the missing second sentence. Inspect the desktop disabled capture for the unfilled thumb beside **1**.

For the adjacent comparisons, add `report-comment.test.ts` to the [30 files from #176](G15d-report.md#reproduce). Run each on both publications with the pinned client available. Keep the comments API and browser files in the same serial group. Use the [database, content, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [Worker preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The initial keyboard assertion inspected the menu label inside the focused button. It failed on both Ghost builds. The comparison now checks focus on the button and separately verifies the visible labels. Both Ghost clients and the Worker passed the complete flow at both widths. Appending `-other` to a copy of the observed support destination failed both width checks on the pinned client and the Worker. All restored runs passed. The real link and requests stayed unchanged.

The reference pin, startup, smoke check and shutdown passed. Frozen installs, both builds, typecheck, lint, formatting, all 25 content observations and 263 migration checks passed. Independent inventory review checked the six new operations against the pin. Regeneration retained 10,202 paths in 69 groups and six pending decisions. The historical audit still covers 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 866 operations and 114 comparison files.

Across 32 files, 82 shared cases passed per site. The eight Worker-only cases passed and were skipped on Ghost. They cover three reply refresh outcomes, repeated navigation, a display-only link in a quote, two Portal cases and focus after deletion. Site-specific assertions still preserve the open differences on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

All 188 database tests and 130 Worker tests passed serially. The offline preview warmup took 12.422 seconds alongside browser tests. After they finished, the preview took 1.720 seconds alone and 1.752 seconds in the full suite at the default timeout. It returned 200 for the homepage and 503 for unconfigured Admin setup. The runs shared a Node compile cache with `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`. Warnings covered upstream pnpm settings, Vite configuration, large chunks and a busy inspector port.

## Review and limits

Independent code review found no blocking issue. The reviewer identified a missing check for staff report counts in guest responses. We added that assertion and reran both clients, the Worker and the deliberate changes. The [shared report checks](../../packages/parity/discussion-fixture.ts) retain the request and response assertions from [#176](G15d-report.md).

Independent visual review verified the dimensions of all 60 captures and sampled the notice, support focus, menu, confirmation, Sent feedback, report reload and restored controls. Compare `{packaged,ghost,worker}-{before,before-own,disabled,support,menu,confirm,sent,reported,restored,restored-own}-{1280,390}.png` in the ignored `packages/parity/test-results/suspended-report/` folder.

The sampled suspension views agreed, including the focus ring and filled thumb. The [known phone menu difference](G15d-saved-comment.md#review-and-limits) is visible in `before-own-390` and `restored-own-390`. Ghost clips the right edge of the author’s menu. The Worker shifts the menu left. The commands stayed visible.

The local run tested the default address on a loopback hostname only. Leading `www.`, custom support addresses, managed sending domains, settings failures, dark mode, screen readers, live permission changes, timed suspension, hiding earlier messages and notifications remain unverified here. The [report timing differences](G15d-report.md#review-and-limits) and [release blockers](../sessions/phase-9.md) remain open. No exception was approved.

## Moderating a reported answer

[G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces) also calls for Admin controls. The [existing browser test](../../packages/parity/test/comments-browser.test.ts#L198-L234) disables commenting from an unreported question. The current comparison submits the report as a reader and changes permissions via the API. Neither follows the reported answer into Admin.

Ghost’s [comment menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-menu.tsx#L34-L55) identifies the member and comment. The [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/disable-commenting-dialog.tsx) resets the checkbox on close. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments-mutations.acceptance.test.tsx#L52-L154) cover cancellation and both choices. The [Worker](../../apps/worker/src/admin/comments.tsx#L277-L380) uses a disclosure menu and its own dialog.

On a fresh public Source article under All members, have the questioner report the linked direct answer while both subscribers can comment. Open the answer’s row in Admin Comments as the owner. Check pointer and keyboard access, the member named in the dialog, focus, checking **Hide all previous comments** then canceling, and the default on reopening. Disable commenting with the box clear and then enable it. Compare exact writes, report retention, the indicator, reader permissions after reload, the public thread and the other subscriber’s unaffected controls. Leave bulk hiding, filter design, expiry, failures and notifications separate.
