# Moderating a Source answer by keyboard

[Phase 8.5 · #205](https://github.com/lukonik/ghostflare/issues/205) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #132, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #194, #195, #196, #197, #198, #199, #200, #201, #202, #203 and #204.

**An owner can hide and restore the answer entirely by keyboard on both sites.** After Escape, one Shift+Tab returns to the ellipsis. The Worker names the trigger **More actions** and keeps all labels inside the phone viewport. Both Ghost clients leave the trigger unnamed and cut off parts of the labels. These differences need a [maintainer decision](#accessibility-decision).

## What the owner can reach

[Batch 159](https://github.com/lukonik/ghostflare/blob/1168683826bf5e5c9d18db402c92bc193c290c8c/migration/sessions/phase-8.5.md#resume) assigned [this comparison](G15d-question-first.md#keyboard-access-to-the-moderation-menu). The earlier phone test pressed Enter on a located button. It did not show whether Tab could reach the button.

We used a fresh public Source article at 1280 × 800 and another at 390 × 844 under **All members**. Two free subscribers posted the question “Which pier?” and its only direct answer “The east pier.” The owner shared the questioner’s synthetic address and signed in only to Admin. Sign-in mail stayed local. We ran the packaged and source-built clients on local Ghost 6.85.0 with SQLite before the Worker with local D1.

The [keyboard check](../../packages/parity/moderation-keyboard.ts) presses keys on the page. It uses neither a click nor a focus call to position the owner. These are the stops from the answer timestamp onward in Chrome. The earlier site navigation is outside the comparison.

| Step | Published answer | Hidden answer |
| --- | --- | --- |
| Tab from the timestamp | Like → Dislike → Reply → ellipsis | Ellipsis |
| Enter on the ellipsis | Menu opens with focus still on the trigger | Same |
| Tab through the menu | Copy link → View in admin → Hide comment | View in admin → Show comment |
| Escape on the last button | Menu closes. Focus falls to the document body. | Same |
| Shift+Tab and Enter | Same trigger, then the same menu | Same |
| Tab to the last button and press Enter | Answer dims and shows **Hidden for members** | Original answer returns at full opacity |
| After the update | Menu closed, document body active | Same |

Only the packaged client omits **Copy link** on a published answer, as in the [author menu](G15d-saved-comment.md). All three menus linked to the answer’s own Admin address. None offered Pin. The owner could restore the answer in the original tab.

The test checks the focused document, its active element and the browser’s `:focus-visible` match on each keyboard stop. The active document is the discussion frame on Ghost and the page on the Worker. This verifies browser focus and role/name lookup. It cannot establish whether a focus ring is easy to see or what a screen reader actually speaks.

## Accessibility decision

| Observation | Both Ghost clients | Worker |
| --- | --- | --- |
| Trigger name | Empty | More actions |
| `aria-expanded` before opening, while open and after closing | Absent throughout | false → true → false |
| Labels at 1280 pixels | All fit | All fit |
| Published answer at 390 pixels | View in admin and Hide comment extend beyond the frame | All fit |
| Hidden answer at 390 pixels | Show comment extends beyond the frame | All fit |

The check measures the horizontal bounds of text ranges in the document that owns the menu, both on opening and after tabbing to the last action. The Ghost frame was 341 CSS pixels wide on the phone. Hide ended near 354 and Show near 347. The Worker placed the menu farther left. The full action names remained available to browser role queries even when the text was clipped.

Ghost’s [trigger](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/more-button.tsx#L11-L35) contains only an icon. The [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx#L18-L61) asks the [positioning hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/hooks.ts#L106-L161) to adjust for bottom overflow. The [frame](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/iframe.tsx#L42-L52) forwards key events for Escape. The [Worker menu](../../apps/worker/src/source/comments.js#L837) listens on the document and also adjusts horizontally.

**Decision requested.** Retain the Worker’s accessible name, expanded state and horizontal adjustment as an explicit difference, or specify the required behavior for these controls. Reproducing Ghost’s omissions would remove the trigger’s description and state and obscure part of each moderation command on the phone. This batch preserves the usable controls. It grants no exception. Recheck both widths and actual spoken output before declaring accessibility parity.

## Requests and fresh visits

The [shared scenario](../../packages/parity/test/hidden-only-answer.test.ts) checks the same answer ID, original HTML, times and parent throughout. Opening, tabbing, dismissing and reopening caused no discussion or Admin requests. Enter on Hide sent one Admin PUT for the answer with status `hidden`. Enter on Show sent one PUT with `published` and then a GET for the same answer. All returned 200. Each write named the post discussion, the parent’s replies and the answer detail in the invalidation header. Local reads and headers do not prove distributed eviction.

| Fresh visit | Published count | Owner | Guest, questioner and answering subscriber |
| --- | --- | --- | --- |
| Before Hide | 2 | Both messages and Best | Both messages and Best |
| After Hide | 1 | Question and dimmed answer, no Best | Question alone, no placeholder or answer link |
| After Show | 2 | Both original messages and Best | Both original messages and Best |

The public detail returned null HTML while hidden, even to the answer’s author. The member-facing list, article and reader rows withheld the hidden text. Both subscribers kept their editors, free status, `can_comment: true` and `commenting.disabled: false`. The two original posts exercised writing. Neither subscriber posted again. The staff-only owner still saw the invitation to join the discussion.

See the pinned [staff controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L37-L117), [actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L257), [staff requests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/admin-auth/message-handler.js#L18-L51), [public redaction](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L140-L152) and [moderation test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L235-L299).

## Reproduce

Use the [reference pin, smoke check and shutdown](../../docs/reference.md), [workspace commands](../../docs/workspace.md) and [keyboard comparison](../../packages/parity/README.md#moderate-an-answer-by-keyboard). Each publication supplies its own origin, IDs and timestamps. Select the keyboard case on packaged Ghost. On pinned Ghost and then the Worker, run that case in changed mode, followed by the entire file in normal mode to include [answer first](G15d-hidden-only-answer.md) and [question first](G15d-question-first.md).

Use the pinned bundle for the [first five adjacent groups](G15d-view-on-post.md#reproduce) and [last two groups](G15d-return-last-reply.md#reproduce). Run Ghost before the Worker for each comparison. Run the [content, database, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [serial Worker tests](G05f-read-more.md#worker-preview-startup).

## Review and verification

On pinned Ghost and the Worker the keyboard test detected ten deliberate differences per width. For each action the test changed which text appeared clipped and reversed the focus result after Escape and activation. It also changed the public count, added a guest placeholder, exposed the hidden body in a copy of its author’s detail and changed the restored staff status. These changes affected observations only. The packaged keyboard case passed, and both sites passed the restored keyboard case and both earlier restoration orders.

Independent code review found no blocking issue. Independent inventory review verified ten operations on ten pinned paths across Comments UI and Ghost. Eight are ports. Native keyboard handling replaces frame event forwarding and same-origin requests replace the staff message handler. Removing the new records recovered the previous manifest. Repeat generation covered 10,202 paths in 69 groups with six decisions pending. All 344 migration tests passed. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,227 operations and 125 comparison files.

### Visual review

Independent review compared 44 scenes across 132 fresh captures in `packages/parity/test-results/moderation-keyboard/`. Match the `packaged`, `ghost` and `worker` prefixes by viewer, step and width.

- The ellipsis has a dark outline in the trigger and open captures. The last command has an outline in the action captures. The Ghost phone frame clips the outline along with the text in `hide-action-390` and `show-action-390`. No outline is visible in the Escape captures.
- The Worker and both Ghost clients show the same messages, order, bylines and counts. The Worker scroll position differs during the Show sequence at both widths. Those captures do not establish matching vertical placement. The Worker footer starts lower in the otherwise aligned `hide-escape-1280` and `author-answer-hidden-1280` scenes.

### Checks and retries

The pin, reference startup, smoke check and shutdown passed. Both frozen installs and builds, typecheck, lint and formatting passed. The pinned client toolchain warned about pnpm settings, the Node range for i18next-parser and Vite configuration. Vite reported large Worker chunks. All 25 content comparisons and 194 database tests passed.

Three adjacent Ghost comparisons needed retries. The [first reply](../../packages/parity/reply-comparison.ts#L330) timed out waiting for the count on reload. The [saved comment](../../packages/parity/test/saved-comment.test.ts#L202) timed out looking for Copy link after Back on the phone. Both passed unchanged when selected individually. Review traced the second timeout to the same step as the [earlier failure](G15d-admin-panel.md#verification-and-limits). The cause remains unconfirmed.

The [hidden pin](../../packages/parity/test/pin-question.test.ts#L28) exceeded 90 seconds twice while other comparisons ran. The second attempt left a disposable publication running after 64 of 74 captures. We removed that project and its volume. As in the [previous comparison](G15d-hidden-only-answer.md#verification), the unchanged case passed on its own after [escalation](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff). It took 65 seconds on Ghost and 22 seconds on the Worker. Both refreshed all 74 captures. Ghost removed the publication on exit.

Across 43 files, 114 shared cases passed on each site over these attempts. Eight additional cases passed on the Worker. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [unsaved edit](G15d-reply-draft.md#draft-loss-decision) still need maintainer decisions.

The [unconfigured Worker preview](../../apps/worker/test/worker.test.ts) exceeded the diagnostic 20 seconds without an explicit compile cache. With the [documented cache](G05f-read-more.md#worker-preview-startup), `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`, the diagnostic passed. Two standalone attempts still exceeded the five-second default. The serial suite passed all 130 tests at the default timeout, including the preview in 2.024 seconds. An independent standalone retry passed in 1.723 seconds. Both returned 200 for the homepage and 503 for unconfigured Admin setup. The timeout logs do not identify the slow step. No assertion or timeout changed in the repository.

## Hiding earlier comments during suspension

The [reported answer comparison](G15d-reported-answer.md) checked **Hide all previous comments** and then cancelled. It confirmed a second suspension with the box clear. The [API test](../../packages/parity/test/comments-api.test.ts#L340) exercised bulk hiding separately. Neither establishes what happens when the owner confirms the checked option from a reported answer in Admin.

The pinned [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/disable-commenting-dialog.tsx#L27-L69) passes the choice to the [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-menu.tsx#L39-L54). The [member service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js#L787-L830) selects that member’s published comments for hiding. Enabling commenting updates permission separately.

For [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), repeat the [Admin sequence](../../packages/parity/test/reported-answer.test.ts) with the option checked through confirmation. Give the answer’s author one earlier published comment on a second public article. Compare both articles before suspension, after suspension and after enabling commenting. Check the request, recorded reason, staff rows, original report, placeholder for the visible response, reader visibility and both subscribers’ permissions. Keep expiry, live changes in an already open article, failed writes and notifications separate.

[Release readiness](../sessions/phase-9.md) remains blocked.
