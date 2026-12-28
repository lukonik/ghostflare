# Hide and show a question on Source

[Phase 8.5 · #192](https://github.com/lukonik/ghostflare/issues/192) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190 and #191.

[Batch 146](https://github.com/lukonik/ghostflare/blob/1b5a97f169f5036333e4950564ebbe73a86c633d/migration/sessions/phase-8.5.md#resume) assigned [moderation of the question](G15d-show-answer.md#moderating-the-question). The [shared comparison](../../packages/parity/test/source-moderation.test.ts) opens the same discussion at 1280 × 800 and 390 × 844 on separate public articles under **All members**.

## What changed

On [1b5a97f](https://github.com/lukonik/ghostflare/blob/1b5a97f169f5036333e4950564ebbe73a86c633d/apps/worker/src/source/comments.js#L1299-L1305) the question menu listed **Hide comment** but disabled it. Both local Ghost 6.85.0 clients let the owner use the action. The [Worker menu](../../apps/worker/src/source/comments.js) now uses the existing staff write and refresh for a question as well as a reply. The change leaves the staff role check, member menus, server permissions and public redaction in place.

## Same tab, three states

Ferry Passenger asked “Which pier?” Harbor Reader answered with two links labeled “the route”. Ferry Passenger replied “Thank you.” and reported the answer once. Both free subscribers could comment. The owner shared the questioner’s synthetic address and signed in only to Admin, in a separate browser context.

From the reported answer, the owner followed the question snippet to its Admin thread and chose **View on post** on the question. Only the question highlighted. After the mark faded, the owner used the pointer at desktop width and Enter on the phone. The address kept the question fragment throughout. Both Ghost clients with SQLite and the corrected Worker with local D1 agreed on these results.

| When | Owner on Source | Guest and both subscribers on fresh visits |
| --- | --- | --- |
| Before Hide | Three comments. The question had reaction, reply and menu controls. | The question and both replies appeared. |
| After Hide | Two comments. Only the question dimmed to 30% opacity. It kept its timestamp link, **Hidden for members** and menu with **Show comment**. | Two comments. A blank avatar and “This comment has been hidden.” replaced the question. The placeholder had no actions. |
| After Show | Three comments. All three messages returned to full opacity. The question regained its reaction and reply buttons and **Hide comment**. | The original question and its actions returned above both replies. |

Both links still pointed to `/maps/` and `/updates/` in order, with the response under the answer. Neither action triggered another highlight, navigation or unavailable notice. The owner saw **Sign up now** with no member composer. **View in admin** kept the question ID. Both Ghost clients offered **Pin comment**. The Worker still leaves pinning to Admin. On a published question the [packaged client](G15d-saved-comment.md#two-client-builds) omits **Copy link**. The pinned client and Worker include it. All three omit it while hidden.

## Writes, reads and permissions

- Hide and Show each sent one JSON PUT to the question’s Admin comment endpoint with its ID and the new status. Both returned 200. Each invalidated the public post discussion and question detail, in that order. A top-level write has no parent replies path. Show then requested the same detail once without a member UUID. The 200 response included both published replies, the answer’s one report and the original response snippet.
- The public listing and question detail returned null HTML while hidden. Neither the raw article nor the public listing and three detail responses contained the hidden text. The answer remained a direct reply to the question. The last response kept its link to the answer and its snippet. No public response under test exposed staff email addresses, the report ID, report counts or posting permissions.
- At every stage the guest and both subscribers received 403 when they tried to change the question’s visibility. Staff thread reads also refused all three viewers before and after the sequence. Both subscribers kept their composers and posting permissions. The [thread fixture](../../packages/parity/admin-thread-fixture.ts) verified the original discussion after Show. Report detail stayed unchanged throughout. In the report queue, only the answer’s parent status changed while the question was hidden.

## Source and review

Ghost’s [top-level test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L254-L272) checks Hide and Show with two comments. The [staff menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L33-L45) dispatches [the visibility actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L258). The [comment component](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L126-L159) determines when to leave a placeholder and when to dim the message for staff. The [Admin bridge](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/admin-auth/message-handler.js#L18-L51) routes the writes and detail read. The [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-controller.js#L95-L110) sets the invalidation header and the [output mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L44-L153) distinguishes public from staff fields.

Independent code review found no blocking issue. The reviewer checked the identity separation, permissions, exact writes and reads, cache invalidation, report queue and nested replies. Review caught an obsolete instruction to use Admin for all top-level moderation. The [workspace guide](../../docs/workspace.md) now explains how to keep the Source tab open and when to use Admin.

Ghost replaces the full question from the Show response. The Worker refreshes display fields and retains the existing replies. An edit to the answer in another tab between Hide and Show could produce a different result. This comparison runs without concurrent changes.

## Visual and inventory review

The independent visual reviewer inspected all 90 captures in the ignored `packages/parity/test-results/question-moderation/` folder. Match the three client prefixes to each of 30 scenes spanning five views, three stages and two widths.

- The `owner-hidden-390` and `guest-hidden-390` captures show the dimmed question for staff and the placeholder for guests. The answer, its two links, nested response and count agreed across the clients. The subscriber captures show the same transition as the guest with the additional member controls.
- At 390 pixels the right edge of the menu is clipped on both Ghost builds. The Worker fits the entire menu into the viewport. Compare `menu-hidden-390` for **Show comment** and the grey **Pin comment** on the Worker. The packaged **Copy link** difference appears in `menu-before` and `menu-restored` at both widths.
- The browser checks establish the actions and requests. The stills do not establish keyboard focus, exact timing or navigation. Full keyboard traversal, assistive technology and pinning are outside this case.

Independent inventory review confirmed ten operations on ten pinned paths, five each in Comments UI and Ghost. Removing the #192 entries recovered all previous manifest records. This case extends an existing comparison file and an original audit proposal.

## Reproduce

Use the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#hide-and-show-a-question-on-source). Both Ghost clients run locally with the packaged Comments UI 1.6.0 first and then the build from the verified pin. Each publication uses its own IDs, dates and URLs. All sign-in messages stay in the loopback mailbox.

To reproduce the original failure, use the new comparison with the Worker built from [1b5a97f](https://github.com/lukonik/ghostflare/blob/1b5a97f169f5036333e4950564ebbe73a86c633d/apps/worker/src/source/comments.js#L1299-L1305) in a disposable checkout. The first **Hide comment** enabled check fails. In changed mode the pinned client and corrected Worker each detected six deliberate differences. At both widths the test substituted the old count, dimmed both replies along with the question and removed both reply IDs from the observed Show result. The restored comparison passed on all three clients.

Use the [five adjacent groups](G15d-view-on-post.md#reproduce) with the pinned bundle. Add this command per site outside the inner group loop. It skips the focused case run above. Different files using separate ports can run independently. Finish the Ghost run of each file before starting its Worker run.

```powershell
pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts -t "^(?!.*Hide and show a question on Source)" --reporter=verbose
```

Run the [content, database, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and the [warm preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification and limits

- Counting each result once, 40 files passed 98 shared comparisons per site and eight more on the Worker. The totals include [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision). Those tests record differences that still need maintainer decisions.
- During the concurrent Ghost runs, the [fragment case](../../packages/parity/test/unloaded-fragment.test.ts#L153-L156) missed the preparatory Load more position by 2172.89 pixels. The other 14 shared cases in that group passed. Running `pnpm parity test/unloaded-fragment.test.ts --reporter=verbose` separately with the pinned bundle passed all three cases on Ghost and then on the Worker. The totals use these results for that file. No timeout or position tolerance changed. The cause of the initial miss remains uncertain.
- Pin, reference startup, smoke and shutdown, both frozen installs and builds, typecheck and lint passed. The client tools warned about pnpm settings, the Node range for i18next-parser and Vite configuration. The Worker build warned about bundle size. Formatting initially flagged the Worker script. After formatting, the check, rebuild and lint passed.
- All 25 content observations matched. All 193 database and 130 Worker tests passed. The unconfigured preview passed after warming the compile cache, both in isolation and in the full serial run at the default timeout.
- Inventory and manifest regeneration and verification retained 10,202 paths, 69 groups and six pending decisions. All 318 migration tests passed. The release check retained the historical 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,070 operations and 122 comparison files.

The check covers one owner signed in only to Admin. Other roles, simultaneous sign-in as a member, other moderation, sorting, off-page replies, failed detail reads, hosted invalidation and notifications remain separate. [Release review](../sessions/phase-9.md) remains blocked.

## Returning to a hidden question

The [upstream staff test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L244-L252) opens a discussion containing a hidden comment. The [initial link lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L316-L366) also handles unavailable targets. The Worker’s [staff lookup](../../apps/worker/src/source/comments.js) only retains bodies for hidden replies on a plain visit. The placeholder on a fresh visit only restores a staff menu when the hidden message has a parent. The current comparison leaves the original staff tab open.

On separate articles, hide the question as above and compare a fresh plain visit with reloading the question fragment while hidden. Check the owner’s byline, menu, body, notice, count, links and response. Try **Show comment** from each visit. Compare the reads and writes, restored discussion and following reload. Recheck guest and subscriber views, report and permissions. Keep concurrent edits, failed requests, pinning, other roles, off-page discussions and notification delivery separate.
