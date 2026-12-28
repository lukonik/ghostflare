# Opening a hidden Source reply in Admin

[Phase 8.5 · #187](https://github.com/lukonik/ghostflare/issues/187) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185 and #186.

**A staff owner can inspect a hidden reply in Admin and restore it from the original article.** Admin keeps the message, its parent context and its counts. The hidden answer’s links stay out of fresh reader views even though staff can still follow them.

## Paired results

[Batch 141](https://github.com/lukonik/ghostflare/blob/02c1cdc3b6636cced77a07673c9ed8de4cebc77e/migration/sessions/phase-8.5.md#resume) assigned [hidden targets](G15d-view-in-admin.md#hidden-replies). The [browser cases](../../packages/parity/test/source-moderation.test.ts) ran on local Ghost 6.85.0 with SQLite and packaged Comments UI 1.6.0, then with the client built from the pin, then on the Worker with local D1. Mail stayed on loopback.

Each case used its own publication under **All members**. At each width Ferry Passenger asked “Which pier?” on a new public article. Harbor Reader answered with two links. Ferry Passenger replied “Thank you.” and reported the answer once. Both were free subscribers with permission to comment. The owner shared the questioner’s synthetic address and signed in only as staff in a separate browser context.

The owner opened the answer panel, chose **View on post** beside the target, waited for the highlight to clear and chose **Hide comment** on Source. The owner’s count fell to two. The message remained at 30% opacity with **Hidden for members**. Its menu offered **View in admin** and **Show comment**. At 1280 × 800 the owner used a pointer. At 390 × 844 the owner pressed Enter on the Source commands and on **Show all comments**.

| Check | Hidden answer | Hidden response |
| --- | --- | --- |
| View in admin | One row showed Harbor Reader, the article, the question snippet and both links in order. | One row showed Ferry Passenger, the article, the answer snippet and “Thank you.” |
| Counts | One direct reply linked to the answer thread. One report remained available. | No direct replies or reports. Neither count offered a link or button. |
| Show all comments | Staff could still read the answer snippet on the response, including while the answer was hidden. | Staff saw the hidden response first, with the published answer below. |
| Fresh guest and subscriber visits | A placeholder replaced the answer. The response stayed visible with `[removed]` in the reader API. Neither link appeared in the page response or public discussion data. | The response disappeared from the discussion. The answer retained both links. The response detail omitted its text. |
| After Show on Source | The links, response snippet and three-message thread returned. | “Thank you.” returned below the answer. All three messages were visible again. |

On both clients and the revised Worker, the portrait, author, title, parent context and body of the hidden row rendered at half opacity. The **Hidden** badge, **Show**, reply count and **Comment actions** stayed at full opacity. Both vote counts were zero. Browser Back restored the same selected row. Closing the new tab left the owner on the original reply fragment. There was no article reload.

## Requests and access

The [selection comparison](../../packages/parity/admin-selection.ts) shares the [published reply checks](G15d-view-in-admin.md#staff-reads-and-reader-checks). It checks complete staff list URLs, methods, empty request bodies, status 200, JSON rows and pagination. Each site supplies its own origin, IDs, UUIDs and timestamps.

- After the [two panel reads](G15d-admin-thread.md), Hide sent one status PUT. The new Admin tab opened at `/ghost/#/comments/?id=is:{reply-id}` with no opener or referrer. The first GET to `/ghost/api/admin/comments/` selected the hidden ID alone. The second used the default UTC date window. Both requested up to 100 rows newest first. The full list returned three rows at desktop width and six at phone width, including the restored desktop discussion. Back made no third list request.
- Staff retained the original HTML and counts. The question had two replies and one direct reply. The answer had one direct reply and one report. The response pointed to the answer. Both replies retained the question as parent. The context links kept the selected ID and added the corresponding thread ID.
- Show sent a PUT with status `published` and reread the message. The comparison checks both writes, the read and both invalidation headers against the [answer](G15d-answer-moderation.md) and [response](G15d-source-moderation.md) contracts. The report and queue survived. Both subscribers kept their composers and permissions.
- Each client returned 403 on twelve nonstaff attempts to read the selected lists and 36 attempts to change visibility across the three stages. Fresh lists and detail responses kept email addresses, report data and staff permissions private. Reader checks used separate browser contexts for the guest and each subscriber.

## Correction and review

The pinned [Source menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L43-L74) keeps the staff link when Copy link disappears. Ghost’s [list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comments-list.tsx#L145-L227), [header](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-header.tsx#L50-L112) and [content](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-content.tsx#L56-L73) dim the hidden message separately from its controls. The [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L56-L72) distinguishes staff and public snippets.

The original [Worker list](../../apps/worker/src/admin/comments.tsx) already dimmed the snippet. Its portrait measured 100% opacity. The first correction dimmed the portrait, author line and body and separated the badge. With the wider Show button, both phone cases then placed Show all comments at 313.5 pixels from the top. Ghost placed it at 273.5. The [selected row](../../apps/worker/src/admin/comments.tsx) now keeps the controls on one line as Ghost does. The thread panel retains its own wrapping rule.

An independent code review found no blocker. It identified a missing check for an active report button labeled zero. The shared comparison now rejects any zero-valued button on the selected reply, on its full-list row and after Back. The check inspects link and button availability. It does not activate the report flag or the Admin visibility button.

Independent visual review covered all 48 captures. All 16 packaged and pinned client pairs matched byte for byte. The selected message and Back views agreed closely. The rightmost action remained visible on the Worker at 390 pixels. The captures cannot establish keyboard focus. The [differences from the published case](G15d-view-in-admin.md#correction-and-review) remain visible.

- **Full list.** Ghost shows filters, a date selector and desktop analytics. The Worker shows Status, a larger heading and row dividers. The account and navigation controls in the desktop sidebar differ. Ghost’s phone bar has four icons and the Worker’s has three.
- **Source.** Both Ghost clients clipped the menu labels at the right edge at phone width. The Worker kept them visible. The desktop menus aligned closely.

## Reproduce

Use the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [paired commands](../../packages/parity/README.md#open-a-hidden-reply-in-admin). To reproduce the original failure, use a disposable copy at [02c1cdc](https://github.com/lukonik/ghostflare/commit/02c1cdc3b6636cced77a07673c9ed8de4cebc77e) with the new parity files. Build, set `PARITY_WORKER=1` and run `pnpm parity test/source-moderation.test.ts -t "View in admin from the hidden reported answer" --reporter=verbose`. Expect **Hidden reply portrait** to receive 1 instead of 0.5.

Compare `{packaged,ghost,worker}-{answer,response}-{menu,selected,all,back}-{1280,390}.png` in the ignored `packages/parity/test-results/hidden-in-admin/`. Run the [five adjacent groups](G15d-view-on-post.md#reproduce) and `pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts --reporter=verbose` on each site. Repeat the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification and limits

The pinned build and Worker each detected four altered Source counts and four swapped Admin IDs. The restored comparisons passed for both replies at both widths. After the zero-count assertion was added, both hidden cases passed again on the packaged client, pinned build and Worker. The published replies passed with the same assertion on the pinned build and Worker.

The focused and adjacent runs covered 40 files. All 93 shared cases passed on both sites and eight additional Worker cases passed. The totals count each case once. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late page](G15d-pending-sort.md#late-page-decision) and [unsaved edit](G15d-reply-draft.md#draft-loss-decision) comparisons retain different results pending maintainer decisions.

The pin check, reference startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The client build warned about pnpm settings, the Node range for `i18next-parser`, Vite configuration compatibility and plugin timings. Vite flagged large Worker chunks. The 25 content observations agreed. All 193 database and 130 Worker tests passed. The unconfigured preview took 3.060 seconds with the warm-up allowance, 2.184 seconds at the default timeout in isolation and 1.982 seconds in the serial suite.

Independent inventory review confirmed 14 operations on 14 paths in five groups. Regeneration was byte-stable. Comparing all earlier work, evidence and reviews against main found no changes. The manifest still covers 10,202 paths in 69 groups with six decisions pending. All 300 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation accounts for 998 additional operations and 122 files. These cases extend the existing Source moderation file.

The check covers two replies on public articles and immediate Back on a UTC publication. Longer lists, other staff roles, simultaneous staff and member sign-in, changes from another tab, restoring in Admin, reloading or sorting while hidden, the top-level question, full keyboard order, assistive technology and notifications remain separate. No new exception was approved. [Release review](../sessions/phase-9.md) remains blocked.

## Hidden answer thread

The [pinned thread panel](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-thread-list.tsx#L60-L130) dims the hidden portrait and reuses the header and body treatment. The [Worker panel](../../apps/worker/src/admin/comment-thread.tsx) dims the context alone. This source finding needs a paired comparison.

From the selected hidden answer, follow its one-reply link. Compare the thread URL, two staff reads, hidden answer, visible response, snippets, counts, controls and phone layout. Close the panel and check the single selection, link, history and focus. Verify the original report and reader views and restore the answer from Source. Keep moderation in Admin and additional descendants separate.
