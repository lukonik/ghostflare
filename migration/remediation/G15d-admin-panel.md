# Moving between threads in Admin Comments

[Phase 8.5 · #182](https://github.com/lukonik/ghostflare/issues/182) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #143, #176, #178, #179, #180 and #181.

**The reply count opens the next level of the conversation.** A link above the answer takes the owner back to the question. Each link adds a history entry. Closing the panel replaces only the current entry, so Back can reopen an earlier thread.

## Paired results

[Batch 136](https://github.com/lukonik/ghostflare/blob/5c3dd4610cd95541fd22a5e03ce16744018f157d/migration/sessions/phase-8.5.md#resume) assigned [navigation inside the panel](G15d-admin-context.md#navigating-inside-the-panel). The [Chrome comparison](../../packages/parity/test/admin-panel.test.ts) ran first on Ghost 6.85.0 with SQLite and both local Comments UI 1.6.0 builds, then on the Worker with local D1. The packaged and source-built reader clients use the same Ghost Admin. At 1280 × 800 and 390 × 844, [two free subscribers](../../packages/parity/discussion-fixture.ts) used plain URLs on a fresh public Source article under **All members**. Sign-in mail stayed local. Ferry Passenger asked “Which pier?”, Harbor Reader replied with two article links, and Ferry Passenger responded “Thank you.” and reported the answer once.

| Owner action | Visible thread | Focus | New Comments GETs |
| --- | --- | --- | --- |
| Follow **Which pier?** from the answer in the main list | Question and reported answer | Close | 2 |
| Select the answer’s reply count inside the panel | Answer and “Thank you.” | Panel | 2 |
| Follow **Which pier?** above the selected answer | Question and reported answer | Panel | 0 |
| Press Back three times | Answer, then question, then list | Panel, panel, document body | 0 |
| Repeat the three links with Enter | Question, then answer, then question | Close, panel, panel | 0 |
| Press Escape | Main list | Document body | 0 |
| Press Back and choose Close | Answer, then list | Close, then document body | 0 |

Both Ghost runs and the corrected Worker agreed at both widths. Every thread address ended in `#/comments?thread=is%3A{selected-id}`. Dismissal returned to `/ghost/#/comments`. The right panel kept **Thread**, the article title and “The morning ferry leaves at seven.” The answer kept both links to `/maps/` and `/updates/`. Only the selected answer showed a parent link. When it appeared below the question, it carried one red report flag. As the selected message it showed zero, consistent with the [single-read projection](G15d-admin-thread.md#staff-reads-and-retained-state).

The owner reached the answer’s count with seven Tabs from Close. **View replies** appeared on focus and hover. After Enter, the first Tab focused Close and the second reached the question link. Both links had the same visible keyboard outline. The question link darkened on hover.

## Requests and retained state

The [shared checks](../../packages/parity/admin-thread-fixture.ts) build expected responses using each site’s own IDs, UUIDs, article URL and timestamps. Each new selection made one detail GET and one ascending flat browse GET for the immediate replies. The question had two replies in total and one direct answer. The answer had one direct response. The exact URLs, includes, response bodies and single-page metadata agreed with the [two staff request pairs](G15d-admin-context.md#requests-and-retained-state). Repeated navigation used the same four reads. No browser comment or member write occurred.

The owner could read both threads. All four paths returned 403 and `NoPermissionError` for each of the guest, questioner and answering subscriber. The original report, filtered staff queue and guest discussion matched after dismissal. Neither the guest nor subscriber responses contained the report ID, report counts or subscriber email addresses. Fresh subscriber visits retained the composer, action menus, votes and reply controls.

## Correction and review

The [upstream acceptance case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L80-L108) follows the count and looks for the parent link. This comparison follows it back, exercises both keyboard paths and checks history. [CommentMetrics](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-metrics.tsx) uses a link for the positive count. [CommentRow](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-thread-list.tsx#L84-L99) supplies the return link. [CommentsList](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comments-list.tsx#L78-L106) removes the thread parameter on dismissal.

In Chrome, [the original Worker](https://github.com/lukonik/ghostflare/blob/5c3dd4610cd95541fd22a5e03ce16744018f157d/apps/worker/src/admin/comments.tsx#L101-L120) used a solid two-pixel outline on the focused reply count. Both Ghost builds used the browser’s one-pixel automatic outline. [CommentMetrics](../../apps/worker/src/admin/comments.tsx) now uses the automatic outline inside the panel. Main list styling is unchanged. Independent code review found no defects and confirmed that the [main list comparison](../../packages/parity/test/admin-context.test.ts) retains its assertions after sharing the panel and response checks. Independent visual review compared all 54 captures, including the focused count, the parent link, keyboard return and the reopened answer. It found no remaining visible difference in these panel states.

## Reproduce

Follow the [reference instructions](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [comparison commands](../../packages/parity/README.md#navigate-inside-the-thread-panel). For the original failure, run the comparison with only [the original comments.tsx](https://github.com/lukonik/ghostflare/blob/5c3dd4610cd95541fd22a5e03ce16744018f157d/apps/worker/src/admin/comments.tsx) in place of the revised file in a disposable copy. Rebuild before testing each version. Expect **Keyboard outline on replies-metric** to fail on the original build.

Changed mode used the current thread address in place of each observed link destination. The pinned client and the Worker caught both wrong addresses at both widths. The actual links still worked and both restored checks passed. Inspect `{packaged,ghost,worker}-{count-hover,parent-hover,returned,back-answer,count-keyboard,parent-keyboard,keyboard-return,reopened,closed}-{1280,390}.png` under the ignored `packages/parity/test-results/admin-panel/` directory.

For the adjacent comparisons, run the [35 files from #181](G15d-admin-context.md#reproduce) with `admin-context` added to the group containing `admin-thread`. Run `test/admin-context.test.ts` separately with `--mode changed` and again without it on both sites. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and the [offline preview and serial Worker suite](G05f-read-more.md#worker-preview-startup) with `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.

## Verification and limits

Across 37 files, the new case and 86 adjacent cases passed on each publication after retries. Eight additional Worker cases passed and were skipped on Ghost. Both sites also detected all four changed selections in #181 and passed after restoration. Two adjacent Ghost checks required retries.

- The phone check for [Copy link](../../packages/parity/test/saved-comment.test.ts#L202) timed out after Back while waiting for the menu item. It passed on its own and again with all 17 shared cases in its group.
- A [restored comment](../../packages/parity/test/unavailable-comment.test.ts) landed 345.36 pixels from the viewport center. The check requires less than six pixels. The entire file passed in isolation.

Both retries used the same pinned client, assertions and timeouts. The cause of the two initial failures is unconfirmed. The Worker passed both checks on the first run.

The reference pin, startup, smoke and shutdown passed. Both frozen installs and builds passed, as did typecheck, lint and formatting. The 25 content observations agreed. All 192 database tests and 130 Worker tests passed serially. The unconfigured preview served the home page with 200 and returned 503 for Admin setup. It took 4.224 seconds with a fresh compile cache and the diagnostic timeout, 2.820 seconds alone at the default timeout and 2.527 seconds in the suite. Warnings concerned pnpm settings, a dependency’s Node range, SQLite and bundle sizes.

All 280 migration tests passed. Repeated generation verified 10,202 paths across 69 groups with six pending decisions. Independent inventory review confirmed 12 operations on 12 paths in four groups. Removing only #182’s assignments, evidence, reviews and operations reproduced the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 929 operations and 119 comparison files.

The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [unsaved edit](G15d-reply-draft.md#draft-loss-decision) remain open for maintainer decisions. Surrounding navigation, dashboard layout, date filters and page size differ. These results do not establish screen reader output, forced colors, slow font loading, other staff roles, direct entry, other panel actions, pagination, cache expiry, simultaneous changes, failed reads or notifications. No exception was approved. [Release review](../sessions/phase-9.md) remains blocked.

## Opening a reply on Source

The [panel menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-menu.tsx#L62-L81) offers **View on post** for each message with an article URL. The [earlier menu comparison](G15d-reported-answer.md) checked the label and focus in the main list. It did not follow the link from the panel. On the same fixture, compare the selected answer and its immediate response by pointer and keyboard. Check the new tab, exact article and fragment, highlighted message, reader access without a member sign-in, focus on return, retained panel, report and discussion. Keep other actions, unpublished content and off-page replies separate.
