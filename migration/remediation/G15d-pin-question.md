# Pin and unpin a published question on Source

[Phase 8.5 · #195](https://github.com/lukonik/ghostflare/issues/195) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192 and #193.

[Batch 149](https://github.com/lukonik/ghostflare/blob/a573dd3ba5323752199285d2a0f8a9c72f553a16/migration/sessions/phase-8.5.md#resume) assigned [this comparison](G15d-revisit-question.md#pinning-a-published-question). The [browser case](../../packages/parity/test/pin-question.test.ts) uses a public article under **All members**. Ferry Passenger asks “Which pier?” Harbor Reader answers with two links. Ferry Passenger replies “Thank you.” and reports the answer. Harbor Reader asks “Which day?” after a delay of 1.1 seconds. The fixture checks that this second question has a later timestamp. Neither question has votes.

## Results

The owner signs in only to Admin. The first subscriber uses the same synthetic address in an independent browser session. Both subscribers are free members. The [two local Ghost clients](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu) and the corrected Worker agreed at 1280 × 800 and 390 × 844.

| Step | Owner in Best | Guest and both subscribers on fresh visits |
| --- | --- | --- |
| Open the article | “Which day?” first. The older question offers **Pin comment**. | The same two questions with the answer and response under “Which pier?” |
| Pin the older question | “Which pier?” moves first with both replies. **Pinned** appears by its timestamp. Reload preserves the order. | “Which pier?” first with a static **Pinned** label and both replies |
| Choose **Unpin comment** from the menu | The label disappears and “Which day?” returns to the top. Reload confirms it. | The newer question leads again. No label remains. |
| Pin again and activate the byline button | The button offers **Unpin**. Activation restores the original order through another reload. | Both questions appear in their original order with no label. |

The count stayed at four. The reported answer retained both links to `/maps/` and `/updates/`. The response kept its link to the answer in the public JSON. The staff report, reporter and queue entry survived each check. The entry’s parent reflected the current pin. The owner and guest had no editor. Both subscribers retained the editor and posting permission. All three readers received 403 for attempts to change the pin. Public reads omitted both addresses, staff report counts and posting permissions.

## Staff requests

Ghost’s [moderation menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L39-L98) and [label](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pinned-label.tsx) dispatch [pinComment or unpinComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L260-L292). The [label tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/unit/components/content/pinned-label.test.jsx) distinguish the reader’s label from the staff button.

- Each staff visit checked the role and read the first Admin discussion page once. The owner had no member identity.
- Each activation sent one [staff PUT](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/admin-auth/message-handler.js#L30-L52) with just the question ID and pin boolean inside the comments array. The 200 response kept the published body, confirmed the new pin and invalidated the public discussion and question detail.
- The [action source](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72-L105) dispatches one order refresh. The first packaged run expected one read and failed. **Both running Ghost clients made two identical Admin GETs after each PUT.** Both returned 200 with page one in Best order, a limit of 20, two questions and the complete reply chain. Neither supplied a member UUID. The final comparison requires both responses and checks their contents separately.
- The [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L640-L678) sets or clears the pin timestamp and the [query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L149-L158) sorts pins ahead of the selected order. The [staff ordering test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L443-L475) also covers multiple pins. This browser case uses one.

## Worker correction

Run the new comparison in a disposable copy with the Worker built at [a573dd3](https://github.com/lukonik/ghostflare/blob/a573dd3ba5323752199285d2a0f8a9c72f553a16/apps/worker/src/source/comments.js#L907-L920). It fails at **Enabled / pinned** before the owner can send a write. The [Source client](../../apps/worker/src/source/comments.js) now enables the action for moderators on a published top-level question. It uses the existing same-origin Admin API and D1 pin support. It refreshes the selected order and renders one complete response, retaining only display fields. Staff email addresses and report details stay out of the discussion. The [byline styles](../../apps/worker/src/source/comments.css) give readers a label and the owner a button. No storage, API permission or shared article cache change was needed.

## Reproduction

Follow the [reference instructions](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#pin-and-unpin-a-published-question-on-source). Run Ghost 6.85.0 with SQLite first using packaged Comments UI 1.6.0, then a separate build from the pin. Use the Worker with local D1 and the local mailbox. Each site supplies its own article URL, identifiers and times.

For the adjacent comparisons run the [five groups](G15d-view-on-post.md#reproduce) and the following sixth group per site, always running each Ghost group before its Worker counterpart.

```powershell
pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts test/hidden-questions.test.ts --reporter=verbose
```

Use the [content, database, inventory, manifest and release audit commands](G15d-comment-sorting.md#reproduce) and [serial Worker checks with preview warm-up](G05f-read-more.md#worker-preview-startup).

## Hiding a pinned question

Ghost’s [public ordering test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1359-L1387) checks a hidden pin with a visible reply under Oldest. The [mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L88-L98) suppresses its public pin. The staff query can still promote it. On a plain return, the Worker merges the hidden body into the public row when visible replies remain. It can miss the staff pin and order.

Use the fixture above in Best. Pin the older question, hide it on Source, reopen the plain article as the owner and choose **Show comment**. Compare the owner’s pin, label, controls and order with the fresh readers’ placeholder, then verify restoration through reload. Check both replies, links, staff requests, report and posting permissions. Leave changing a pin while hidden, multiple pins, other sorts and pagination separate. This is a source finding awaiting a paired run.

## Review and checks

Independent visual review compared all 48 matched scenes across 144 captures, including full-size samples of the menus, reloads and byline action. The order, label, bylines and two replies agreed. In `menu-pinned-390`, `menu-unpinned-390` and `menu-repinned-390`, both Ghost menus clip at the right edge while the Worker keeps them inside the discussion. The packaged menu omits **Copy link**. The pinned client and Worker include it. The test checks each expected menu and the Admin destination without following it.

Independent code review found that keyboard focus applied the hover colors. The new phone check moves the pointer away and presses Tab from the timestamp. It passed on both Ghost clients and reproduced the color change on the first Worker build. Only hover now changes the colors. Keyboard focus still swaps the label and icon. Enter unpins the question. Code reinspection cleared the correction. The visual reviewer rechecked four states across 12 final captures, including the outline on `unpin-label-390` and the pointer state on `unpin-label-1280`. The Worker content was about a pixel higher in these samples.

Independent inventory review found six operations in Comments UI and six in Ghost on 12 distinct pinned paths. Removing the assignments, evidence and review entries for #195 reproduced the prior manifest exactly. Both groups remain in progress. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,105 operations and 124 comparison files.

- Pinned Ghost and the Worker each caught 16 deliberate differences. At each width the test reversed two observed orders, flipped four saved pin values, removed the guest label and changed the subscriber’s detail result. The restored tests passed. The first pinned diagnostic launch hit a local port still in use while the packaged run was shutting down. The retry passed after that run finished.
- The pin check, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The pinned client build warned about pnpm settings, the supported Node range for i18next-parser and Vite configuration. Vite warned about large Worker chunks.
- All 25 content observations, 193 database tests, 130 Worker tests and 324 migration tests passed. The preview check passed with the warm-up allowance, separately at the default timeout and in the serial Worker suite. Repeated generation preserved the manifest byte for byte. Verification covered 10,202 paths across 69 groups with six decisions pending.
- All 102 adjacent cases passed per site across 41 files. The Worker also passed eight additional cases. Including the new comparison gives 103 shared cases per site across 42 files. The first Worker groups started before the focus-only CSS correction. The pin comparison ran again on the final build. The observations on [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [the late Best page](G15d-pending-sort.md#late-page-decision) and [the unsaved edit](G15d-reply-draft.md#draft-loss-decision) still await maintainer decisions.

Other roles, staff also signed in as readers, overlapping changes, failed writes or reads, hosted invalidation and notifications remain separate. No new exception. [Release readiness](../sessions/phase-9.md) remains blocked.
