# Opening a reply on Source from the Admin thread panel

[Phase 8.5 · #183](https://github.com/lukonik/ghostflare/issues/183) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #138, #143, #144, #176, #178, #179, #180, #181 and #182.

**View on post opens the selected reply in a separate tab.** Closing it returns focus to the same menu button in Admin. A staff-only owner sees the invitation to join the discussion as well as the moderator menu. Signing in to Admin does not sign the owner in as a reader.

## Paired results

[Batch 137](https://github.com/lukonik/ghostflare/blob/6cd5fc6cec29a2c91854e4812a1eacccf1dc8f63/migration/sessions/phase-8.5.md#resume) assigned [the two links in the panel](G15d-admin-panel.md#opening-a-reply-on-source). The [Chrome comparison](../../packages/parity/test/view-on-post.test.ts) ran first on Ghost 6.85.0 with SQLite, once with the packaged Comments UI 1.6.0 and once with a build from the pin. The Worker used local D1. The staff browser context supplied each Ghost client locally to the new tabs. All mail stayed local.

At 1280 × 800 and 390 × 844, two free subscribers [created a discussion](../../packages/parity/discussion-fixture.ts) on a fresh public Source article under **All members**. Ferry Passenger asked “Which pier?” and reported Harbor Reader’s linked answer once. The owner and Ferry Passenger used the same synthetic email in separate browser contexts. The owner selected the answer’s reply count in Admin.

| Starting in the answer panel | Keyboard route to Comment actions | Highlight in the new tab |
| --- | --- | --- |
| Harbor Reader’s selected answer | Six Tabs from Close | “Check the route first and the route again.” including both links |
| Ferry Passenger’s immediate response | Two Tabs from the first trigger after returning | “Thank you.” |

At both widths, both Ghost clients and the Worker showed **View on post**, **View member** and **Disable commenting** in order. Enter focused the first item. Enter again opened the tab. Pointer activation took the same route. Each visit opened one new tab with HTTP 200, no opener and an empty referrer. The exact address was `/sunday-crossing-{width}/#ghost-comments-{message-id}` on the current publication. The article showed its title and “The morning ferry leaves at seven.” The comparison measured the linked paragraph within six pixels of the viewport center without repositioning the page. The mark covered only that message and then disappeared. The address stayed intact.

On each return the [panel checks](../../packages/parity/admin-thread-fixture.ts) found the original selected answer, parent snippet, two links and direct response. Focus returned to the originating **Comment actions** button. The panel used one detail GET and one flat browse GET across the four visits per width. Both responses matched the independently constructed thread documents. The guest and both subscribers received 403 and `NoPermissionError` on both paths. The report detail, flagged queue, guest discussion and both subscribers’ controls remained unchanged. The staff browser sent no Admin or reader comment writes.

## Staff and reader access

The [upstream browser check](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/e2e/tests/admin/comments/comment-moderation.test.ts#L29-L53) opens a comment from the list. Inside a thread, [CommentMenu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-menu.tsx#L62-L85) uses each row’s own ID. [Reader navigation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L124-L136) centers and highlights the linked message.

The member and session endpoints each returned 204 for the owner and the guest. Both saw three comments, **Sign up now**, Like, Dislike and Reply. Neither saw a composer or either subscriber’s email in the discussion. Only the owner had a menu beside every comment. This matches the [staff-only upstream fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L85-L118).

Ghost’s [staff check](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L160-L216) can finish after the highlight appears. The test checks the settled controls. Ghost used its [authentication frame](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/admin-auth/message-handler.js#L40-L51) to read `users/me/?include=roles` and the first Admin comments page. With an initial fragment the pinned client keeps the public messages it already loaded.

The [original Worker](https://github.com/lukonik/ghostflare/blob/6cd5fc6cec29a2c91854e4812a1eacccf1dc8f63/apps/worker/src/source/comments.js#L1151-L1173) omitted all three menus for the owner. [Source](../../apps/worker/src/source/comments.js) now shares one uncached same-origin role lookup among published rows for a visitor without a reader session. It accepts Owner, Administrator and Super Editor. A denied or failed lookup gives no staff menu. Only the role decision is needed. The Worker skips the additional staff browse, keeps the public results and leaves the shared article HTML free of staff identity.

On the answer and response the packaged client showed **View in admin** and **Hide comment**. The pinned build and Worker also showed **Copy link**, as in [#133](G15d-saved-comment.md). Each reverse link used `/ghost/#/comments/?id=is:{message-id}`. The comparison checks that address without following it. The availability of Hide differs as detailed below.

## Reproduce

Use the [reference instructions](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [comparison commands](../../packages/parity/README.md#open-an-admin-reply-on-source). To reproduce the original failure in a disposable copy, use the Worker at [6cd5fc6](https://github.com/lukonik/ghostflare/commit/6cd5fc6cec29a2c91854e4812a1eacccf1dc8f63) with the new comparison and its [local client helper](../../packages/parity/comment-fixture.ts). Rebuild. Expect **Actions after staff lookup** to fail on the first answer because each row lacks its fourth button.

The focused captures under the ignored `packages/parity/test-results/view-on-post/` directory use `{packaged,ghost,worker}-{answer,response}-{keyboard,pointer}-{menu,article,settled,access,return}-{1280,390}.png`. Compare the same message, input method, state and width. Changed mode swaps the fragment on a disposable copy of each new tab’s address. It leaves the actual link and navigation intact.

For the adjacent comparisons, keep the pinned bundle and run these groups on each site. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [offline preview and serial Worker checks](G05f-read-more.md#worker-preview-startup) with `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.

```powershell
$groups = @(
  "deep-replies pending-sort"
  "edit-comment repeated-pagination report-comment suspended-report reported-answer report-details admin-thread admin-context admin-panel"
  "comments-api comments-browser discussion-prompts member-portal comment-access comment-post staff-replies reply-reads saved-comment first-comment comment-sorting edit-answer"
  "answer-fragment linked-sorting middle-reply nested-reply paged-question permalink-reply unavailable-submission"
  "first-reply linked-submission paged-answer parent-link submission-pagination unavailable-comment unloaded-fragment"
)
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    foreach ($group in $groups) {
      $files = $group.Split(" ") | ForEach-Object { "test/$_.test.ts" }
      pnpm parity @files --reporter=verbose
      if ($LASTEXITCODE) { throw "Check the comparison output for $group" }
    }
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

## Verification

The packaged client passed the new comparison. On both the pinned client and the Worker the changed runs caught all eight incorrect fragments here and all four incorrect destinations in [#182](G15d-admin-panel.md). Both comparisons passed again after restoration. Across 38 files, the focused case and 87 adjacent cases passed on each site. Eight more cases ran only on the Worker and passed.

Independent visual review covered all 120 staff captures. The panel text, nesting, menu choices and focused button matched. The article highlighted the chosen message and cleared the mark on every client. The reviewer confirmed the mobile clipping, Copy link and Hide differences. The surrounding Admin list typography and navigation, Source footer and vertical spacing also differ. The browser assertions verify tab behavior, focus and guest access. There are no separate guest captures.

The upstream pin, reference startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. The pinned build reported pnpm setting warnings, an `i18next-parser` Node range warning, Vite configuration compatibility advice and plugin timings. Vite also reported large Worker client chunks. All 25 content observations agreed. All 192 database tests and 130 Worker tests passed. The local preview check took 3.303 seconds with the warm-up allowance, 3.219 seconds with the default timeout and 2.177 seconds in the serial suite.

All 284 migration checks passed. Independent inventory review verified 14 distinct paths in four groups, ten port and four replacement records. Removing only these additions restored the previous manifest data. Regeneration covered 10,202 paths in 69 groups without missing or duplicate paths. Six decisions remain pending. The historical release audit still has 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation now covers 943 operations and 120 comparison files.

## Limits

The phone discussion menu extends past the right edge of Ghost’s frame. The Worker keeps the menu inside the column. This [earlier difference](G15d-saved-comment.md#review-and-limits) remains open. The surrounding Admin dashboard, footer, other roles, simultaneous staff and reader sessions, off-page replies, a direct initial Admin link, reverse navigation, unpublished posts, delayed fonts, notification delivery and precise animation timing remain outside these results. No exception was approved. [Release review](../sessions/phase-9.md) remains blocked.

## Hide and Show on Source

Independent code review found that an early Worker change would have reloaded the public list after hiding a reply. The last reply would then disappear and the owner could not restore it in place. That change was removed before publication. The reviewer confirmed the revised menu sends no moderation writes. The comparison explicitly records **Hide comment** as enabled on Ghost and disabled on the Worker. Staff can still moderate in Admin. Source pinning also remains separate.

The [upstream reply test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/admin-moderation.test.ts#L274-L310) expects **Hidden for members** and then **Show comment**. The [two actions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L174-L255) retain the hidden row and read the restored comment again. Compare these actions on “Thank you.” in the same owner’s article without a reload. Check the staff requests, count, visible message, links, fresh guest and subscriber reads and retained report before, during and after hiding. Keep hidden parents, pinning, other moderation and simultaneous staff and reader sign-in separate.
