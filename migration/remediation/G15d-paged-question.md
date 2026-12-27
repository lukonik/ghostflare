# Following a question beyond the first page

[Phase 8.5 · #146](https://github.com/lukonik/ghostflare/issues/146) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #138 and #145.

**Question 22 now appears between questions 21 and 23, with its answer underneath.** On [510c692](https://github.com/lukonik/ghostflare/commit/510c6920c56e8c91c74038009cba81e30220411c) the Worker put that thread ahead of the first 20 questions. It displayed 22 messages and omitted 19 neighbors. Ghost displayed 41 messages and offered one more question.

## Paired observations

The [comparison](../../packages/parity/test/paged-question.test.ts) ran on Ghost 6.85.0 with SQLite and [both local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds), then on the built Worker with local D1. Each run used isolated Source publications and loopback mail. The [fixture](../../packages/parity/paged-discussion.ts) publishes a tall public article under **All members** at each width. Staff add 41 questions for a free subscriber through the Admin API, one second apart with equal scores. A second free subscriber answers question 22 through the member API.

Each build passed eight journeys in Chrome. A guest and the questioner followed the question link and the answer link independently at 1280 × 800 and 390 × 844.

| Action | Ghost and corrected Worker |
| --- | --- |
| Read the three pages through the member API as each viewer | Best order returned 20, 20 and one top-level question. Only question 22 had a reply. Neither ID was on page one. |
| Open either address from a blank page | HTTP 200. The first 40 questions and the answer appeared once in order. The count included all 42 messages. Only the questioner had a composer. |
| Reload the same address | HTTP 200. Both visits centered and marked only the linked text. There was no unavailable notice. **Load more (1)** was enabled on both visits. |
| Wait for the mark to fade and select Load more | Page three returned 200. Question 41 appeared in view and the button disappeared. The address and count stayed unchanged. The 42 messages appeared once each in order, with the answer still beneath question 22. The earlier highlight stayed off. |

The [landing check](../../packages/parity/comment-links.ts) includes Ghost’s frame offset. It requires two matching measurements with the linked paragraph less than six pixels from the viewport center. The test measures entry, reload and the position after the second mark fades before scrolling to the button. It checks the final paragraph inside the viewport without scrolling to that paragraph.

## Source and corrections

Ghost’s [initial lookup and pagination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L240) follow the initial order through the target or its parent. The [upstream permalink test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L704) uses a mocked later question during staff authentication. This comparison uses actual published discussions as readers. The [Worker](../../apps/worker/src/source/comments.js) verifies the article and follows the same sequence for a published question as for a [linked answer](G15d-paged-answer.md). A question supplies its own thread ID.

The [pagination button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/pagination.tsx#L16) counts remaining top-level questions. Ghost [appends the requested page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L27) and [remembers the last destination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L266). After the first Worker correction, the order and button label matched but loading page three highlighted the earlier question again. The Worker now appends subsequent pages without restarting navigation or refreshing the composer and count. The [button](../../apps/worker/src/source/comments.css) shows the remaining number from the current page metadata.

## Review and limits

Independent code review found no blocking issue. The [answer comparison](../../packages/parity/test/paged-answer.test.ts) keeps its edit, reload and pending page checks and now shares the fixture and the author check. The [guest regression](../../packages/parity/test/comments-browser.test.ts) uses the observed button name.

Independent visual review accounted for all 96 screenshots and sampled 12 of the 32 matched sets, covering both viewers, links and widths. The visible order, nesting, highlight, button and final question agreed. The Worker landing was about two to three pixels lower in sampled captures. In the desktop questioner’s answer views before and after loading the last question, the Worker footer icons were 48 pixels lower than on both Ghost builds. Compare the `questioner-answer-more-1280` and `questioner-answer-last-1280` captures. Footer spacing remains separate. Screenshots alone do not establish full order or keyboard focus.

**Sorting after following a link remains open.** The reviewer identified a possible repeat jump by reading [Ghost’s ordering action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L72) and the Worker’s refresh path. The fixture dates put question 22 on page two in Newest order and on page one in Oldest order. Compare the requested pages, position and highlight after each selection and on reload. This interaction was not tested here.

Same-document changes to unloaded targets, longer threads, unavailable targets beyond page one, full keyboard order, deletion fallback, precise animation timing, pending saves, notifications, [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) remain separate. No new exception.

## Reproduce

Follow the [reference setup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#follow-a-question-beyond-the-first-page). Both sites detected the question moved to the front of the observed list and passed after restoration. The unchanged Worker failed the same order check without the deliberate change.

Use the [adjacent commands](G15d-staff-replies.md#reproduce) with the following group.

```powershell
$group = @("test/paged-answer.test.ts", "test/edit-answer.test.ts", "test/comment-sorting.test.ts", "test/edit-comment.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts", "test/unavailable-comment.test.ts")
```

All 17 shared cases passed on both sites. Ghost skipped the two Worker-only cases for deletion focus and a pending page read. Both passed on the Worker. The packaged Ghost client also passed the [linked answer comparison](../../packages/parity/README.md#follow-an-answer-beyond-the-first-page) with the shared fixture.

Follow the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce). Use the [preview warmup](G05f-read-more.md#worker-preview-startup) for the single preview file and run the Worker suite serially with `CI=true`, the same compile cache and the default timeout.

The pin, smoke check, frozen installs, builds, typecheck, lint and formatting passed. The isolated client warned about pnpm settings, a dependency’s Node.js range and Vite imports. The Worker build warned about large chunks. All 25 content observations agreed. All 188 database and 130 Worker tests passed. The unconfigured Worker preview took 2.250 seconds in warmup and 1.935 seconds in the default run.

All 232 migration checks passed. The inventory covered 10,202 paths in 69 groups with no missing or duplicate paths. Two regenerations produced identical manifest bytes. Independent inventory review removed the five new operations, issue, evidence and review for #146 from an in-memory copy and recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 704 operations and 103 files.
