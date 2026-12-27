# Sorting a discussion after following a link

[Phase 8.5 · #147](https://github.com/lukonik/ghostflare/issues/147) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #138, #145 and #146.

**Choosing Newest or Oldest keeps the reader at the sorting menu.** The address still points to the original question or answer. Reload returns to Best and highlights the message again.

## Paired observations

The [comparison](../../packages/parity/test/linked-sorting.test.ts) ran on Ghost 6.85.0 with SQLite and [both local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds), then on the built Worker with local D1. Each isolated Source publication used **All members** and loopback mail. The [fixture](../../packages/parity/paged-discussion.ts) published a tall public article at each width. One free subscriber had 41 questions with equal scores, one second apart. A second free subscriber answered question 22.

Each build passed 16 journeys in Chrome. A guest and the questioner opened the question and answer links at 1280 × 800 and 390 × 844. Each choice started with a fresh visit. Both readers also checked the three pages through the member API.

| Action | Ghost and corrected Worker |
| --- | --- |
| Open either link | HTTP 200. Best requested pages one and two. The first 40 questions appeared in order with the answer under question 22. The count included all 42 messages. **Load more (1)** was available. Only the linked text was centered and marked. |
| Wait for the mark to fade, scroll to the menu and choose Newest | One read of page one with `created_at desc`. Questions 1 through 20 appeared. The linked thread remained on page two. |
| Choose Oldest on a fresh visit after the mark fades | One read of page one with `created_at asc`. Questions 41 through 22 appeared. The answer followed question 22 exactly once. |
| Check both sorted views | Both reads returned 200. The menu showed the chosen order. **Load more (21)** was available. The count remained 42. No other discussion request, highlight or unavailable notice appeared. The address and vertical scroll offset stayed unchanged. |
| Reload either view | HTTP 200. Both pages returned in Best order. The original question or answer was centered and highlighted again. |

The test positions the sorting button 260 CSS pixels from the top of the article viewport before selection. It compares the outer page’s scroll offset exactly before and after the click, including the frame offset when positioning the menu on Ghost. The [landing check](../../packages/parity/comment-links.ts) takes two matching measurements within six pixels of the viewport center. The captures preserve the position reached by the browser.

## Source and correction

[Ghost’s sorting form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/sorting-form.tsx#L20) changes the order. [`setOrder`](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72) replaces the list and pagination with page one. [The navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L266) remembers the previous destination. The [upstream sort tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L716) exercise order changes. This comparison adds the preceding [direct link to a later page](G15d-paged-question.md).

On [8647988](https://github.com/lukonik/ghostflare/commit/86479886683a747aa287b15df33e35f67a30e77f), Newest failed the first-page request check. A separate observation of the guest’s question link at both widths showed that Newest fetched the target and page two, displayed 41 messages and offered only one more question. Oldest read just page one but still marked the question and moved the reader. At 1280 pixels the vertical offset changed from 2,195 to 4,476 on Newest and to 4,254 on Oldest. At 390 pixels it changed from 2,103 to 4,253 and 4,041 respectively.

The [Worker](../../apps/worker/src/source/comments.js) now ends the previous navigation when a sort succeeds. It keeps the first sorted page and clears the old highlight without following the fragment again. A fresh load still follows the link.

## Review and limits

Independent code review found no blocking issue. Sorting while the highlight is active or while the fragment changes, keyboard order, deletion fallback, other pagination, longer threads, rich edits, pending saves, moderation and notifications remain separate. Keep [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) open. No new exception.

The initial comparison passed on both Ghost clients and the corrected Worker. Independent visual review sampled eight of 32 matched sets and found that newly displayed Ghost rows were still fading in on Oldest. The test now checks for a repeated mark before waiting for the rows to reach full opacity, then captures the result and checks for a mark again.

During recapture the pinned client timed out reading the remaining count and passed on retry. The packaged client timed out on different attempts waiting for row opacity, the initial mark, a response and a reload. In a further packaged run the desktop guest’s question on reload after Oldest missed the center by 2,552.36 pixels. The reason for that landing remains unconfirmed. The Worker and pinned client both passed the full comparison with the opacity check.

During [ADR 0014 escalation](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff) the architecture reviewer reproduced the reload timeout after 29 captures. The final test runs Newest and Oldest on separate publications so either order can be reproduced independently. It allows 30 seconds for article navigation and the sort response and five seconds for the row fade before capture. The landing tolerance, highlight checks, order, page counts and exact scroll comparison are unchanged.

The final visual review sampled four sets of three and four more Ghost and Worker pairs. Both previously faded rows were fully visible. Compare `questioner-question-Oldest-sorted-390` and `guest-answer-Oldest-sorted-1280`. The same target was highlighted on reload with about one to two pixels of vertical difference in sampled views such as `questioner-answer-Oldest-reload-1280`. The screenshots do not show the open menu or keyboard focus.

**Changing the fragment to an unloaded thread needs a separate comparison.** [Ghost’s fragment handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L204) records the destination and checks for an existing row. [Automatic pagination on entry](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L331) uses the initial address. The Worker also looks up missing targets on fragment changes. Compare an article opened without a fragment, the same page after a link to question 22 or its answer, manual pagination and reload. As a control, load page two after Newest without changing the link. These are source findings. This comparison ended each sorted visit with a reload.

A second independent finding concerns a new top-level question after following a link. Ghost’s [add action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L112) prepends the new question and sets a scroll target. The Worker refreshes the current pages. The resulting order, page boundary and landing need paired evidence.

## Reproduce

Follow [reference setup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and the [focused commands](../../packages/parity/README.md#sort-a-discussion-after-following-a-link). The pinned client and the Worker detected an extra page in a copy of the observed requests on both sorts. The final Newest and Oldest cases passed on each of the three builds, including the packaged client’s earlier reload case. All 96 screenshots came from these six passing runs.

Use the [adjacent commands](G15d-staff-replies.md#reproduce) with this group.

```powershell
$group = @("test/paged-question.test.ts", "test/paged-answer.test.ts", "test/edit-answer.test.ts", "test/comment-sorting.test.ts", "test/edit-comment.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts", "test/unavailable-comment.test.ts")
```

Follow the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce). For the unconfigured Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) and run the suite serially with the same compile cache, `CI=true` and the default timeout.

**Verification.** The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Typecheck first caught a test helper that needed an array copy and `reverse()` for the workspace target. The isolated Ghost client warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about large chunks. All 25 content observations agreed. All 130 Worker tests passed at the default timeout. The unconfigured preview took 10.123 seconds in diagnostic warmup and 3.624 seconds in the serial suite.

The adjacent runs covered 18 shared cases and two Worker-only cases. Ghost passed 17 shared cases in the group and skipped deletion focus and the pending page read. The nested reply count poll timed out on Ghost and passed alone. The Worker group passed 18 of 20. Two polls timed out while checking unavailable comment opacity and the middle reply text. A separate unavailable comment run missed the landing by 924.48 pixels. Both files then passed together on the unchanged build during independent diagnosis. Neither test changes the sort order. The cause of the intermittent failures remains unconfirmed.

The first serial database run passed 187 of 188 tests. The large newsletter directory case timed out. A second run passed 183, with timeouts in the directory, search index, post setup and subscription setup. With the browser suites stopped, 185 passed. A newsletter setup hook, the large directory and the 10,000-post search still timed out. During independent diagnosis both affected files passed all 12 tests at default limits in 11.73 seconds. These fixtures use [isolated D1 migrations](../../packages/database/test/d1.ts) and do not load the Source client. All 188 cases have passing results across attempts. To repeat the last check, run `pnpm --filter @ghostflare/database test test/newsletter-directory.test.ts test/search-index.test.ts --maxWorkers=1 --reporter=verbose`.

All 233 migration checks passed. The inventory covered 10,202 paths in 69 groups with no missing or duplicate entries. Repeated regeneration preserved the manifest. Independent inventory review removed only the four operations and associated issue, evidence and review for #147 from an in-memory copy and recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 708 operations and 104 files.
