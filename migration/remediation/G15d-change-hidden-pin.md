# Change the pin on a hidden Source question

[Phase 8.5 · #197](https://github.com/lukonik/ghostflare/issues/197) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #195 and #196.

[Batch 151](https://github.com/lukonik/ghostflare/blob/c4e210d918d052e5b308c9e2051a6e257b1fa63d/migration/sessions/phase-8.5.md#resume) assigned the [hidden pin actions](G15d-hidden-pin.md#changing-a-pin-while-hidden). The [browser comparison](../../packages/parity/test/pin-question.test.ts) runs on a public Source article under **All members**. The owner signs in only to Admin. One free subscriber uses the same synthetic address in a separate session. All sign-in mail stays local.

Ferry Passenger asks “Which pier?”. Harbor Reader answers with two links. Ferry Passenger replies “Thank you.” and reports the answer once. Harbor Reader then asks “Which day?”. Both questions have zero votes and distinct creation times. **Best** puts the newer question first until the older one is pinned.

## Expected and observed

The packaged client and the client built from pinned Ghost 6.85.0 agreed at 1280 × 800 and 390 × 844. The corrected Worker matched the following results. The owner clicked on desktop and used Enter on the phone.

| Action | Owner’s view of “Which pier?” | Guest and both subscribers on fresh visits | Count |
| --- | --- | --- | --- |
| Open the article | Second, no pin | Second, no pin | 4 |
| Pin comment | First, with an Unpin button | First with a static Pinned label | 4 |
| Hide comment | First, dimmed with the button and **Hidden for members** | Placeholder second, without a label or timestamp link | 3 |
| Unpin while hidden | Second, still dimmed, no pin | Same placeholder second | 3 |
| Reopen the plain article | Second, menu offers **Pin comment** and **Show comment** | Same placeholder second | 3 |
| Pin while hidden | First, still dimmed, with Unpin available again | Same placeholder second | 3 |
| Show comment and reload | First at full opacity, with Unpin available | First with body, timestamp and Pinned label | 4 |

Only the hidden question dimmed to 30% opacity for staff. Both replies stayed visible in their original relationship. The two links named “the route” still pointed to `/maps/` and `/updates/`. While hidden, the menu kept **View in admin** for the same question and omitted **Copy link**.

## Requests and permissions

- The owner’s plain visits and reload each made one role check and one staff discussion read. Each of the three pin changes sent one Admin PUT containing only the question ID and new pin boolean inside `comments`. Each returned 200 with the original ID and body, the requested pin and the existing status. Two matching staff reads followed each pin change. Both returned the complete discussion in Best order on page one at limit 20, including both replies.
- Hide sent one PUT. Show sent one PUT and one detail GET. Both status changes preserved the current pin. Every successful moderation write identified the public discussion and question detail for invalidation.
- The guest and both subscribers received 403 when attempting to reverse the saved pin. While the question was hidden, they also received 403 for Show and for the staff discussion. Their public list and detail returned null HTML and a false pin. The hidden text stayed out of the article HTML, public responses and rendered discussion.
- The report and reporter stayed unchanged. The report queue reflected the parent’s current status and staff pin. Both free subscribers retained their editor and posting permission. The owner and guest had no member editor.

## Source and correction

The pinned [staff menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L39-L98) permits pinning a hidden top-level comment. The [actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L260-L292) refresh the current order. The [moderation service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L639-L678) clears or sets the pin independently of visibility. The [query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L149-L158) and [public output](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L88-L98) keep the hidden pin private. Ghost’s [placeholder test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1359-L1387) checks public ordering under Oldest.

The [original Worker](https://github.com/lukonik/ghostflare/blob/c4e210d918d052e5b308c9e2051a6e257b1fa63d/apps/worker/src/source/comments.js#L1357-L1365) passed Unpin but failed **Enabled / repinned-hidden** on the owner’s return. The menu displayed a disabled Pin command. The [Source client](../../apps/worker/src/source/comments.js) now attaches the existing action to both states of the staff menu on a non-deleted top-level question. Replies have no pin action. Every menu entry now has a handler, so the unused disabled fallback was removed. The [staff API](../../apps/worker/src/comments/index.ts) and [D1 implementation](../../packages/database/src/comments.ts) needed no change.

## Reproduce

Follow the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused comparison](../../packages/parity/README.md#change-the-pin-on-a-hidden-source-question). Use each publication’s own IDs, addresses and timestamps. To reproduce the failure, use the new test with a Worker built from `c4e210d` in an isolated checkout.

For the adjacent comparisons, use the pinned bundle with the [six groups](G15d-hidden-pin.md#reproduce), Ghost first in each group. Use the [database, inventory, manifest, content and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview warm-up and serial Worker suite](G05f-read-more.md#worker-preview-startup).

## Two published pins

Ghost’s [staff ordering test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L443-L475) and [public ordering test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/comments.test.js#L1243-L1279) put the most recently pinned question first. A [repeated pin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L250-L264) keeps its original timestamp. The comparisons through #197 use one pin at a time.

Next compare two published pins in Best. Pin the newer question first, then the older question at a distinct time. Repeat the newer question’s pin through the Admin API and reload. Check whether the older question stays first. Unpin the older question, then the remaining one. Verify both labels, staff controls, fresh readers, replies, links, requests, report and permissions at both widths. The paired result remains open.

## Review and checks

Independent code review verified the staff condition, menu handlers and existing assertions. It found no blocking issue. The pin PUT checks cover the question ID, pin, status and body. The two subsequent staff reads and fresh public views check both replies.

Independent visual review covered 74 matched scenes across 222 captures, including 35 distinct triplets after exact duplicate removal. Order, visibility and controls agreed. In `menu-show-390`, the pinned Ghost menu clips at the right edge while the Worker shifts it left. In `menu-hide-1280`, packaged Ghost omits Copy link. The pin icons differ slightly in `menu-repinned-hidden-1280`, with small vertical offsets in some views. The captures do not establish keyboard focus appearance or the result of following the Admin link.

Pinned Ghost and the Worker each detected 34 deliberate changes. At each width the comparison reversed five orders, changed five label counts and flipped a pin on six staff responses and one subscriber detail. Both restored runs passed all three pin cases.

Across 42 files, all 105 shared cases passed on each site and eight additional cases passed on the Worker. The first Ghost run of the [saved comment comparison](../../packages/parity/test/saved-comment.test.ts#L202) timed out after ten seconds waiting for Copy link after Back. The unchanged file passed on an isolated retry. The comparisons retain the open decisions on [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [the late Best page](G15d-pending-sort.md#late-page-decision) and [the unsaved edit](G15d-reply-draft.md#draft-loss-decision).

Independent inventory review verified 12 distinct source paths across the Comments UI and Ghost groups. Eleven operations are ports. A same-origin staff request replaces the Admin frame message. Removing the #197 entries reproduced the previous manifest exactly. Both groups remain in progress.

The reference pin, startup, smoke check and shutdown passed. Both frozen installs and builds, typecheck, lint and formatting passed. The Ghost client build warned about pnpm settings, the supported Node range for i18next-parser and Vite configuration. Vite warned about large Worker chunks.

All 25 content comparisons, 193 database tests, 130 Worker tests and 328 migration tests passed. The preview passed after warm-up at the default timeout and in the serial suite. Inventory and repeat manifest generation verified 10,202 paths in 69 groups with six decisions pending. The audit retains 37 original scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,129 operations and 124 files. This comparison reuses the file from #195.

Other orders, multiple pins, paginated staff discussions, simultaneous changes, failed reads, hosted cache behavior and notifications remain separate. No new exception. [Release readiness](../sessions/phase-9.md) remains blocked.
