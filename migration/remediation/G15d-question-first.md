# Restoring a hidden question before its only answer

[Phase 8.5 · #204](https://github.com/lukonik/ghostflare/issues/204) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #132, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #194, #195, #196, #197, #198, #199, #200, #201, #202 and #203.

**The owner can restore the question and then its answer without reloading between actions.** The first Show returns a question with no replies. The following staff read includes the hidden answer. The Worker previously included it in the edit response too.

## Expected and observed

[Batch 158](https://github.com/lukonik/ghostflare/blob/e91ecd25387ac111f5c5b68a4f915a556ffbac04/migration/sessions/phase-8.5.md#resume) assigned the [reverse order](G15d-hidden-only-answer.md#restoring-the-question-first). On a fresh public Source article under **All members**, Ferry Passenger asked “Which pier?” and Harbor Reader replied “The east pier.” Both were free subscribers. The owner used the questioner’s synthetic address and signed in only to Admin. Sign-in mail stayed local.

The [browser comparison](../../packages/parity/test/hidden-only-answer.test.ts) ran with the packaged and source-built Comments UI on Ghost 6.85.0 with SQLite before the Worker with local D1. At 1280 × 800 the owner clicked the action. At 390 × 844 the owner pressed Enter on the action. Both Ghost clients and the corrected Worker agreed on these results.

| Step | Published count | Owner on Source | Guest and both subscribers on a fresh visit |
| --- | --- | --- | --- |
| Open the article | 2 | Question above answer, Best visible | Both messages and Best |
| Hide the question | 1 | Dimmed question above answer | Blank avatar and “This comment has been hidden.” above answer |
| Hide the answer and reload the plain article | 0 | Two dimmed messages, each with a menu | No rows, placeholder, bylines or timestamp links |
| Show the question | 1 | Question above the dimmed answer, with Show still available on the answer | Question alone, no placeholder or link for the answer |
| Show the answer and reload | 2 | Both original messages and Best | Both bylines, links, messages and Best in their original order |

The owner checked each live change and each fresh visit. A second staff tab checked the two one-comment states. The original tab reloaded at zero and again after both messages returned. Dimmed bodies had 30% opacity and **Hidden for members**. Their menus linked to the correct Admin comment. Only the question offered Pin. At zero, guests and staff saw “Start the conversation” and the subscribers’ editors used the same prompt. At one and two all four saw “Join the discussion.”

## The two Show requests

Each Show sent one Admin PUT with the selected ID and `published`, then a GET for the same ID. Each returned 200. The table gives the response for the selected message. The two counts are `replies` and `direct_replies`.

| Selected message | PUT reply list and counts | Staff GET reply list and counts |
| --- | --- | --- |
| Question while the answer is hidden | Empty, 0 and 0 | One hidden answer with its original HTML, 1 and 1 |
| Answer under the restored question | Empty, 0 and 0 | Empty, 0 and 0 |

The PUT retained staff member fields and like totals. The detail also returned dislike and report totals. Each Hide sent only one PUT. For all four writes the invalidation header named the discussion and selected detail. The answer writes also named the question’s replies. Local fresh reads and the header alone cannot establish distributed eviction.

All four browsers fetched the published count and first public page in Best order. Only the owner also read the staff role and full discussion. After each change the three readers checked both public details. Hidden HTML was null even for the author. The article, public responses and rendered reader rows withheld hidden text. Public results omitted both email addresses, report counts and staff posting controls. At zero the staff list and both restoration attempts returned 403 for each reader. Both subscribers retained their editors, free status, `can_comment: true` and `commenting.disabled: false`. The original two messages exercised posting. No further reply was sent.

## Cause and correction

Ghost’s [moderation controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-controller.js#L94-L111) passes the edit options through [the service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L638-L685). The [staff detail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-controller.js#L163-L174) sets `isAdmin`. The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L236-L325) selects reply paths with this flag and uses it for [both counts](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L382-L421). The [output mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L88-L151) handles public redaction separately. See the [Admin detail test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js#L1307-L1322) and [moderation controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L235-L299).

At [e91ecd2](https://github.com/lukonik/ghostflare/commit/e91ecd25387ac111f5c5b68a4f915a556ffbac04), the Worker returned the hidden answer with both counts at one on the question PUT. The [D1 regression test](../../packages/database/test/comments.test.ts) failed on the same result. The [repository](../../packages/database/src/comments.ts) now selects public reply paths and counts for the moderation result inside the existing write batch. Staff fields, authorization, staff GETs, list queries and public redaction keep their existing rules. A hidden ancestor can still belong to a path to a visible descendant.

The [Ghost Show action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L214-L257) replaces the question with the result of the GET. The [Worker](../../apps/worker/src/source/comments.js) refreshes the selected fields and keeps the existing descendants. The extra reply in the PUT affected API clients even though the menu worked. The correction required no client change.

## Reproduce

Follow the [reference setup, smoke check and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#restore-the-question-before-its-only-answer). The comparison uses the IDs, timestamps and origin of each publication. To reproduce the defect in a disposable copy, run the revised tests with just `packages/database/src/comments.ts` from e91ecd2 and rebuild. Expect the question PUT to include the hidden answer and both counts to be one. Restore the corrected repository and rebuild before the passing run.

Use the pinned bundle for the [first five adjacent groups](G15d-view-on-post.md#reproduce) and [remaining groups](G15d-return-last-reply.md#reproduce), Ghost before the Worker. The focused file also runs [answer first](G15d-hidden-only-answer.md). Use the [content, database, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Comparison checks and review

Pinned Ghost and the corrected Worker each detected nine deliberate changes per width for question first. The checks dropped a staff row, reversed the empty invitation, exposed hidden answer text to its author, changed both Show detail statuses, kept the count at zero, added a guest placeholder, inserted the hidden answer into the PUT and removed it from the GET. Changing copies of observations left the publications intact. Both sites also detected the 14 earlier answer-first changes. Both restored orders passed.

Independent code review confirmed that moderation keeps staff fields and changes only reply selection and totals. Independent inventory review verified ten operations on ten pinned paths across Comments UI and Ghost. Nine are ports. Same-origin requests replace the frame handler. The two orders share the existing file. Removing the #204 additions recovered the earlier manifest. Repeat generation accounted for 10,202 paths across 69 groups with six pending decisions. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,217 operations and 125 comparison files.

### Visual review

Independent review compared 56 matched scenes across 168 captures under `packages/parity/test-results/question-first/`. Each scene has `packaged`, `ghost` and `worker` versions. The order, visibility, placeholder, count and invitation agreed at both widths. The following differences remain open.

- At 390 pixels both Ghost clients clip the right edge of the menu, including part of **Show comment** in `menu-restored-390`. The Worker shifts the menu left. The placement also differs in `menu-question-hidden`, `menu-both-hidden` and `menu-question-shown`.
- In `author-both-hidden-1280` and `guest-question-shown-1280`, the Worker’s social links and footer sit about 48 pixels lower despite matching article and discussion positions.
- On the two published messages before Hide, only the packaged client omits **Copy link**. See the [client comparison](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu).

### Verification

The pin, reference startup, smoke check and shutdown passed. Both frozen installs and builds, typecheck, lint and formatting passed. The pinned client toolchain warned about pnpm settings, the supported Node range for i18next-parser and Vite configuration. Vite reported large Worker chunks. All 25 content comparisons, 194 database tests, 130 Worker tests and 342 migration tests passed. After warm-up the unconfigured preview passed at the default timeout both separately and in the serial suite.

On Ghost the [hidden response visit](../../packages/parity/test/source-moderation.test.ts#L253) timed out waiting for a fresh reader view to show three messages. The last observation contained no rows. The unchanged case passed separately in 72 seconds. The cause remains uncertain.

The first Worker run of the 12-file group reported 19 passes but exited with an unhandled Playwright rejection. The [shared request handler](../../packages/parity/member-helpers.ts#L153) reported “Route is already handled!” Vitest named [subscriber sorting](../../packages/parity/test/comment-sorting.test.ts) as the last active case. The [earlier comparison](G15d-sort-hidden-pin.md) recorded the same symptom. Independent review traced the sorting case to public reads and found no moderation write. The log did not identify the affected request.

The unchanged 12-file Worker group passed all 19 cases on a clean rerun. Across 43 files, 113 shared cases passed on each site and eight more passed on the Worker. These totals include comparisons that record the different outcomes for [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [a late Best page](G15d-pending-sort.md#late-page-decision) and [an unsaved edit](G15d-reply-draft.md#draft-loss-decision). Those decisions remain with the maintainer.

## Keyboard access to the moderation menu

[More on Ghost](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/more-button.tsx#L12-L36) opens a [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx#L13-L73) that checks vertical space and listens for Escape. The [Worker](../../apps/worker/src/source/comments.js) also shifts the menu horizontally and labels the trigger “More actions”. The phone captures show different placement. Pressing Enter on a located action does not establish how a keyboard user reaches it or where focus goes afterward.

For the [G15d keyboard and mobile checks](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), use this public article and the owner signed in only to Admin. Compare the published and hidden answer menus at both widths. Reach the trigger and actions with Tab, inspect accessible names and expanded state, dismiss with Escape, reopen and activate Hide and Show. Compare focus, label clipping, requests, reader visibility and both posting permissions. Preserve usable labels and leave any decision about reproducing a clipped or unnamed control to the maintainer. Browser accessibility data alone cannot establish spoken output.

Direct links, additional replies, reports, concurrent changes, failed reads, other moderation and notifications remain separate. No new exception. [Release readiness](../sessions/phase-9.md) remains blocked.
