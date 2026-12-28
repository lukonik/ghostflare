# Two published pins in Best

[Phase 8.5 · #198](https://github.com/lukonik/ghostflare/issues/198) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #195, #196 and #197.

[Batch 152](https://github.com/lukonik/ghostflare/blob/ba90214735748d8230a03d38d3cbc7cbafa87504/migration/sessions/phase-8.5.md#resume) assigned the [two published pins comparison](G15d-change-hidden-pin.md#two-published-pins). In **Best**, repeating a pin through the Admin API left the most recently pinned question first. The existing Worker matched both Ghost 6.85.0 clients. No runtime change was needed.

## Expected and observed

On a public Source article under **All members**, Ferry Passenger asked “Which pier?”. Harbor Reader replied with two links. Ferry Passenger responded “Thank you.” and reported the answer once. Harbor Reader then asked “Which day?”. Both questions had zero votes. The owner signed in only to Admin. The two free subscribers used separate sessions, including one with the owner’s synthetic address. All mail stayed local.

The [browser comparison](../../packages/parity/test/pin-question.test.ts) used both the packaged and pinned Ghost clients with SQLite and the Worker with local D1. At 1280 × 800 and 390 × 844, the owner, guest and both subscribers saw the same order on all three runs. The owner used a pointer on desktop and Enter to activate the commands on the phone.

| Step | First question | Second question | Pinned bylines |
| --- | --- | --- | --- |
| Open the article | Which day? | Which pier? | Neither |
| Pin the newer question | Which day? | Which pier? | Day |
| Pin the older question later | Which pier? | Which day? | Both |
| Repeat the newer pin through the API and reload | Which pier? | Which day? | Both |
| Unpin the older question from its menu | Which day? | Which pier? | Day |
| Activate the remaining pin and reload | Which day? | Which pier? | Neither |

The two original pin writes and the repeat were more than a second apart. The owner had an enabled **Unpin comment** button for each pin. Other viewers saw static **Pinned** labels. The remaining owner label switched to **Unpin** on hover or keyboard focus. No pin change altered the comment count of four. Both replies moved with “Which pier?”. The two links called “the route” still pointed to `/maps/` and `/updates/`.

## Reads, writes and access

- Each plain owner visit or reload made one role check and one staff discussion read. Each menu or byline change sent one Admin PUT containing only the chosen question ID and pin boolean inside `comments`. Two identical staff reads followed each of these four UI actions. Page one contained both questions and both replies in Best order at limit 20.
- The other write was a direct Admin PUT of `pinned: true` on “Which day?” while both questions were pinned. All five returned 200 with the selected ID, published status, unchanged body and requested pin. The invalidation header named the public discussion and the affected detail. The reload checked the effect on order without inspecting the stored timestamps.
- At each stage the guest and both subscribers attempted to reverse each question’s pin. All attempts returned 403. Direct default listings and both question details agreed on the pins. Each fresh reader visit requested the first 20 rows in Best order, with score descending and then creation date descending. The browser response and rendered thread agreed.
- The report, reporter and queue stayed intact. The reported answer’s parent reflected the older question’s current pin. The member editors and both subscribers’ posting permissions remained available. The guest and owner had no member editor.

## Source and reproduction

Ghost’s [staff menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L76-L98) and [byline](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pinned-label.tsx#L9-L55) act on one question. The [pin actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L260-L292) refresh the current order. The [moderation service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L650-L678) preserves an existing pin time, and the [query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L149-L158) considers pin times before ordinary ordering. See the [repeat test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L250-L264), [staff ordering test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L443-L475) and [public ordering test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1243-L1279).

The Worker’s [D1 repository](../../packages/database/src/comments.ts) uses `coalesce` to keep the existing pin time and clears it on Unpin. The [Source client](../../apps/worker/src/source/comments.js) refreshes Best through the [staff API](../../apps/worker/src/comments/index.ts). The new comparison extends the three earlier pin cases to track each question separately.

Follow the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#repeat-one-of-two-published-pins-on-source). Use each publication’s own IDs, URLs and times. Run the [six adjacent groups](G15d-hidden-pin.md#reproduce) with the pinned client, Ghost first for each group. The final group can omit `test/pin-question.test.ts` when the focused commands have already run the full file. Repeat the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warm-up and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Sorting with a hidden pin

Ghost’s [setOrder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72-L105) requests the staff discussion for an authenticated moderator. On [the Worker at the start of this batch](https://github.com/lukonik/ghostflare/blob/ba90214735748d8230a03d38d3cbc7cbafa87504/apps/worker/src/source/comments.js#L1813-L1835), a pin action uses the staff page while an [explicit sort](https://github.com/lukonik/ghostflare/blob/ba90214735748d8230a03d38d3cbc7cbafa87504/apps/worker/src/source/comments.js#L363-L375) goes through the public list. That response conceals a hidden question’s body and pin. The owner could lose the Show action when changing sort. This source finding needs a separate paired run.

Use the [hidden pin discussion](G15d-hidden-pin.md) with the older question pinned and hidden. As the owner select Newest, Oldest and Best in turn, waiting for each read. Check the selected order, endpoints, position, dimmed body, pin, Show action and both replies. Compare the corresponding reader placeholders and public responses. Show the question and reload. Keep overlapping reads, other moderation, simultaneous staff and reader sessions and pagination separate.

## Review and checks

Independent code review found that the direct public probe used the default order. With tied scores the rendered list could look correct even without a Best request. The comparison now keeps that probe and checks the actual browser GET, query, response and displayed rows on each fresh reader visit. All four pin cases use the stronger check. Independent reinspection found no blocking issue.

Pinned Ghost and the Worker each detected 28 deliberate differences. At each width the test reversed four orders, changed three label counts and flipped the pin on five write responses and two subscriber details. Both sites passed all four restored pin cases.

A separate check changed just one rule in a disposable export of `ba90214` with the new test. In [the D1 moderation code](../../packages/database/src/comments.ts), replace `coalesce(pinned_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))` with the inner `strftime` call in that copy only. Install with the frozen lockfile, build and run the focused Worker case without changed mode. **Best / owner-repeat** failed at 1280 pixels. “Which day?” moved ahead of “Which pier?” on reload. The checkout kept the original code.

During the first full Ghost run, two cases reached 90 seconds under load. The earlier hidden pin case had saved its last screenshot. The new case still had one reader capture left. The next packaged run encountered the previous fixture’s occupied port. After removing only that disposable project, the packaged run passed in 95 seconds. The new two-pin case allows 120 seconds for 64 captures and teardown. The earlier tests kept their timeouts. The hidden pin case passed in 68.5 seconds on the full rerun.

Independent visual review covered 64 matched scenes across 192 captures, including all 33 distinct trios after exact duplicate removal. The reviewer used scaled side-by-side comparisons of the discussion area and selected full-size views. The order, labels, replies, links and visible actions agreed. In each client the repeat matched the two-pin state exactly for every viewer at both widths. The remaining pin matched the first pin. The two Ghost captures of `owner-cleared-1280` had a small vertical offset.

In `menu-newer-390`, `menu-both-390` and `menu-remaining-390`, both Ghost clients clipped the menu’s right edge. The Worker moved the menu left to keep it visible. Packaged Ghost omitted Copy link at both widths. The pinned client and Worker included it. Small pin icon and spacing differences remain. The `unpin-label` captures showed Unpin on hover and keyboard focus. The test checked activation and the Admin link destination, without following that link.

Across 42 files, all 106 shared cases passed per site and eight additional cases passed on the Worker. The adjacent comparisons retain the open decisions on [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [the late Best page](G15d-pending-sort.md#late-page-decision) and [the unsaved edit](G15d-reply-draft.md#draft-loss-decision).

Independent inventory review checked 12 operations on 12 distinct pinned paths. Eleven are ports. Same-origin Admin requests replace the frame message. The comparison extends the file introduced for #195. Removing the #198 records reproduced the prior manifest exactly. The Comments UI and Ghost groups remain in progress.

The pin check, reference startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. Ghost’s client build warned about pnpm settings, the supported Node range for i18next-parser and Vite configuration. Vite warned about large Worker chunks. The preview passed at the default timeout after warm-up and in the serial suite. All 25 content comparisons, 193 database tests, 130 Worker tests and 330 migration tests passed. Repeat generation verified 10,202 paths across 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,141 operations and 124 files.

Clearing and setting one pin again while another stays pinned, equal pin times, overlapping writes, other orders, paginated staff discussions, hosted invalidation, failures and notifications remain separate. No new exception. [Release readiness](../sessions/phase-9.md) remains blocked.
