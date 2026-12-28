# Direct links to hidden questions without replies

[Phase 8.5 · #202](https://github.com/lukonik/ghostflare/issues/202) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #132, #133, #135, #137, #138, #139, #140, #141, #142, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189, #190, #191, #192, #193, #194, #195, #196, #197, #198, #199, #200 and #201.

**The plain article lets the owner restore a question that has disappeared from its own link.** Reload the link while the question is hidden and the owner sees the same unavailable notice as readers. Choose **Show comment** on the plain article in a second tab. Reload the original link and it highlights the question again.

## Expected and observed

[Batch 156](https://github.com/lukonik/ghostflare/blob/880c5447793ec2a488afbac25b64b94441cb2a64/migration/sessions/phase-8.5.md#resume) assigned the [two links left open by #201](G15d-hidden-reply-link.md#links-to-hidden-questions-without-replies). The [browser comparison](../../packages/parity/test/hidden-questions.test.ts) extends [#194](G15d-hidden-questions.md). It uses public Source articles under **All members**, a local mailbox and separate sessions. Ferry Passenger and Harbor Reader are free subscribers. The owner shares Ferry Passenger’s synthetic address and signs in only to Admin.

Both local Ghost 6.85.0 clients and the Worker at [880c544](https://github.com/lukonik/ghostflare/commit/880c5447793ec2a488afbac25b64b94441cb2a64) gave the results below. The [Source client](../../apps/worker/src/source/comments.js) already retained the public rows on direct links and restored the staff list on plain visits. No application change was needed.

The first article had just “Which pier?” by Ferry Passenger. On the second, Harbor Reader also asked “Which day?” at a later timestamp. Neither question had replies. At 1280 × 800 the owner used the pointer for Hide and Show. At 390 × 844 the owner used Enter. Each publication supplied its own origin, IDs and times.

| Owner action | Only question | Older of two questions |
| --- | --- | --- |
| Open the link to “Which pier?” | The question is highlighted. Count 1. | “Which day?” comes first in Best. Only “Which pier?” is highlighted. Count 2. |
| Choose Hide comment | The question dims. Count 0. | The older question dims and Best disappears. Count 1. |
| Reload the same link | An unavailable notice, no rows and “Start the conversation”. | The same notice, just “Which day?” and “Join the discussion”. |
| Open the plain article in a second tab | The dimmed question has a menu even at count 0. | Both questions appear in their original order. Only the older one is dimmed. Count 1. |
| Choose Show comment | The question returns to full opacity. Count 1. | Both questions have their original controls and Best returns. Count 2. |
| Reload the first tab | Only “Which pier?” is highlighted. The notice clears. | The same highlight appears below “Which day?”. No notice. |

The original tab retained the question fragment. While hidden, the direct link showed “The linked comment is no longer available.” There was no highlighted text, placeholder, timestamp link or menu for the missing question. In the plain tab the owner saw its original author, text at 30% opacity, **Hidden for members**, **View in admin**, **Pin comment** and **Show comment**. The restored menu offered **Hide comment**. The owner and guest saw the signup invitation throughout. Both subscribers kept their editors with the prompt for the current count.

## Requests and access

The test checks the requests made by each browser separately from fresh API reads. The readers leave the article before following the link so the browser must load a new document.

- Each viewer read the public count and the first page in Best order, with page 1, limit 20 and `count__net_score desc, created_at desc`. Only direct loads also read the selected question by ID without query parameters. All returned 200. The comparison allows public requests and query parameters in either order.
- The hidden question disappeared from the public lists. Its public detail retained the ID and hidden status with null HTML, even for its author and the owner. Its words were absent from the article response and public results. Fresh reader checks excluded email addresses, report counts and posting permissions from the public JSON. After Show the same ID returned its original HTML.
- Each owner visit also read the staff role and full staff page. The staff list included the question even when the public list was empty. Hide and Show each issued one Admin PUT for the selected question. Show also read the restored staff detail. All returned 200. Both writes named the discussion and question detail in `X-Cache-Invalidate`.
- The guest and both subscribers received 403 for the staff list and an attempted Show. Both free accounts retained permission to comment. The checks cover the stored fields and visible controls without posting another comment.

## Source and reproduction

Ghost’s [public query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L126-L160) omits a hidden question without visible descendants. [initAdminAuth](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L179-L204) retains public rows on a direct link even when the staff read succeeds. [fetchScrollTarget](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L237-L249) accepts only published comments. The [guest invitation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx#L12-L24) uses the published count. The [subscriber prompt](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/main-form.tsx#L11-L20) uses the number of rows. See the [member link test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L230-L268) and [Show action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L214-L257).

Follow the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#reload-a-hidden-question-link-without-replies). Use Ghost 6.85.0 with SQLite and the packaged client first, then the client built from the same pin. Compare the Worker with local D1. Run the [five adjacent groups](G15d-view-on-post.md#reproduce) and [remaining commands](G15d-return-last-reply.md#reproduce) with the pinned bundle on Ghost before each Worker comparison. The full hidden questions file also runs the two plain visits. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [serial Worker checks with preview warm-up](G05f-read-more.md#worker-preview-startup).

## Review and checks

The packaged client passed both new cases. After that run we added checks on the public requests for each reader and the position of the notice and highlight before centering the discussion. Both packaged cases passed again.

Pinned Ghost and the Worker each caught 32 deliberate differences. For each question set and width, the test inverted the notice, dropped the hidden staff row, substituted stale counts twice, reversed the guest invitation, exposed the body in a copy of the author’s detail, changed the observed status after Show and removed the restored highlight. All four ordinary cases, including both original plain visits, passed on each site after restoration. Independent code review found no blocker.

### Visual comparison

The visual reviewer compared all 120 matched scenes across 360 captures, using contact sheets and selected full-size views. The reviewer also inspected all eight owner reload and reload highlight scenes at full size. The notice, empty state, order, count, prompt, hidden row and restored highlight agreed at the inspected scales.

- The `-notice` and `-highlight` captures show the original landing. The test requires two equal vertical readings with the destination inside all four edges of the viewport. Other views center the discussion for comparison. The test does not require identical offsets or animation duration.
- In `only-guest-restored-highlight-1280` and `pair-owner-reload-highlight-1280` the highlighted question lands at almost the same height. The Worker footer begins about 48 pixels lower. The bottom of the viewport cuts off most of the subscribe control.
- Both Ghost clients clip the right edge of the phone menu. The Worker moves the menu left over the thread. See `pair-menu-revisit-390` and `only-menu-before-390`. The pin icons differ slightly. Packaged Ghost omits **Copy link** on published questions. Pinned Ghost and the Worker include it. Static captures do not verify focus order or screen reader behavior.

### Inventory and checks

Independent inventory review verified 15 operations on 15 distinct pinned paths. Eight Comments UI operations and six Ghost server operations are ports. Same-origin staff requests replace the frame message handler. Removing the #202 additions reproduced the prior manifest exactly. Repeat generation verified 10,202 paths in 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,193 operations and 124 comparison files.

Reference pin verification, startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The pinned toolchain warned about pnpm settings, the Node range of i18next-parser and Vite configuration. Vite reported large Worker chunks. All 25 content comparisons, 193 database tests, 130 Worker tests and 338 migration tests passed. After warm-up the unconfigured preview passed at the default timeout in isolation and in the serial suite.

Across 42 files, 111 shared cases passed on each site and eight additional cases passed on the Worker. Independent groups ran in parallel with each Ghost file ahead of its Worker counterpart. The first adjacent Ghost run timed out waiting for **Copy link** in the saved comment menu after browser Back. The same file passed unchanged in isolation. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [draft reset](G15d-reply-draft.md#draft-loss-decision) comparisons retain their site-specific observations pending maintainer decisions.

## A question with only a hidden answer

[#193](G15d-revisit-question.md) covered a hidden question with visible descendants. [#194](G15d-hidden-questions.md#worker-correction) left hidden replies open. Ghost’s [recursive query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L18-L59) starts from visible comments and follows their ancestors. A hidden question can therefore lose its last public row when its only answer is hidden. The [Worker query](../../packages/database/src/comments.ts) also builds paths by viewer. The [staff return](../../apps/worker/src/source/comments.js) must rebuild both levels when the public list has neither.

Compare a single question with one direct answer from a second free subscriber and no further responses. As the owner signed in only to Admin, hide the question and then its answer on Source. Reopen the plain article, show the answer first, then the question. Verify the counts, invitation, placeholder, order, links, controls, requests and both posting permissions on fresh staff and reader visits after each change. Keep the reverse order, direct links, reports, further replies and other moderation separate.

No exception was approved. [Release readiness](../sessions/phase-9.md) remains blocked.
