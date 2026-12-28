# Show comment on a reloaded Source answer

[Phase 8.5 · #191](https://github.com/lukonik/ghostflare/issues/191) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #139, #141, #143, #144, #176, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189 and #190.

[Batch 145](https://github.com/lukonik/ghostflare/blob/ec3f3de3dbd7f7b9ad743ccefcdbda830f73877e/migration/sessions/phase-8.5.md#resume) assigned [restoration from the redacted row](G15d-revisit-answer.md#show-comment-on-a-redacted-answer). The [Playwright comparison](../../packages/parity/test/source-moderation.test.ts) uses an owner signed in only to Admin. Each width starts with a separate public article under **All members**. Two free subscribers who can comment use separate browser contexts. The owner shares the questioner’s synthetic address. All sign-in messages stay in the local mailbox.

## What the owner saw

Both local Ghost clients and the Worker agreed on the following sequence.

Ferry Passenger asked “Which pier?” Harbor Reader posted an answer containing two links. Ferry Passenger replied “Thank you.” to the answer and reported it once. The owner followed **View on post** from the Admin thread, let the initial highlight fade and chose **Hide comment** on Source.

| Step | Owner’s view at 1280 × 800 and 390 × 844 |
| --- | --- |
| Hide in the open tab | The count fell from three to two. Both links remained visible at 30% opacity. The question and response stayed at full strength. |
| Reload the answer link | “The linked comment is no longer available.” appeared above the discussion. The answer kept its author, permalink, **Hidden for members** and menu. Its text and links were absent. The response remained under the answer. There was no mark. |
| Choose **Show comment** on that row | The count returned to three. The two linked phrases pointed to `/maps/` and `/updates/` in order. All three messages were at full opacity. The answer regained its reaction and reply buttons. **Hide comment** returned. The unavailable notice stayed visible. The restored answer had no highlight. |
| Reload the same link again | The notice disappeared. Only the restored answer highlighted, then the mark faded. The author, links, response, controls and count remained. |

The owner used the pointer on desktop and Enter on the phone to hide and show the answer. The address kept the answer fragment. The owner saw **Sign up now** and no member composer. The published answer menu on the client built from the pin includes **Copy link**. The [packaged client](G15d-saved-comment.md#two-client-builds) omits it. Both offer **View in admin** and **Show comment** on the hidden row.

## Writes, reads and reader privacy

- Each change sent one JSON PUT with the selected ID and new status to the Admin comment endpoint. Both returned 200 and invalidated the post discussion, parent replies and answer detail in order. Show followed with one GET on that same ID without a member UUID. It returned the published HTML, one direct response and one report. The two article reloads each requested the first staff page in Best order with a limit of 20. The staff page still contained the answer body while the fragment showed no text.
- Fresh guest and subscriber visits ran before Hide, after Hide, after the hidden link reload and after Show. While hidden, all three saw a placeholder with the published response below. The public listing and detail responses returned a null body and `[removed]` snippet. Neither the raw article nor these responses included the answer’s links. After Show, the links and original snippet returned. Private addresses, report ID, report counts and commenting permissions stayed out of the public discussion responses.
- The readers’ moderation attempts returned 403 at all four stages. Both subscribers kept their posting controls. The guest had no composer or moderator menu. The original report detail stayed intact. Only the answer’s status changed in the report queue during hiding. The [thread fixture](../../packages/parity/admin-thread-fixture.ts) checked both members’ commenting permissions and the original response relationship before and after moderation. The denied thread and discussion requests also returned 403.

## Why the notice stays

Ghost’s [menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/admin-context-menu.tsx#L99-L123) dispatches [showComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L214-L258). The [Admin bridge](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/admin-auth/message-handler.js#L18-L51) handles the status update and detail request. The action replaces the reply and increments the count. The [initial lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L348-L366) sets the [notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/content.tsx#L109-L117) independently. [Navigation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L318-L339) distinguishes reaching the notice from highlighting a target. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L274-L300) hides and shows the reply without an intervening reload.

The [Worker at ec3f3de](https://github.com/lukonik/ghostflare/blob/ec3f3de3dbd7f7b9ad743ccefcdbda830f73877e/apps/worker/src/source/comments.js#L1277-L1303) refreshes the displayed fields, replaces the row and updates the count. Its [initial fragment handling](https://github.com/lukonik/ghostflare/blob/ec3f3de3dbd7f7b9ad743ccefcdbda830f73877e/apps/worker/src/source/comments.js#L1620-L1631) determines whether to highlight the answer or show the notice.

## Reproduce

Follow the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#show-a-hidden-answer-from-its-reloaded-source-link). Use the packaged Comments UI 1.6.0 first, then the one built from the pin with local Ghost 6.85.0 and SQLite. The Worker uses local D1 and its own discussion client. Use each publication’s IDs, dates and URLs.

Run the [five adjacent groups](G15d-view-on-post.md#reproduce) with the pinned bundle. For each site, add the following command after the inner group loop to cover the remaining three files. It excludes the focused case already run above. Groups with separate ports can run independently. Keep both targets for the same file on separate runs.

```powershell
pnpm parity test/view-on-post.test.ts test/source-moderation.test.ts test/view-in-admin.test.ts -t "^(?!.*Show a hidden answer from its reloaded Source link)" --reporter=verbose
```

Run the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [warm preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

Both the pinned Ghost client and the Worker detected 14 deliberate changes. At each width the comparison substituted the old count after Hide, reversed the notice and substituted the full text on the hidden fragment, then inverted notice and mark observations in place and after reload. An early version of the test tried to inspect the Show responses after navigating away. Chromium discarded the response bodies. The comparison now checks those responses before the next navigation.

## Independent review

The code reviewer verified the owner’s exact write, detail read, invalidation header, reader privacy, report, subscriber permissions and both restored states. The other cases keep their original ports, capture folders and assertions. Review found no blocking issue. The existing application matched the tested behavior, so this batch changed the comparison and evidence only.

The visual reviewer checked all 46 pinned Ghost and Worker pairs across 23 scenes at both widths in the ignored `packages/parity/test-results/show-answer/` directory. Of the 46 packaged captures, 38 were byte-identical to the corresponding pinned captures. The reviewer inspected the other eight directly.

- Compare the `owner-fragment`, `owner-restored` and `owner-reload` files. The notice, count, links and nested response agreed at each step. The `guest`, `author` and `reader` captures agreed on the placeholder during hiding and the restored answer afterward.
- On the phone, Ghost clips the right edge of the menu in `owner-fragment-menu-390`, `menu-hidden-390`, `menu-restored-390` and `menu-reload-390`. The Worker fits the menu inside the viewport. The packaged client omits **Copy link** on the published answer in `menu-before`, `menu-restored` and `menu-reload` at both widths.
- The `owner-highlight` captures show yellow text backgrounds at different scroll positions and stages of fading. The browser assertion checks which message is marked and that the mark disappears. The captures cannot establish exact timing or focus. Small positional differences remain, with a larger vertical offset on the desktop fragment. Exact offsets, phone menu placement and full keyboard and assistive technology behavior stay open.

Independent inventory review confirmed 12 operations on 12 pinned paths, seven in Comments UI and five in Ghost. Removing the #191 records recovered the previous manifest exactly. This case extends an existing comparison file. No new audit proposal or exception was added.

## Verification and limits

The focused case passed on the packaged client, pinned client and Worker. Counting the focused case once, 40 files passed 97 shared comparisons on each site and eight additional Worker comparisons. These totals include the observations on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision). Those decisions remain open.

- Pin, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The client tools warned about pnpm settings, the Node range for `i18next-parser` and Vite configuration compatibility. The Worker build warned about large chunks.
- The 25 content observations matched. All 193 database and 130 Worker tests passed. During concurrent browser runs the preview warm-up exceeded 20 seconds. With those runs finished, it passed in 2.696 seconds. The default preview took 1.667 seconds in isolation and 1.681 seconds in the full serial run. No timeout or assertion in the repository changed.
- PowerShell expanded two single filenames into characters when passed through a variable. The resulting extra discussion run was stopped and excluded. The explicit editor filename passed all 12 Worker cases. The first default preview command ran the whole suite. Its preview passed in 1.675 seconds. The isolated and full runs above used explicit commands and the totals exclude duplicates.
- Inventory and manifest regeneration and verification retained 10,202 paths in 69 groups with six pending decisions. All 316 migration tests passed. The release index retained 37 historical scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 1,060 operations and 122 files.

This comparison covers one staff-only owner and a reported answer with one published response. Other roles, simultaneous member and staff sessions, failures after the write, additional moderation, concurrent changes, sorting, off-page discussions, hosted invalidation and notification delivery remain separate. [Release review](../sessions/phase-9.md) remains blocked.

## Moderating the question

The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L254-L272) also hides and shows a top-level comment. Ghost’s [status actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L258) handle a root and its replies separately. The [Worker menu](https://github.com/lukonik/ghostflare/blob/ec3f3de3dbd7f7b9ad743ccefcdbda830f73877e/apps/worker/src/source/comments.js#L1299-L1305) wires Hide only for replies. Its [fallback](https://github.com/lukonik/ghostflare/blob/ec3f3de3dbd7f7b9ad743ccefcdbda830f73877e/apps/worker/src/source/comments.js#L905-L920) disables the question’s control. The checks above exercise only the answer.

On a fresh article with the same reported answer and response, compare **Hide comment** and **Show comment** on the question in the staff-only owner’s open Source tab. Check both clients’ controls, counts, writes, reads and visibility of each message. Compare fresh reader visits before, between and after the actions, including reply context, both links, the existing report and subscriber permissions. Keep pinning, further moderation, reload while hidden, failures after a successful write and notifications separate.
