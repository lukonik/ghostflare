# Sort a discussion with a hidden pin

[Phase 8.5 · #199](https://github.com/lukonik/ghostflare/issues/199) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #195, #196, #197 and #198.

**The owner can now change the order and still choose Show comment.** In [Batch 153](https://github.com/lukonik/ghostflare/blob/8ab093c21992d13eab5c09f5315b9982cb23f4d3/migration/sessions/phase-8.5.md#resume), the [source comparison](G15d-two-pins.md#sorting-with-a-hidden-pin) identified a public list request during a staff sort. On the original Worker, selecting **Newest** replaced the owner’s dimmed first question with a blank placeholder in second place. Its body, pin and menu disappeared. Both Ghost 6.85.0 clients kept the question first with all three intact.

## Expected and observed

The [browser comparison](../../packages/parity/test/pin-question.test.ts) used the [hidden pin discussion](G15d-hidden-pin.md) on a public Source article under **All members**. Ferry Passenger asked “Which pier?” and reported Harbor Reader’s two-link answer once. Ferry Passenger replied “Thank you.” Harbor Reader later asked “Which day?” Both questions had zero votes. The owner signed in only to Admin. The two free subscribers used separate sessions, including one at the owner’s synthetic address. All mail stayed local.

We ran the packaged Comments UI and the client built from the pin on local Ghost with SQLite before testing the Worker with local D1. Both Ghost clients and the corrected Worker agreed at 1280 × 800 and 390 × 844. The owner pinned the older question and hid it. A guest and both subscribers opened fresh copies of the article. Each viewer changed the order three times on that page, waiting for each read. The desktop case used clicks and the phone case activated the choices with Enter.

| State | First for the owner | First for readers | Visible count |
| --- | --- | --- | --- |
| Initial Best | Which day? | Which day? | 4 |
| Pin in Best | Which pier? | Which pier? | 4 |
| Hide in Best | Dimmed question with pin | Which day? | 3 |
| Newest | Dimmed question with pin | Which day? | 3 |
| Oldest | Dimmed question with pin | Hidden placeholder | 3 |
| Best | Dimmed question with pin | Which day? | 3 |
| Show and reload | Which pier? | Which pier? | 4 |

The owner saw **Hidden for members**, the question at 30% opacity, an enabled Unpin button and a menu with **View in admin**, **Unpin comment** and **Show comment**. The reader placeholder had no body, pin, timestamp link or controls. Both replies moved with the question. The two links labelled “the route” kept their destinations `/maps/` and `/updates/`. After Show, the owner had an Unpin button and readers had a static **Pinned** label.

## Requests and correction

Each sort made one GET for the current post with `page=1`, `limit=20` and the selected `order`. Newest used `created_at desc`, Oldest used `created_at asc` and Best used `count__net_score desc, created_at desc`. The comparison checks all query parameters and normalizes the final slash on the list path. Both questions and both replies fit on one page.

- The owner used `/ghost/api/admin/comments/post/{postId}/` without a member identity. The hidden question retained its body and true pin. Each of the three reader sessions used `/members/api/comments/post/{postId}/` and received a null body and false pin. Private fields and the hidden text stayed out of reader results.
- Pin sent an Admin PUT followed by two staff reads. Hide sent one PUT. Show sent one PUT and a detail GET. The status changes retained the pin. All three writes identified the public discussion and question detail for invalidation. Reload made a role check and a staff list read.
- Reader attempts to change the pin, restore the hidden question or read the staff discussion returned 403. The report, reporter and queue remained intact. Both subscribers kept their editors and posting permissions. The owner and guest had no member editor.

Ghost’s [sort control](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/sorting-form.tsx#L21-L31) calls [setOrder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72-L105). It chooses the [staff browse](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/admin-api.ts#L91-L107) or [reader browse](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L163-L187). The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L127-L159) considers the hidden pin only for staff. See the upstream [sort tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L637-L806) and [public hidden pin test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1359-L1387).

The [Source client](../../apps/worker/src/source/comments.js) now uses the existing moderator lookup and `staffPage` for an explicit staff sort. It projects only display fields through `displayComment` before rendering. The pin action still makes its two staff reads. The [API](../../apps/worker/src/comments/index.ts), [reader output](../../apps/worker/src/comments/output.ts) and [D1 ordering](../../packages/database/src/comments.ts) needed no change.

## Reproduce

Follow the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#sort-a-hidden-pin-on-source). Use each publication’s own IDs, origin and timestamps. To reproduce the failure, use the new comparison with the Worker built from [8ab093c](https://github.com/lukonik/ghostflare/commit/8ab093c21992d13eab5c09f5315b9982cb23f4d3) in a disposable copy. Expect **Sort endpoint / owner-Newest** to report a public request at 1280 pixels. A second diagnostic run confirmed the empty controls, missing pin and placeholder in the rendered thread.

Use the [six adjacent groups](G15d-hidden-pin.md#reproduce) with the pinned bundle, Ghost first for each group. Omit `test/pin-question.test.ts` from the last group when the focused commands have already run that file. Repeat the [content, database, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warm-up and serial Worker suite](G05f-read-more.md#worker-preview-startup).

## Review and checks

The first packaged run stopped after Hide because the new menu helper did not return the command name to the response check. Returning the command and action together fixed the test. Independent code review found no blocking issue and distinguished fresh article visits after Hide from the three subsequent list reads on each page.

Pinned Ghost and the Worker each detected 40 deliberate changes. At each width, 12 reversed the returned question IDs across four viewers and three orders. Two reversed the displayed order, one removed a guest pin label and five flipped pins on write or detail responses. Both sites passed all five restored pin cases. All 222 screenshots matched the reviewed copies byte for byte after the reruns.

Independent visual review covered all 74 matched scenes across 222 screenshots using contact sheets and full-size menu samples. Ordering, dimming, placeholders, labels, replies and counts agreed. In `menu-Newest-390`, `menu-Oldest-390`, `menu-show-390`, `menu-pinned-390` and `menu-hide-390`, both Ghost clients clipped the menu’s right edge. The Worker placed it farther left. The command text remained readable. At both widths packaged Ghost omitted Copy link on the published question. Pinned Ghost and the Worker included it. Keyboard focus appearance and navigation through the Admin link were outside the comparison.

Independent inventory review verified 12 operations on 12 pinned paths. Seven belong to Comments UI and five to Ghost. Eleven are ports. The same-origin staff GET replaces Ghost’s frame message. Removing just the #199 entries reproduced the prior manifest exactly. Both groups remain in progress.

The pin check, reference startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The pinned client build warned about pnpm settings, the Node range for i18next-parser and Vite configuration. Vite warned about large Worker chunks. The unconfigured preview passed after warm-up at the default timeout and in the serial suite. All 25 content checks, 193 database tests, 130 Worker tests and 332 migration tests passed.

Repeat generation verified 10,202 paths in 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,153 operations and 124 files.

The first Worker run of the third adjacent group reported 19 passing tests but exited with an unhandled Playwright rejection. Vitest named [subscriber sorting](../../packages/parity/test/comment-sorting.test.ts) as the last test when the [shared request handler](../../packages/parity/member-helpers.ts#L153) reported “Route is already handled!” The [earlier link comparison](G15d-answer-fragment.md) recorded the same symptom. The complex migrator repeated the unchanged command. All 19 cases in the 12 files passed with exit code zero. The failed run did not identify the request, so the cause remains unconfirmed.

Across 42 files, all 107 shared cases passed on each site and eight additional cases passed on the Worker. The comparisons still record different outcomes for [#131 whitespace refusal](G15d-first-comment.md#whitespace-refusal), [#155 late Best pages](G15d-pending-sort.md#late-page-decision) and [#169 unsaved replies](G15d-reply-draft.md#draft-loss-decision). Each needs a maintainer decision.

## Returning to a hidden last reply

In [#184](G15d-source-moderation.md), the owner restored “Thank you.” in the same tab. In [#190](G15d-revisit-answer.md), the hidden answer had a visible response. A hidden **last** reply without descendants drops out of the public list entirely. Ghost [loads replies according to role](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L236-L257) and [replaces the initial list on a plain staff visit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L179-L204). The Worker’s [initial lookup](https://github.com/lukonik/ghostflare/blob/8ab093c21992d13eab5c09f5315b9982cb23f4d3/apps/worker/src/source/comments.js#L962-L991) replaces the complete list when a top-level question is hidden. Otherwise it fills existing rows by ID. The staff-only response may have no row to fill.

Use the #184 discussion with one question, the reported two-link answer and its final response. Hide only the response, reopen the plain article as owner, choose Show comment there and reload. Compare the owner’s body, dimming, menu, counts and requests against fresh reader visits. Recheck both links, relationships, report and posting permissions. This source finding needs a paired run.

Overlapping sorts, pagination, simultaneous staff and reader sign-in, other roles, multiple pins, hidden replies, failures, hosted invalidation and notifications remain separate. No new exception. [Release readiness](../sessions/phase-9.md) remains blocked.
