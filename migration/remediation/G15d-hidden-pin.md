# Hide and restore a pinned question on Source

[Phase 8.5 · #196](https://github.com/lukonik/ghostflare/issues/196) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193 and #195.

[Batch 150](https://github.com/lukonik/ghostflare/blob/4f92d515e6d43964f9bdabf903aac792c18e004a/migration/sessions/phase-8.5.md#resume) assigned [the hidden pin comparison](G15d-pin-question.md#hiding-a-pinned-question). The [browser test](../../packages/parity/test/pin-question.test.ts) uses the same public Source article under **All members** as #195. The owner signs in only to Admin. Ferry Passenger signs in separately as a free subscriber at the same synthetic address. Harbor Reader is the second free subscriber. All mail stays local.

Ferry Passenger asks “Which pier?” and receives a two-link answer from Harbor Reader. Ferry Passenger replies “Thank you.” to the answer and reports it once. Harbor Reader then asks “Which day?” Both questions have zero votes. The test waits 1.1 seconds before the second question and checks the timestamps so that **Best** has a clear tie-break.

## Observed order

Packaged Comments UI 1.6.0 on Ghost 6.85.0, the client built from the pinned source and the corrected Worker agreed at 1280 × 800 and 390 × 844. The owner used the pointer on desktop and Enter on the phone.

| Stage | Owner | Guest and both subscribers on fresh visits | Count |
| --- | --- | --- | --- |
| Before pinning | “Which day?” first | “Which day?” first | 4 |
| Pin “Which pier?” | Older question first with an Unpin button | Older question first with a static Pinned label | 4 |
| Hide comment | Older question stays first, dimmed to 30% with its pin and **Hidden for members** | Newer question first. The older question becomes a placeholder without a pin, body or timestamp link. | 3 |
| Reopen the plain article | Same dimmed question first. Its menu offers **View in admin**, **Unpin comment** and **Show comment**. | Same placeholder second, above both replies | 3 |
| Show comment and reload | Older question first at full opacity with its pin | Older question first with body, timestamp and pin restored | 4 |

Both replies stayed fully visible. The two “the route” links kept their destinations `/maps/` and `/updates/`. The response kept its link to the answer. The report, reporter and queue entry survived, including the parent’s current status and staff pin. The owner and guest had no member editor. Both subscribers kept the editor and posting permission.

## Reads and writes

- Each owner visit made one staff role check and one Admin discussion read for page one, limit 20, ordered by net score and then creation time descending. Pin sent one PUT and two identical Admin page reads, as in [#195](G15d-pin-question.md#staff-requests).
- Hide sent one PUT. Show sent one PUT and one Admin detail GET. The status writes sent only the ID and new status inside the comments array. All three moderation responses kept the saved pin and both replies. Each successful write identified the public discussion and question detail for invalidation.
- The guest and both subscribers received 403 on attempted pin changes. While hidden, their attempts to restore the question or read the staff discussion also returned 403. Public listing and detail returned a null body and a false pin for the hidden question. The body stayed out of the shared article HTML and reader discussion. Neither staff addresses nor report data appeared in public responses.

## Source and correction

Ghost’s [ordering test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1359-L1387) checks a hidden pin with a visible reply under Oldest. The [query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L149-L158) promotes the pin only for staff while hidden. The [mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L88-L98) masks it for readers. The [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L639-L678) preserves the timestamp on Hide and Show.

The [staff setup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L160-L215) takes the staff page on an ordinary visit. The [actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L258) keep the pin on Hide and read fresh detail on Show. The [staff menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L39-L98) omits Copy link while hidden. The [byline](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pinned-label.tsx) still offers Unpin.

The [original Worker](https://github.com/lukonik/ghostflare/blob/4f92d515e6d43964f9bdabf903aac792c18e004a/apps/worker/src/source/comments.js#L1363-L1377) failed **Controls / owner-hidden**. Its byline became a static label. Enabling the existing action exposed a second failure at **Best / owner-return**. The Worker restored the question body in the public position after “Which day?”.

The [Source client](../../apps/worker/src/source/comments.js) keeps the owner’s Unpin button. If a hidden question is present and both reads cover the original, complete Best page, it takes the staff order and display fields together. Permalinks, pending sorts and later pages keep their existing handling. The public count still controls the invitation text. The [existing D1 query](../../packages/database/src/comments.ts) and staff permissions needed no changes.

## Reproduce

Follow the [reference instructions](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused comparison](../../packages/parity/README.md#hide-and-restore-a-pinned-question-on-source). Each publication supplies its own URLs, IDs and timestamps. To reproduce the first failure, run the new browser case with the Worker built at `4f92d51` in an isolated copy. To reproduce the second, apply only the change to the pin action in the owner menu and rebuild.

For adjacent coverage use the [five groups](G15d-view-on-post.md#reproduce) and this sixth group with the pinned client. Run Ghost first for each group.

```powershell
pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts test/hidden-questions.test.ts test/pin-question.test.ts --reporter=verbose
```

Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [offline preview warm-up and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Changing a pin while hidden

The [Ghost menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L39-L98) enables Pin comment on a hidden top-level question without a pin. The Worker still disables that command. The current check compares the enabled Unpin controls but never changes the pin while hidden.

Next, use this discussion in Best and unpin the older question while hidden. Reopen the article, pin it again while hidden, then show it and reload. Compare the staff and public positions, labels, controls, writes, reads, replies, report and both posting permissions at both widths. This source finding needs a separate paired run.

## Review and checks

Independent code review prompted two stronger checks. The owner’s byline button must be enabled. A denied change must attempt to reverse the stored pin even while the public value is false. Reinspection found no remaining issue in scope.

Independent visual review compared all 54 matched scenes across 162 captures. The labels, order, placeholders, counts, links and replies agreed. In `menu-pinned-390`, `menu-hide-390` and `menu-show-390`, both Ghost menus clip at the right edge. The Worker shifts its menu left, covering more of the reply. The labels remain readable. The packaged client omits Copy link on published questions. All three omit it while hidden. The captures do not establish keyboard focus appearance.

Independent inventory review matched six Comments UI operations and six Ghost operations to 12 distinct pinned paths. Eleven are ports. The same-origin staff request replaces the Admin frame message. Removing the #196 entries reproduced the previous manifest exactly. Both groups remain in progress.

- Both Ghost builds and the Worker passed with the stronger checks. Pinned Ghost and the Worker each detected 22 deliberate changes. At each width the test reversed three orders, altered three label counts and changed the pin on four staff responses and one subscriber detail. Both restored runs passed the new case and [#195](G15d-pin-question.md).
- Across 42 files, all 104 shared cases passed on each site and all eight additional Worker cases passed. In the first Ghost group containing [Source moderation](../../packages/parity/test/source-moderation.test.ts), a subscriber sign-in redirect returned `success=false` before the reply moderation case began. That case passed on an unchanged isolated retry. The observations on [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [the late Best page](G15d-pending-sort.md#late-page-decision) and [the unsaved edit](G15d-reply-draft.md#draft-loss-decision) still need maintainer decisions.
- The reference pin, startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The Ghost client build warned about pnpm settings, the supported Node range for i18next-parser and Vite configuration. Vite warned about large Worker chunks.
- All 25 content observations, 193 database tests and 130 Worker tests passed. Preview passed with the warm-up allowance, at the default timeout and in the serial suite. Inventory and repeat manifest generation verified 10,202 paths in 69 groups. Six decisions remain pending. All 326 migration tests passed. The release audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,117 operations and 124 files, reusing the pin comparison file for #196.

Multiple pins, other discussion orders, concurrent moderation, failed detail reads, paginated staff discussions, hosted cache behavior and notifications remain separate. No new exception. [Release readiness](../sessions/phase-9.md) remains blocked.
