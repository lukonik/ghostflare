# Revisiting a hidden Source answer as staff

[Phase 8.5 · #190](https://github.com/lukonik/ghostflare/issues/190) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #139, #141, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188 and #189.

## Paired results

[Batch 144](https://github.com/lukonik/ghostflare/blob/415e63bf6687557c4238bd8a8d21b8d0362a21c9/migration/sessions/phase-8.5.md#resume) assigned [fresh staff visits while an answer is hidden](G15d-restore-thread.md#revisiting-a-hidden-answer). The [Playwright comparison](../../packages/parity/test/source-moderation.test.ts) ran on local Ghost 6.85.0 with SQLite, first with packaged Comments UI 1.6.0 and then with the client built from the pin. The Worker used local D1. Both widths used fresh articles, **All members** and loopback mail.

On a public article, Ferry Passenger asked “Which pier?” Harbor Reader answered with two links. Ferry Passenger replied “Thank you.” to that answer and reported it once. Both were free subscribers who could comment. The owner used the same synthetic address as the questioner in a separate browser context with only a staff session. From the Admin thread the owner chose **View on post** and then **Hide comment** on the answer.

| Owner visit while hidden | Both Ghost clients and the revised Worker at 1280 × 800 and 390 × 844 |
| --- | --- |
| Original tab after Hide | The answer dimmed to 30% opacity. The count fell from three to two. The two links and published response stayed visible. |
| Fresh tab at the plain article | The answer showed both linked phrases, in order, pointing to `/maps/` and `/updates/`. There was no unavailable notice. The question and response remained at full opacity. |
| Reload the plain article with a simulated 500 on the staff discussion read | The role lookup succeeded. The answer text and both links disappeared. The author, permalink, **Hidden for members** label and menu remained. No unavailable notice appeared. |
| Reload the original tab at the hidden answer fragment | A successful staff read returned the complete answer. The page still omitted its body and links, and showed “The linked comment is no longer available.” There was no highlight. The published response stayed under the answer. |

On all three fresh loads the owner saw **2 comments**, **Sign up now** and no member composer. The answer kept the author’s name, permalink and just one menu button. Its menu offered **View in admin** and **Show comment**. The question and nested response retained their reaction, reply and menu buttons. The test centers the discussion for captures. It does not compare exact scroll offsets.

## Requests and restoration

Each fresh load read `/ghost/api/admin/users/me/?include=roles` once and then requested page one of the post’s staff discussion once, in Best order with a limit of 20. The [client](../../apps/worker/src/source/comments.js) sends neither a member ID nor a write on those visits. Both successful staff responses retained the hidden HTML, one report, one direct reply and the original response snippet. The question’s staff counts included both replies and one direct reply. The visible discussion total still came from the public count.

The owner followed **View in admin** from the reloaded fragment and opened the selected answer’s one reply. In the [Admin thread](../../packages/parity/admin-selection.ts), **Show** sent one PUT for the answer ID and `published` status. Both Hide and Show returned 200 and the three invalidation paths for the discussion, parent replies and answer. Three initial reads and three refreshed reads surrounded the write. Close and Back kept one selected answer with one report, without another discussion read. The [thread detail](G15d-admin-thread.md) omits the report count and the panel displayed zero. The report detail and queue returned to their original values.

- Fresh guest and subscriber visits ran before Hide, after Hide, after the owner’s three visits and after Show. While hidden, both public HTML and public discussion responses omitted the two links. Public JSON returned a null body and `[removed]` snippet. Readers saw a placeholder between the question and the nested response. The reader responses omitted the private addresses, report ID, report counts and commenting permissions.
- Across both widths, each client denied 48 nonstaff list, thread and staff discussion reads and 24 moderation attempts with 403. No reader gained staff controls. Both subscribers retained their composers and posting permissions. After Show, all three readers saw all three messages, both destinations and the original reply context again.
- The [fixture](../../packages/parity/admin-thread-fixture.ts) uses each site’s own IDs, dates and URLs. The desktop run used pointer activation. The phone run used Enter for the Admin link, thread and Show, and Escape to dismiss the thread. Focus moved from Close to the panel on Show and to the page body on dismissal. [#189](G15d-restore-thread.md) separately checks a staff reload after restoration.

## Why the visits differ

Ghost’s [initial setup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L317-L366) checks the public target. Its [role lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L160-L216) fetches page one for moderators but keeps the public rows on an initial comment link. [Public serialization](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L136-L152) removes the hidden body. The [moderator row](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L126-L159) still renders the author and controls, and [CommentBody](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L470-L475) renders nothing for null HTML. The [upstream moderation tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L235-L300) exercise visibility and in-place actions. This comparison adds the two entry paths and a failed second read.

The [original Worker](https://github.com/lukonik/ghostflare/blob/415e63bf6687557c4238bd8a8d21b8d0362a21c9/apps/worker/src/source/comments.js#L939-L1020) read the staff page only on comment links. It retained hidden rows only for replies hidden in the open tab. On a fresh plain visit the desktop check found an empty button list on the answer. The surrounding messages still had all four buttons.

The revised Worker shares one role check and first staff read across the rows. It uses only matching hidden reply bodies from that page on a plain visit. On the initial page a hidden reply with a visible descendant can become a moderator row after authorization. A detached row is ignored. A comment link or failed staff page keeps the public redaction, with no empty body element. The shared article HTML, reader API, Admin components and database are unchanged.

## Reproduce

Follow [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and the [focused commands](../../packages/parity/README.md#revisit-a-hidden-source-answer). For the original failure, use a disposable export of [415e63b](https://github.com/lukonik/ghostflare/commit/415e63bf6687557c4238bd8a8d21b8d0362a21c9) with just the revised [test](../../packages/parity/test/source-moderation.test.ts) and [selection helper](../../packages/parity/admin-selection.ts). Build it and run the focused test with `PARITY_WORKER=1`. Expect **Moderator controls on a hidden answer** to fail on the plain visit.

With the pinned bundle, run the [five adjacent groups](G15d-view-on-post.md#reproduce) on each site. In that script, insert the following command **inside** the `foreach ($site in "0", "1")` loop immediately after the inner group loop. The filter excludes the focused case already run separately.

```powershell
pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts -t "^(?!.*Revisit a hidden Source answer)" --reporter=verbose
```

Repeat the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [warm preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Independent review

The code reviewer found no blocking issue with the role check, reply selection, null body, failed browse or reader checks. Review also narrowed the instructions to the owner role, retained the Admin fallback for hidden replies without responses and clarified where to run the extra comparisons for both sites.

The visual reviewer matched all 56 states and widths across 168 PNGs in the ignored `packages/parity/test-results/revisit-answer/` directory. Compare the `packaged`, `ghost` and `worker` prefixes for the same view and width. All 56 pinned Ghost and Worker pairs were inspected. The two Ghost builds had 54 byte-identical pairs. The reviewer inspected both differing packaged captures too.

- In `owner-{plain,failed,fragment}-{1280,390}.png` the byline, answer visibility, label, notice and nested response agreed. In the corresponding `-menu-390.png` captures Ghost clips part of **Show comment**. The Worker shifts the menu left, keeping the labels visible while covering more of the response. Some vertical offsets differ with the scroll position.
- In `menu-before-{1280,390}.png` the packaged client omitted **Copy link**. Both the pinned client and Worker included it. This [known package difference](G15d-saved-comment.md#two-client-builds) applies to the published answer.
- The `guest`, `author` and `reader` captures showed the same placeholder after the private staff reads. The `after-thread` captures showed both links again. The Admin panels agreed on the selected content and controls. The surrounding navigation differs, including a missing Members icon on the Worker phone bar. The Worker’s desktop footer sits lower. The browser checks establish destinations, requests, focus and permissions separately.

## Verification and limits

Both the pinned Ghost client and the revised Worker detected 18 deliberate changes. At each width these inverted the notice and substituted the opposite body visibility for each of the three visits. They also altered the hidden count, selected answer ID and hidden thread body opacity. All three clients passed the unaltered comparison. An exploratory attempt to create a second page directly in a single-page Playwright context failed. The final check opens a separate tab in the staff browser. An early check also expected text from the original tab after a fragment reload. The two Ghost clients established that the response remains visible while the body disappears.

Across 40 files, 96 shared cases passed per site and eight additional Worker cases passed. Those totals include the new case once and the [#131 whitespace](G15d-first-comment.md#whitespace-refusal), [#155 late page](G15d-pending-sort.md#late-page-decision) and [#169 unsaved edit](G15d-reply-draft.md#draft-loss-decision) observations. All three decisions remain with the maintainer.

Both frozen installs, both builds, typecheck, lint, formatting, pin, reference startup, smoke and shutdown passed. The client build reported pnpm settings, a Node range warning for `i18next-parser`, Vite configuration compatibility and plugin timing. Vite flagged large Worker chunks. All 25 content observations agreed. All 193 database tests and 130 Worker tests passed. The offline preview passed warm-up and the isolated default check. It took 2.063 seconds in the serial run.

Independent inventory review confirmed 15 new operations on 15 distinct paths across four groups. Removing the #190 additions recovered the prior manifest exactly. G15d belongs to the original audit proposals, so it needs no entry in the separate list for later findings. The reviewer rechecked and withdrew that initial concern. Regeneration verified 10,202 paths in 69 groups with six pending decisions. All 314 migration tests passed. The historical audit retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,048 operations and 122 files. The new case extends an existing comparison file.

This case covers one staff-only owner, one reported answer, one published response and a fresh first page. Top-level moderation, a hidden reply without a visible descendant, simultaneous staff and member sessions, other roles, sorting while hidden, concurrent changes, other pages, full keyboard order, assistive technology, distributed invalidation and notifications remain separate. No exception was approved. [Release review](../sessions/phase-9.md) stays blocked.

## Show comment on a redacted answer

Ghost’s [Show action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L214-L258) publishes the reply and reads its detail again. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L273-L300) hides and shows a reply without reloading. In this comparison the owner instead started from a fragment with no body and used Admin. The Source menu offered **Show comment** even though there was no body. How the body returns and what happens to the initial notice need a direct comparison.

Use the same reported answer with a published response. Hide the answer as the staff-only owner, reload its fragment and choose **Show comment** there on Source. Compare the write and follow-up read, count, links, reply placement, menu, unavailable notice and highlight before and after reloading the restored link. Recheck the report, fresh guest and subscriber views and both subscribers’ permissions. Keep further moderation, sorting, other roles, other pages, concurrent changes and notifications separate.
