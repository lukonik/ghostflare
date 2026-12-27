# Following an answer beyond the first page

[Phase 8.5 · #145](https://github.com/lukonik/ghostflare/issues/145) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134, #135, #138 and #144.

**The answer now appears under question 22, in its original place.** On [d623d43](https://github.com/lukonik/ghostflare/commit/d623d43d4dd73901ab9e9c7951069d83ea88997b) the Worker put that thread above the first 20 questions. The reader saw 22 of 25 messages. Questions 21, 23 and 24 were missing.

## Paired observations

The [comparison](../../packages/parity/test/paged-answer.test.ts) uses Chrome at 1280 × 800 and 390 × 844 on isolated Source publications. Ghost 6.85.0 ran with SQLite and both [Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds). The Worker used local D1. Sign-in mail stayed on loopback.

For each width, staff published a tall public article under **All members** and added 24 questions for a free subscriber through the Admin API. The questions have equal scores and distinct creation times a second apart. A second free subscriber answered question 22 through the member API. The comparison uses each publication’s own identifiers and checks the order against the dated fixture.

| Action | Ghost and corrected Worker |
| --- | --- |
| Read both pages in Best order | The first page contained 20 questions without replies. The other four and the single answer were on page two. |
| Open the answer address directly | HTTP 200. The answering subscriber saw 25 comments in order without using a pagination control. No further page or unavailable notice appeared. Only the answer was marked. |
| Wait for the mark to fade and open Edit | The answer stayed centered. The editor contained the original text. Changing the crossing time from eight to seven kept the address and vertical scroll offset. |
| Save | The member API returned 200 with the original answer and parent IDs, revised paragraph and edit timestamp. The discussion retained its order, position and address. One edited label appeared and the highlight stayed off. |
| Reload and reread | HTTP 200 at the same address. Only the revision was highlighted. Both subscribers then read both pages and saw one revised answer under the original question. |

The [position check](../../packages/parity/comment-links.ts) waits for two equal measurements. The answer paragraph was within six pixels of the viewport center before and after each fade and after Save. The comparison checks exact equality of the scroll offsets before editing, in the filled editor and after Save. It never moves the viewport to arrange a capture.

## Source and corrections

The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L543) checks visibility with a mocked later page. Ghost’s [initial lookup and pagination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L240) read the target and follow the ordered pages through its parent. The [pagination control](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pagination.tsx#L16) disappears at the end. [Editing](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) replaces the answer in place and the [navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L266) remembers the last destination.

The [Worker](../../apps/worker/src/source/comments.js) verifies the article and follows the existing page sequence for a published answer. The page reader records how many pages to refresh on Save. It leaves navigation to the active link. The [guest regression](../../packages/parity/test/comments-browser.test.ts) now has 41 questions and one answer. The link loads 40 questions and the answer. The guest can still request the last page manually without duplicating the answer.

The first correction restored order but the phone scrolled up one pixel after Save. Instrumenting the refresh reproduced the change. The loading message occupied 21.6875 pixels. Chrome moved the scroll offset from 4336 to 4357 and back to 4335. After escalation the [status line](../../apps/worker/src/source/comments.css) uses 22 pixels. The live region remains and the unchanged position check passed.

## Review and limits

Independent code review found that following a link again during the page read could leave the answer unmarked. A Worker regression held page two, switched to the discussion and returned to the answer before releasing the response. It reproduced the missing mark. The latest navigation now waits for the pending page read. At both widths one request supplied page two and the answer was marked and centered at its own address. Review cleared the fix. This timing check covers the Worker only.

Independent visual review covered 36 captures across six states and two widths. The order, nesting, highlight, revised text, edited label and controls agreed. The Worker discussion sat about two to three pixels lower than Ghost in the viewport. Static captures do not establish keyboard order or precise animation timing.

**Links to later questions remain open.** A top-level question has no parent ID and still takes the Worker’s separate lookup path. Check the question and answer addresses as a guest and the questioner on a discussion with another page after the linked thread. Other pagination, partial reply lists, unavailable targets on later pages, concurrent edits and recovery, keyboard order, deletion fallback, rich formatting, notifications, [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) remain separate. No new exception.

## Reproduce

Follow the [reference startup, smoke and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#follow-an-answer-beyond-the-first-page). Both targets caught the moved question and passed after restoration. The unchanged Worker failed the same order assertion without the deliberate change.

For the adjacent checks use the [staff reply commands](G15d-staff-replies.md#reproduce) with this group.

```powershell
$group = @("test/edit-answer.test.ts", "test/comment-sorting.test.ts", "test/edit-comment.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts", "test/unavailable-comment.test.ts")
```

Follow the [database, content, inventory and audit checks](G15d-comment-sorting.md#reproduce). Use the [preview warmup](G05f-read-more.md#worker-preview-startup) for the single preview file, then run the serial Worker suite at its default timeout with the same compile cache and `CI=true`.

All 16 shared adjacent cases passed per site. The Worker also passed the deletion focus check. The Worker group ran during the corrections. After the status change five link cases passed again. After the pending read fix both Ghost builds and the Worker passed the focused comparison again. The Worker also passed the delayed read and four adjacent cases covering fragment changes, deletion focus, editing and moderation.

The pin, reference smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The isolated client warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about large chunks. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. Preview took 5.013 seconds in warmup and 4.982 seconds at the default five-second timeout. Startup timing remains variable.

All 231 migration checks passed. Inventory covered 10,202 paths in 69 groups without omissions or duplicates. Regeneration was repeatable. Independent review removed only the five new operations and associated #145 records from a copy and recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 699 operations and 102 comparison files.
