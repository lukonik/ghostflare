# Restoring the only answer before its hidden question

[Phase 8.5 · #203](https://github.com/lukonik/ghostflare/issues/203) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #132, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #194, #195, #196, #197, #198, #199, #200, #201 and #202.

**At zero comments the owner can still restore the answer from the plain article.** Showing the answer first brings back the question’s placeholder for readers. Its text and author return only when the owner shows the question.

## Expected and observed

[Batch 157](https://github.com/lukonik/ghostflare/blob/155e9a94ab0641d9f125e4d0d24a5fac83a5bf94/migration/sessions/phase-8.5.md#resume) assigned [the missing comparison](G15d-hidden-question-links.md#a-question-with-only-a-hidden-answer) between a [hidden parent with visible descendants](G15d-revisit-question.md) and an [empty public discussion](G15d-hidden-questions.md). On a public Source article under **All members**, Ferry Passenger asked “Which pier?” and Harbor Reader answered “The east pier.” Both were free subscribers. The owner shared the questioner’s synthetic address and signed in only to Admin. The mailbox stayed local.

The [browser test](../../packages/parity/test/hidden-only-answer.test.ts) ran on the packaged and source-built Ghost 6.85.0 clients with SQLite, then on the [Worker at 155e9a9](https://github.com/lukonik/ghostflare/commit/155e9a94ab0641d9f125e4d0d24a5fac83a5bf94) with local D1. All three matched the following expectations at 1280 × 800 and 390 × 844. The owner clicked each action on desktop and pressed Enter on the phone.

| Action | Count | Owner on Source | Guest and both subscribers on a fresh visit |
| --- | --- | --- | --- |
| Open the article | 2 | Question above its answer, Best visible | Both messages, Best visible |
| Hide the question | 1 | Dimmed question, full answer | Blank avatar and “This comment has been hidden.” above the answer |
| Hide the answer and reload | 0 | Both messages dimmed with separate menus | No messages, placeholder, bylines or timestamp links |
| Show the answer | 1 | Question still dimmed, full answer | The same placeholder and the original answer |
| Show the question and reload | 2 | Both messages and Best return | Original bylines, links, text and order |

Each action was checked immediately and on a fresh owner visit. A second tab checked the two one-comment states so the original tab could perform both hides together and both restorations together. The owner reloaded the original tab when both messages were hidden and again after both returned.

The guest and owner saw “Start the conversation” at zero and “Join the discussion” otherwise. The subscribers’ editors used the same prompts. Best appeared only when both messages were public. Each dimmed body had 30% opacity, a timestamp link, **Hidden for members** and a menu in place of voting and reply controls. The owner’s menus linked to the selected ID in Admin and offered Hide or Show according to status. Only the question offered Pin. The placeholder had no actions or timestamp.

## Requests and permissions

- Every visit read the article count and the first public page in Best order with page 1, limit 20 and `count__net_score desc, created_at desc`. Public reads could arrive in either order. With only the answer published, the page had one hidden root with null HTML and one reply. With both hidden the page had zero roots. The owner’s browser made the same public reads and also used the staff role and discussion endpoints to load the complete tree. The staff page always had one root and one direct reply.
- Each Hide sent one Admin PUT. Each Show sent one PUT and read that message again by ID. All four writes returned 200 with the requested status and retained text. Each `X-Cache-Invalidate` named the article discussion and the selected detail. Both answer writes also named the question’s replies. This checks the header and fresh local reads, leaving distributed eviction open.
- The guest and both subscribers read both IDs after each action. Hidden bodies were null even for their authors. The test checked for hidden text in article responses, public results and rendered reader discussions. Public results excluded both email addresses, report counts and posting permissions. When both messages were hidden the staff list and attempts to show either message returned 403 for all three readers.
- Both accounts retained their editors, free status, `can_comment: true` and `commenting.disabled: false`. The initial posts exercised writing. No additional message was submitted. Each publication supplied its own IDs, times and origin.

## Source and reproduction

Ghost’s [thread query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L18-L59) starts with visible comments and includes their ancestors. [Reply selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L236-L254) applies the viewer’s rules again. The [public mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L145-L151) removes hidden HTML. The [Worker query](../../packages/database/src/comments.ts) and [response mapper](../../apps/worker/src/comments/output.ts) preserve this distinction between thread membership and readable text.

On a plain visit [Ghost’s role lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L179-L204) can replace the public list with the staff list. [Comment visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L124-L159) determines whether the viewer sees a placeholder or the dimmed message. The [invitation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx#L12-L24) uses the published count. The [subscriber editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/main-form.tsx#L11-L20) uses the number of roots. See the upstream [moderation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L235-L299) and [hidden parent test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/content.test.ts#L102-L136).

Use the [reference setup and smoke check](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#restore-the-only-answer-before-its-hidden-question). For the adjacent suite use the pinned bundle for the [five discussion groups](G15d-view-on-post.md#reproduce) and the [remaining five files](G15d-return-last-reply.md#reproduce). Run Ghost before the Worker for each group. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [serial Worker checks with a warm preview](G05f-read-more.md#worker-preview-startup).

## Comparison checks

The first two packaged runs and the pinned comparison passed. The first Worker run stopped at the initial author visit. The byline locator matched the name in both the editor header and the question. Independent code review identified the same issue. Scoping the check to the discussion rows and requiring the exact number of bylines fixed the test. No application change was necessary.

The revised packaged comparison passed. At each width pinned Ghost and the Worker each caught seven deliberate changes to copies of observations. The test dropped the owner’s hidden answer, reversed the empty invitation, exposed the answer in its author’s detail, changed both Show detail statuses, supplied a stale count after restoring the answer and removed the guest’s placeholder. Both restored runs passed.

## Visual review

Independent visual review matched all 56 scenes across 168 captures. The visible messages, order, dimming, counts, invitations and editors agreed. Compare the following files in `packages/parity/test-results/hidden-only-answer/` by their `packaged`, `ghost` and `worker` prefixes.

- In `menu-answer-shown-390`, the right edge of both Ghost menus cuts off the end of **Show comment**. The Worker moves the menu left over the reply. All four phone menu scenes show this placement difference.
- In `author-both-hidden-1280`, the editor aligns across all three sites. The Worker’s social icons and footer begin about 48 pixels lower. The test centers the discussion for comparison.
- In `menu-question-hidden` and `menu-both-hidden`, packaged Ghost omits **Copy link** on the published message. Pinned Ghost and the Worker include it. The comparison preserves the [packaged client distinction](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu).

The screenshots show the menus before activation. They do not establish full keyboard order, animation timing or screen reader behavior. The visual differences remain open.

## Verification

The pin check, reference startup, smoke check and shutdown passed. Both frozen installs and builds, typecheck, lint and formatting passed. The pinned client toolchain warned about pnpm settings, the Node range for i18next-parser and Vite configuration. Vite reported large Worker chunks. All 25 content comparisons, 193 database tests, 130 Worker tests and 340 migration tests passed. The unconfigured preview passed after warm-up at the default timeout in isolation and in the serial suite.

The [hidden pin case](../../packages/parity/test/pin-question.test.ts) exceeded the 90-second timeout on Ghost in a parallel group and again when selected individually while other groups were active. The second attempt left a disposable publication running. We removed that project and its volume. After [escalation](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff), an independent run with less load passed in 69 seconds and refreshed all 74 captures. No timeout or assertion changed.

Across 43 files, 112 shared cases passed on each site and eight additional cases passed on the Worker. Independent code review found no remaining blocker in this change. The comparisons still record different outcomes for [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [a late Best page](G15d-pending-sort.md#late-page-decision) and [an unsaved reply](G15d-reply-draft.md#draft-loss-decision). Those decisions remain with the maintainer.

Independent inventory review verified seven Comments UI and seven Ghost operations on 14 distinct pinned paths. Thirteen are ports. Same-origin requests replace the frame message handler. Removing the #203 additions recovered all earlier work records. Repeat generation verified 10,202 paths in 69 groups with six pending decisions. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,207 operations and 125 comparison files.

## Restoring the question first

The [Show action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L214-L257) replaces the whole question when it receives the refreshed parent. The [Worker](../../apps/worker/src/source/comments.js) updates displayed fields and retains the existing descendants. In #203 the answer was already public by then. With a hidden answer, Ghost’s [edit and read relations](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L260-L325) can depend on the staff flag. Compare the PUT body and the following GET separately before drawing conclusions about the remaining answer and its menu.

Repeat this same plain-article discussion on fresh publications. Hide both messages in the same order, reload and show the question first. Check that the answer can still be restored from the same tab. Compare fresh owner and reader visits after each action, the thread and reply counts, controls, links, public redaction, requests and both posting permissions. Keep direct links, additional replies and reports separate.

No new exception was approved. [Release readiness](../sessions/phase-9.md) remains blocked.
