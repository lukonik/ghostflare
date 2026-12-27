# Opening one published Source reply in Admin

[Phase 8.5 · #186](https://github.com/lukonik/ghostflare/issues/186) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184 and #185.

**View in admin opens the reply the owner chose.** The linked answer had one report and one direct reply. “Thank you.” had neither. Show all comments returned to the full list. Back restored just the chosen message without another list request.

## Paired results

[Batch 140](https://github.com/lukonik/ghostflare/blob/9a58cd68ababba65f37c2f7f57f57efff231d014/migration/sessions/phase-8.5.md#resume) assigned [the unchecked return trip](G15d-answer-moderation.md#view-in-admin). The [comparison](../../packages/parity/test/view-in-admin.test.ts) ran first on Ghost 6.85.0 with SQLite and packaged Comments UI 1.6.0, then on Ghost with the client built from the pin. The Worker used local D1. Each publication used a loopback mailbox.

Under **All members**, Ferry Passenger asked “Which pier?” on a public article. Harbor Reader answered with two links. Ferry Passenger replied “Thank you.” and reported the answer once. Both were free subscribers with permission to comment. In a separate browser context the owner used the questioner’s synthetic address and signed in only as staff.

The owner opened the reported answer’s thread in Admin and chose **View on post** beside each reply in turn. After the highlight faded, the owner opened that reply’s menu on Source. Both **View in admin** and **Show all comments** were activated by pointer at 1280 × 800 and Enter at 390 × 844.

| Action | Both Ghost clients and the revised Worker |
| --- | --- |
| View in admin | A third tab opened at `/ghost/#/comments/?id=is:{reply-id}`. It had no opener or referrer. The original panel and article address stayed intact. |
| Open the answer | One row showed Harbor Reader, the post title, the question snippet and the two links in order. The reply count linked to the answer’s thread. The flag showed one report. |
| Open the response | One row showed Ferry Passenger, the post title, the answer snippet and “Thank you.” The reply count was zero without a link. The report control was inactive. |
| Either selection | The parent link kept the selected ID alongside the appropriate thread ID. Both rows offered Hide and Comment actions, with zero likes and dislikes. The selected view omitted list filters and analytics. Show all comments sat below the row. |
| Show all comments | The address became `/ghost/#/comments/`. The button disappeared. The response, answer and question appeared newest first. The second visit at phone width also included the earlier desktop discussion. |
| Browser Back | The original address, single row, links, counts and button returned. Closing the new tabs left the answer panel in place. |

## Staff reads and reader checks

The panel used the [two thread reads](G15d-admin-thread.md) once per width. Each new Admin tab made exactly two GETs to `/ghost/api/admin/comments/` through Back. Both returned 200 with page 1 of 1, no next or previous page and no request body. The test compares the complete URL and JSON against independent expectations. The publication supplies its own origin, IDs, UUIDs and creation times.

- **Both requests** used `limit=100`, `order=created_at desc` and `include=member,post,count.replies,count.direct_replies,count.likes,count.dislikes,count.reports,parent,in_reply_to`. The first page omitted `page`.
- **Single row.** The filter was `id:'{reply-id}'` and the total was one. Both replies had the question as parent. Only the response pointed directly to the answer. Published status, authors, HTML, snippets, post, counts and commenting permissions matched.
- **Default list.** The filter began at midnight 3,659 days before today, inclusive, and ended at tomorrow’s midnight, exclusive. Both publications used UTC. The total was three at desktop width and six at phone width. The older rows remained unchanged.
- **Permissions.** All twelve attempts per client by the guest and both subscribers to read the selected Admin lists returned 403 and `NoPermissionError`. The thread endpoints also denied access. There were no staff or member writes during navigation. Fresh checks confirmed the original report and queue, the guest’s complete public thread without private staff details, and both subscribers’ composers and actions.

## Correction and review

The pinned [Source menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L62-L73) links to the message ID. Ghost’s [deep link test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L56-L77) expects one row, then the full list. The [page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.tsx#L93-L120) chooses between the ID and [date bounds](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/analytics/comments-analytics-helpers.ts#L71-L87). [Admin browse](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L592-L620) keeps nested replies and their relations.

The original Worker opened all three rows on the first answer. [Admin](../../apps/worker/src/admin/comments.tsx) now includes the selected ID in the list query and cache key and keeps the result fresh for five minutes. [Thread links](../../apps/worker/src/admin/comment-thread.tsx) retain the selection. The [API](../../apps/worker/src/comments/index.ts) accepts the two complete filter expressions on the flat staff list. The [repository](../../packages/database/src/comments.ts) applies the same conditions to totals and rows. The [database test](../../packages/database/test/comments.test.ts) covers both date boundaries, an older reply outside the window, denied reads and exclusion after deletion.

The first test draft also counted the link to the answer in the response’s snippet as an article link. Exact link names now distinguish the two article links from the separately checked parent link.

The first Worker comparison after the fix passed but showed tighter spacing around the counters. The selected row now gives those controls more space. Independent code review found no blocker. Ghost makes the author and post title filter buttons. The Worker still displays both as text. Filtering by author or post and the analytics controls on the full list remain open.

Independent visual review compared all 48 captures by client, message, stage and width. The selection and Back views agreed on the message, snippet, counts and button placement. The icons and counter spacing still differ slightly. The captures alone cannot establish focus restoration.

- **Source menu.** At 390 pixels both Ghost clients clipped View in admin and Hide comment on the right. The Worker kept the complete labels visible. The packaged client lacked Copy link. The pinned client and Worker included it. The desktop footer remained lower on the Worker.
- **Full list.** Ghost showed Filter, All time and desktop analytics or the phone analytics icon. The Worker showed Status, a larger heading and dividers. The Worker’s desktop sidebar differs in search, navigation and help. Its phone bar has three icons where Ghost has four. These differences remain open.

## Reproduce

Follow the [reference instructions](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [paired commands](../../packages/parity/README.md#return-to-admin-from-a-source-reply). To see the initial failure, use a disposable copy at [9a58cd6](https://github.com/lukonik/ghostflare/commit/9a58cd68ababba65f37c2f7f57f57efff231d014) with the new test. Build, set `PARITY_WORKER=1` and run `pnpm parity test/view-in-admin.test.ts --reporter=verbose`. Expect **Only the selected reply** to find three rows.

Compare `{packaged,ghost,worker}-{answer,response}-{menu,selected,all,back}-{1280,390}.png` under the ignored `packages/parity/test-results/view-in-admin/`. Run the [five adjacent groups](G15d-view-on-post.md#reproduce) and `pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts --reporter=verbose` on both sites. Repeat the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification and limits

The pinned client and Worker each detected all four deliberate substitutions of the other message ID. Both restored runs and the packaged client passed. The focused and adjacent runs covered 40 files with 91 shared passes per site and eight additional Worker passes. Ghost skipped the eight Worker-only cases. The results retain the different outcomes under review on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

A second invocation of one completed Ghost group started while the other groups ran. It was stopped and its disposable project shut down. The totals use the first complete run of those 12 files, with 17 passes and two Worker-only skips.

Both frozen installs and builds, the pin check, reference startup, smoke and shutdown, typecheck, lint and formatting passed. The client build reported pnpm settings warnings, the `i18next-parser` Node version range and Vite configuration advice. Vite flagged large Worker chunks. All 25 content observations agreed. All 193 database tests and 130 Worker tests passed. The unconfigured preview passed with the warm-up allowance and default timeout in isolation and took 2.377 seconds in the serial suite.

Independent inventory review verified 15 operations on 15 paths in five groups and preservation of prior work, evidence and reviews. Regeneration was byte-stable for 10,202 paths in 69 groups with six decisions pending. All 295 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation covers 984 additional operations and 122 comparison files.

The selection check covers two published replies and immediate Back on a UTC publication. Other publication timezones, longer cache lifetimes, concurrent edits, full keyboard order, screen reader output, other filters, analytics, failed loads, pagination, other staff roles and simultaneous staff and reader sign-in remain separate. No new exception was approved. [Release review](../sessions/phase-9.md) remains blocked.

## Hidden replies

[Source keeps the staff link while the answer is hidden](G15d-answer-moderation.md#paired-results). Ghost’s [flat staff list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L125-L145) excludes deleted rows but keeps hidden ones. Its [list controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comments-list.tsx#L143-L227) dim the portrait and offer Show. The Worker renders the hidden status and Show but uses the ordinary portrait. This is a source finding pending paired checks.

In separate discussions hide the reported answer and its response in turn on Source. Follow View in admin from the hidden message before restoring it. Compare the selected row, context, counts, controls, staff reads, Show all comments and Back. Check fresh guest and subscriber views and the original report. Close the new Admin tab, restore the message on Source and verify the discussion and permissions again. Keep other filters, top-level moderation, concurrent changes and reloading while hidden separate.
