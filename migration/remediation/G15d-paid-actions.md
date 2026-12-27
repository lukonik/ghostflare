# Paid-only invitations in a focused discussion

[Phase 8.5 · #161](https://github.com/lukonik/ghostflare/issues/161) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15, 17 and 21 · Requires #31, #32, #36, #132, #158 and #160.

## Comparison

The [shared browser test](../../packages/parity/test/deep-replies.test.ts) follows the [pinned invitation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/cta.test.ts#L45) and [sign-in tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/reply-signin-redirect.test.ts#L5). On a public Source article two synthetic free subscribers alternate one question and six successive answers under **All members**. The Owner saves and rereads **Paid-members only** for comments. Article access stays public. There is no payment provider.

Chrome visits the article separately for each action as a guest and as the subscriber who wrote reply 5. Both local Comments UI 1.6.0 builds on Ghost 6.85.0 with SQLite ran before the built Worker with local D1. Each client had 12 visits across 1280 × 800 and 390 × 844.

| Step | Ghost and corrected Worker |
| --- | --- |
| Follow Read more replies | The desktop address points to reply 5 and the thread shows replies 4–6. The phone points to reply 4 and shows replies 3–6. Both show seven comments. |
| Choose Reply, Like or Dislike on reply 6 | “Join the discussion” and “Become a paid member of Ferry journal to start commenting.” appear over the thread. The selected action keeps focus. There is no editor or highlight. The address, messages, navigation controls and discussion position stay in place. |
| Press Escape, reopen, then use the close icon | Escape leaves focus on the action. Clicking the close icon leaves focus on the page body. The inline invitation stays hidden. |
| Reopen as a guest | **Sign up now**, “Already a member?” and **Sign in** appear. The heading weight is 600 and the invitation content is 235px tall. Sign in opens Email and Continue. The redirect contains the full article address with reply 6’s fragment. |
| Reopen as a free member | Only **Upgrade now** appears. The heading weight is 700 and the content is 212.5px tall. The destination is `#/portal/account/plans` without a redirect. Portal shows “Choose a plan” and “Sorry, no paid plans are available.” |

The checks use each site’s own article URL and comment IDs. No visit sent a comment write. The questioner reread all seven messages with the original authors, text, publication status and reply relationships. Staff found zero likes and dislikes on each message. The guest remained signed out and the subscriber remained free.

## Worker correction

The [earlier Worker](https://github.com/lukonik/ghostflare/blob/dec25df/apps/worker/src/source/comments.js#L617) failed both paid-only cases waiting for the popup heading. A temporary diagnostic checked all 12 visits. The Worker revealed the inline invitation and focused its primary button. **Sign in** omitted the selected answer on all six guest visits. **Upgrade now** already reached the empty plans screen.

Ghost [computes tier access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L348) before [Reply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/reply-button.tsx#L14) and [Like or Dislike](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/like-button.tsx#L16) decide whether to open the invitation. The [popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/popups/cta-popup.tsx#L16) uses membership for the heading style. The [buttons](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx#L25) select the destination.

The [Worker](../../apps/worker/src/source/comments.js) now opens the [existing popup](G15d-guest-actions.md) for both viewers under Paid-members only. The popup uses the member’s status for the heading. The [inline prompt](G15d-discussion-prompts.md) still uses the size of the discussion. No API, permission or billing logic changed. The handler also serves ordinary threads. The new action checks cover the focused view.

## Reproduce

Run the [reference checks](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [deep reply commands](../../packages/parity/README.md#follow-deep-replies). To see the original failure, build a separate export of dec25df with only the updated [test](../../packages/parity/test/deep-replies.test.ts). Run the [paid-only cases](../../packages/parity/README.md#paid-only-actions-in-a-focused-thread) against that build.

Use the [29 adjacent files from #160](G15d-guest-actions.md#reproduce) with the pinned client and the same Worker build in four groups. Run `comments-api` and `comments-browser` together in one serial group. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification and review

The packaged client passed both paid-only cases and the All members guest control. The pinned build and Worker each detected 26 deliberate changes to observations. The twelve new failures were six incorrect answer destinations and six signup destinations substituted for plans. Both sites passed the five restored deep reply cases.

The 29 adjacent files passed 54 shared cases per site. Together with the five focused cases, that gives 59 shared passes on each site. The Worker passed four additional cases for repeated navigation during a pending read, deletion focus, stale Portal controls and the extended newsletter directory. The [late Best page](G15d-pending-sort.md#late-page-decision) still has separate expectations.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. Unconfigured preview took 4.352 seconds in warmup, 3.646 seconds in isolation and 2.733 seconds in the full serial suite at the default timeout. Warnings concerned pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks. During parallel Ghost comparisons pnpm warned that it could not create some command links. All groups finished successfully.

Independent code review found no blocker in the paths tested here. The reviewer identified a separate participation check for [previously cast votes](#previously-cast-votes).

Independent visual review compared 60 captures across both viewers, three clients, two widths and five states. All 20 paired Ghost captures were byte-identical across builds. The invitation text, heading weight, controls and visible focus matched the Worker. Escape left an outline on Reply. Clicking the close icon removed it. The phone invitation filled the screen.

Small spacing differences remain after dismissal. In the guest `close-1280` pair the first colored rows of the three avatars were at 108, 223 and 338px on Ghost and 107, 222 and 337px on the Worker. In the free member’s `escape-390` pair the top avatar started one pixel higher on the Worker. The remaining three started at the same positions. The review does not establish the cause.

The 247 migration checks passed. Independent inventory review verified 10,202 paths in 69 groups. Repeated generation preserved the manifest. Removing #161’s six operations and related records in memory recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 778 operations and 112 comparison files. Six classification decisions remain open.

## Previously cast votes

Ghost’s [Like and Dislike buttons](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/buttons/like-button.tsx#L30) check participation before choosing whether to add or remove a vote. The Worker’s [flipVote](../../apps/worker/src/source/comments.js) skips the invitation when removing an existing vote. The [earlier API comparison](../../packages/parity/test/comment-access.test.ts) allows removal after losing access to a paid post. It leaves the browser behavior on a public article after a change to the discussion policy unverified.

As a free member under All members, like the last answer in one discussion and dislike it in another. Set comments to Paid-members only, reload each article, follow Read more replies and activate the same vote control. Compare the labels, prompt, requests and durable votes. Keep the API and browser checks separate. This finding is based on source inspection.

## Writing from a focused thread

This comparison stops before posting. For a subscriber allowed to reply, Ghost’s [focused thread](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/focused-thread.tsx#L48) retains the original question as the parent. [Adding an answer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132) refreshes that question’s replies. The Worker’s [showSavedReply](../../apps/worker/src/source/comments.js) falls back to a full refresh if the question row is absent, as it is in the focused view. The [earlier request comparison](G15d-reply-reads.md) covered a visible question.

Compare a seventh answer from the subscriber who wrote reply 5 under All members. Check the original question and immediate reply IDs, follow-up reads, visible levels, count, focus, temporary mark, position, address and fresh permalink. The [depth threshold](G15d-deep-replies.md) makes the phone view particularly relevant. This is a source finding awaiting a browser comparison.

## Limits

The [Portal presentation difference](G15d-discussion-prompts.md#review-and-limits) remains. Ghost overlays the article and the Worker opens `/members/portal/`. The checks end before sign-in, return to the selected reply or payment. Paid subscribers, previously cast votes, live access changes, signup from the popup, full keyboard order, backdrop clicks and exact transition timing remain separate. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open.
