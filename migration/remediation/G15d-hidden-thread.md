# Opening the hidden answer’s thread in Admin

[Phase 8.5 · #188](https://github.com/lukonik/ghostflare/issues/188) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186 and #187.

## Paired results

[Batch 142](https://github.com/lukonik/ghostflare/blob/706a3479117a6b9f403772e3f130f4a07b478d19/migration/sessions/phase-8.5.md#resume) assigned the [hidden answer thread](G15d-hidden-in-admin.md#hidden-answer-thread). The [browser case](../../packages/parity/test/source-moderation.test.ts) ran first on local Ghost 6.85.0 with SQLite and packaged Comments UI 1.6.0, then with Comments UI built from the pin, then on the Worker with local D1. Mail stayed on loopback.

On each public article under **All members**, Ferry Passenger asked “Which pier?” and Harbor Reader answered with two links. Ferry Passenger replied “Thank you.” and reported the answer once. Both were free subscribers who could comment. The owner used the questioner’s synthetic address in a separate browser context and signed in only as staff.

The owner followed **View on post** from the answer panel. After the highlight cleared, the owner chose **Hide comment** on Source, then **View in admin** from the hidden answer. The new tab showed just the selected answer, with one direct reply and one report. The owner followed the reply count.

| Check | Ghost 6.85.0 and the revised Worker |
| --- | --- |
| Thread | The panel showed the article title and excerpt, the answer with its question link, then the response once. Both “the route” links kept their destinations in order. The response had no additional context link. |
| Visibility | The answer’s portrait, author, time, question link and body appeared at half opacity. **Hidden**, **Show**, the reply count, the actions menu and the published response stayed at full strength. |
| Counts | The answer linked to one reply. The response had no reply link. Both vote counts and both report flags were zero. The selected list still showed one report on return. |
| 1280 × 800 | A pointer opened the 420-pixel panel. The answer’s controls fit on one line. The response’s menu wrapped below its counts. The owner clicked **Close**. |
| 390 × 844 | Enter opened the 292.5-pixel panel. Both names were readable. Show and Hide used icons. The answer’s counts sat beside Show and the response’s counts wrapped below Hide. Both menus occupied their own lines. Escape dismissed the panel. |

## Requests and history

The [selection checks](../../packages/parity/admin-selection.ts) and [thread fixture](../../packages/parity/admin-thread-fixture.ts) compare each publication’s complete staff discussion URLs, methods, empty GET bodies, 200 responses, rows and pagination. Each site supplies its own origin, IDs, UUIDs and timestamps.

1. The original panel made [two reads](G15d-admin-thread.md). Hide sent one status PUT. The new tab opened at `/ghost/#/comments/?id=is:{answer}` without an opener or referrer and requested the [single ID](G15d-hidden-in-admin.md#requests-and-access).
2. Opening the thread added one history entry at `#/comments/?id=is%3A{answer}&thread=is%3A{answer}` and focused Close. Admin fetched the answer by ID and up to 100 immediate replies in ascending creation order. Staff retained the answer HTML and the original snippet on its response. The [detail allowlist](G15d-admin-thread.md) excludes report counts from this mixed include. The panel’s zero reflected the missing field. The report itself survived.
3. Closing replaced the thread entry with `#/comments/?id=is%3A{answer}`. Back returned to the initial address with the literal colon. Focus was on the page body after each action. Both visits kept the single hidden selection, question link, reply link, report flag and Show button. Neither made another discussion request.
4. Before Hide, while hidden, after Back and after restoration, the guest and both subscribers revisited the article and read the discussion and both replies. While hidden, the answer became a placeholder. The public response snippet was `[removed]`. Neither destination appeared in the article response or reader JSON. The owner saw two comments and retained the original text. Closing the new tab left the article on the answer fragment. **Show comment** sent a second PUT and reread the answer. All three messages, both destinations and the response snippet returned.
5. Each client denied six nonstaff list reads, twelve hidden thread reads, 24 published thread reads and 24 moderation attempts with 403. The comparison checks [both writes and their invalidation headers](G15d-answer-moderation.md), the original report, the queue, the public discussion and both subscribers’ commenting permissions.

## Correction and review

The [upstream acceptance tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L80-L138) exercise opening a thread from a list and navigating its context. The new comparison adds the selected hidden answer and its surviving response. The [pinned list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comments-list.tsx#L76-L104) replaces the thread URL on dismissal. Ghost’s [thread row](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-thread-list.tsx#L58-L145), [header](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-header.tsx#L50-L112) and [body](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-content.tsx#L56-L73) apply opacity to separate elements.

On [706a347](https://github.com/lukonik/ghostflare/commit/706a3479117a6b9f403772e3f130f4a07b478d19), the Worker dimmed only the context. Portrait, author, time and message measured 1 instead of 0.5 at both widths. At 390 pixels the author was truncated and the counts wrapped below Show. The [revised row](../../apps/worker/src/admin/comment-thread.tsx) lets the byline use the right padding before truncating. It shares the [Hidden badge](../../apps/worker/src/admin/comment-display.tsx) with the list and dims the four elements independently of the controls and nested response. No request, permission or storage code changed.

Independent code review found no blocker. Independent visual review covered 30 captures. In the reviewed set, nine of the ten packaged and pinned client pairs matched byte for byte. The desktop thread pair looked the same. The Worker matched both names and the placement of the answer and response controls at phone width. The Worker’s Close button had a faint background on keyboard entry. Focus and navigation were checked in Playwright. The [surrounding navigation and Source menu differences](G15d-hidden-in-admin.md#correction-and-review) remain. At 390 pixels both Ghost clients clipped the Source menu on the right. The Worker kept its labels visible.

## Reproduce

Use the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [paired commands](../../packages/parity/README.md#open-the-hidden-answer-thread). In a disposable copy of [706a347](https://github.com/lukonik/ghostflare/commit/706a3479117a6b9f403772e3f130f4a07b478d19), add only the three updated parity TypeScript files and rebuild. Set `PARITY_WORKER=1` and run `pnpm parity test/source-moderation.test.ts -t "hidden answer thread" --reporter=verbose`. Expect four **Hidden thread** opacity failures at desktop width and a **Full thread author** failure at phone width. The original run measured the phone opacity and wrapping before the name check was added.

Compare `{packaged,ghost,worker}-answer-{menu,selected,thread,closed,back}-{1280,390}.png` under the ignored `packages/parity/test-results/hidden-thread/` directory. On each site run the [five adjacent groups](G15d-view-on-post.md#reproduce) with the pinned bundle and `pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts --reporter=verbose`. The focused case can run separately with `-t "^(?!.*hidden answer thread)"` on the three-file run. Repeat the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification and limits

The pinned client and Worker each detected two substituted counts, two changed selection IDs and two changes to the hidden body opacity. After inventory review, the last substitution used the published response’s measured opacity. Both Ghost clients and the revised Worker passed the restored comparison, including a fresh reader check after closing the panel and returning via Back.

The pin check, reference startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The client build warned about pnpm settings, the Node range for `i18next-parser`, Vite configuration compatibility and plugin timings. Vite flagged large Worker chunks. The 25 content observations agreed. All 193 database tests and 130 Worker tests passed. The unconfigured preview passed during warm-up and at the default timeout in isolation and in the serial suite. The serial check took 2.797 seconds.

Independent inventory review verified 17 operations on 17 distinct paths in five groups. Regeneration was byte-stable. Removing the #188 additions recovered the previous manifest, including work, evidence and reviews. The inventory covers 10,202 paths in 69 groups with six pending decisions. All 305 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,015 operations and 122 files. This case extends the existing Source moderation comparison.

Across 40 files, 94 shared cases passed on each site. Eight additional Worker cases passed. The counts include the focused comparison once. Two adjacent Ghost checks passed unchanged on isolated retries. In the single-click pagination case the questioner’s local sign-in failed before pagination. The middle-reply case missed its landing position by 123.52 pixels. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late page](G15d-pending-sort.md#late-page-decision) and [unsaved edit](G15d-reply-draft.md#draft-loss-decision) observations remain open for maintainer decisions.

The comparison covers an immediate visit while both messages show “Just now”. Delayed openings, other roles, changes by another staff member, additional replies, full keyboard order, assistive technology and notifications remain separate. No exception was approved. [Release review](../sessions/phase-9.md) stays blocked.

## Restoring from the thread

The pinned [Show command](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-thread-list.tsx#L112-L133) calls [useShowComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/comments.ts#L169-L183), which publishes the reply and invalidates moderation queries. The [Worker mutation](../../apps/worker/src/admin/comments.tsx) invalidates the staff comment queries. This visit checked the control without activating it.

Repeat the same hidden answer visit, then choose **Show** in the thread. Compare the write, invalidations and subsequent discussion reads, panel and selected row, counts, focus, report, permissions and fresh reader views. Return to the original Source tab and compare it before and after a reload. Keep additional writes, other filters, changes from a second staff session and notifications separate.
