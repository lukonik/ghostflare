# Guest actions in a focused discussion

[Phase 8.5 · #160](https://github.com/lukonik/ghostflare/issues/160) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15, 17 and 21 · Requires #31, #32, #36, #132 and #158.

**Reply, Like and Dislike now open an invitation over the discussion.** Choosing **Sign in** passes the selected answer’s address to Portal. Closing the invitation leaves the thread in place. This comparison ends at the sign-in form.

## What changed

The [previous Worker](https://github.com/lukonik/ghostflare/blob/29d5b6d/apps/worker/src/source/comments.js#L608) exposed its hidden inline invitation and focused **Sign up now**. On all six original visits, **Sign in** omitted the answer address. This reproduced the [Reply difference in #158](G15d-deep-replies.md#guest-reply) and established the same result for both voting buttons.

Ghost’s [Reply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/reply-button.tsx#L14), [Like and Dislike](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/like-button.tsx#L21) pass the selected comment ID to the [popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/popups/cta-popup.tsx#L16). The [sign-in handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx#L29) replaces the live article fragment with the answer’s permalink and encodes the full URL in the sign-in fragment.

The [Worker discussion](../../apps/worker/src/source/comments.js) shares the invitation text and buttons between the [popup and inline prompt](../../apps/worker/src/source/comments.css). For guest actions under **All members**, the popup supplies the selected answer. [Source](../../apps/worker/src/source/source.js) preserves the fragment when opening [Portal](../../apps/worker/src/members/portal.tsx). Portal recognizes the sign-in screen without navigating to the encoded address. The shared action handler also serves ordinary threads. The action comparisons here cover the focused thread.

## Browser comparison

The [shared test](../../packages/parity/test/deep-replies.test.ts) follows the [pinned redirect tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/reply-signin-redirect.test.ts#L4) with a public Source article, two synthetic subscribers, one question and six successive replies. A signed-out reader starts on the plain article for each action. The packaged and pinned source builds of Comments UI 1.6.0 ran on Ghost 6.85.0 with SQLite before the Worker on local D1. Chrome used 1280 × 800 and 390 × 844.

| Step | Expected and observed on all three clients |
| --- | --- |
| Follow Read more replies | The desktop address points to reply 5 and shows replies 4–6. The phone address points to reply 4 and shows replies 3–6. Both show seven comments. |
| Choose Reply, Like or Dislike on reply 6 | The guest sees “Join the discussion”, the publication name, “Sign up now”, “Already a member?” and “Sign in”. Focus stays on the chosen action. The thread, position, links and address stay in place without a reply editor or highlight. |
| Press Escape | The invitation disappears. Focus stays on the action. |
| Reopen and click the close icon | The invitation disappears. Focus returns to the page body. |
| Reopen and choose Sign in | Portal shows Email and Continue. The address includes the encoded article URL with reply 6’s fragment. |
| Change the selected reply by keyboard | Open Reply on reply 6, press Shift+Tab four times and press Enter on reply 5’s Reply. Sign in now carries reply 5’s address. |
| Choose Sign in above the full discussion | Portal opens at `#/portal/signin` without a redirect. |

The tests use each publication’s own IDs and URLs. The browser issued no comment writes. The questioner read back all seven published messages, authors and reply relationships. The staff read found zero likes and dislikes on every message. Only staff can see the dislike totals.

## Independent review

Code review identified a stale destination when a second keyboard action selected a different answer behind the open popup. Both Ghost builds [replace the selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L925). The first Worker correction retained reply 6 in both viewports. Replacing the existing popup on each activation corrected the link. The shared test now covers that sequence. Follow-up review found no remaining blocker for these paths.

Visual review compared 30 captures across the three clients, both widths and five states. The 500px desktop card starts 32px from the top. The phone panel fills the screen. The text, controls and close icon matched. Escape left an outline on Reply and clicking the close icon left no visible outline. On desktop the Worker discussion and footer appeared about one pixel higher after dismissal. Compare `worker-escape-1280.png` and `worker-close-1280.png` with the corresponding `ghost` captures. The reviewer rechecked the refreshed captures after the keyboard fix.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [deep reply commands](../../packages/parity/README.md#follow-deep-replies). To reproduce the original failure, build a separate export of 29d5b6d with only the updated comparison. The original Worker has no popup heading. The [guest checks](../../packages/parity/README.md#guest-actions-in-a-focused-thread) change only observed destinations in changed mode. The pinned client and Worker each detected eight incorrect destinations, two incorrect continuation links and four misplaced highlights.

For the adjacent runs use the [27 files from #159](G15d-direct-reply.md#reproduce) plus `test/discussion-prompts.test.ts` and `test/member-portal.test.ts`. Run with the pinned client and the same Worker build in four groups. Keep `comments-api` and `comments-browser` in the same serial group. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The restored comparisons passed 57 shared cases per site across 30 files. The Worker passed four additional cases covering deletion focus, repeated navigation during a pending read, stale Portal controls and the extended newsletter directory. The [late Best page](G15d-pending-sort.md#late-page-decision) still has separate expected results. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal) also remains open.

The reference pin, startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. Unconfigured preview took 2.755 seconds during warmup and 2.729 seconds with the default timeout. Warnings concerned pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks.

All 246 migration checks passed. Independent inventory review verified 10,202 paths in 69 groups with no missing or duplicate paths. Removing the seven new operations and other #160 records in memory recovered the previous manifest. Repeated generation preserved the updated manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 772 operations and 112 comparison files. Six classification decisions remain open.

## Limits

Ghost overlays Portal on the article. The Worker opens its [existing standalone page](G15d-discussion-prompts.md) at `/members/portal/`. The Worker keeps the destination in the URL but does not yet send it with a sign-in link. Completion of authentication, returning to the answer, Portal layout, sign-up from the popup, full keyboard order and other browsers remain open. The Worker handles backdrop dismissal on mouse down by inspection. The tests exercise the icon and Escape. The [Ghost transition](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/popups/generic-popup.tsx#L35) is animated and the Worker opens and closes immediately.

### Paid-only actions

Under **Paid-members only**, the same Ghost buttons open the prompt for guests and free members. The [pinned tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/cta.test.ts#L45) and [#132](G15d-discussion-prompts.md) describe the generic invitation. The Worker still reveals the inline invitation for these actions. Check the focused view separately for both identities, including the free member’s upgrade destination without a payment provider. This is a source finding pending browser comparison.
