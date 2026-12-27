# Following a question or its answer on Source

[Phase 8.5 · #140](https://github.com/lukonik/ghostflare/issues/140) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #136, #138 and #139.

**The question and its answer have separate destinations.** Opening a hidden or deleted question by link brings the discussion notice into view. The published answer still has a working link. Restoring the question makes its original link work again.

## Paired observations

The [shared fixture](../../packages/parity/comment-links.ts) published a 32-paragraph public article per width under **All members**. A free subscriber asked a question. A second named free subscriber answered. A guest and that second subscriber used separate Chrome contexts at 1280 × 800 and 390 × 844. The [test](../../packages/parity/test/parent-link.test.ts) used Ghost 6.85.0 with SQLite and both [local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds), then the Worker with local D1. All sign-in messages stayed in the loopback mailbox.

Each build passed 64 visits across two widths, two readers, four question states, two links and two actions, opening and reloading. All returned 200 and kept the full URL, including the fragment. No test scrolled to arrange a capture.

| Question | Count | Opening or reloading its link | Opening or reloading the answer link |
| --- | --- | --- | --- |
| Published | 2 comments | Question centered and marked | Answer centered and marked |
| Hidden by staff | 1 comment | Notice above the controls and “This comment has been hidden.” in the thread | Answer centered and marked below the placeholder, no notice |
| Restored by staff | 2 comments | Original question centered and marked again | Answer centered and marked |
| Deleted by author | 1 comment | Notice above the controls and “This comment has been removed.” in the thread | Answer centered and marked below the placeholder, no notice |

For each reader the direct question read and the discussion list returned null HTML when unavailable. The article, discussion, direct reads and rendered messages omitted the question text. The list and direct answer read kept its ID, author name, published HTML and original parent ID. The count excluded the placeholder. No text received a mark on unavailable question links. The test waited for the answer mark to disappear after a hidden question and checked both links after restoration.

The [landing check](../../packages/parity/comment-links.ts) observes two settled positions in the article viewport. For unavailable questions the top of the discussion was within one pixel of 76px above the midpoint, as in [#139](G15d-unavailable-comment.md#position-and-review). The guest invitation left the answer below the fold on desktop. It fit on the phone and in both subscriber views. Published targets landed within six pixels of center on their own links.

## Navigation and review

[Ghost’s initial lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L241) accepts a published comment. [UnpublishedComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L258) keeps the parent’s place when replies survive. On [b82a12c](https://github.com/lukonik/ghostflare/commit/b82a12c1b5f3fab99000e31feb666e7db42d89b0) the Worker found that row by ID and skipped the notice. A second run waited five seconds and still saw no notice. The [Worker](../../apps/worker/src/source/comments.js) now distinguishes the placeholder from a published target after either lookup. The placeholder’s own ID remains available for grouping replies.

Independent code review identified a separate [same-page handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L181). Changing just the fragment from the answer to its hidden or deleted question centered the placeholder on Ghost with no new notice or mark. The first Worker fix placed the label 328.73px from center. The revised handler distinguishes a fragment change from opening or reloading the article. Both Ghost builds and the Worker passed all eight additional switches per build. The reviewer cleared the finding.

The [styles](../../apps/worker/src/source/comments.css) match the 32px [blank portrait](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/avatar.tsx#L9), message and connector. The label starts 44px from the portrait’s left on desktop and 40px on mobile. The answer paragraph starts 98.25px and 92.875px below the portrait’s top respectively. Independent visual review checked 64 pairs twice. Open and reload images matched within each reviewed set, as did the published and restored views. Two guest phone comparisons showed a difference in highlight shade alone. One occurred on the packaged client with a hidden question. In a final repeat on the pinned client, 63 of 64 captures matched the reviewed set byte for byte. The remaining change was confined to the highlighted answer below a deleted question. The Worker discussion sat about one to two pixels lower in some captures. The [known desktop footer difference](G15d-permalink-reply.md#limits) of about 50px remains open. The eight same-page checks used browser assertions without separate captures.

## Limits

The [pinned reply test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/content.test.ts#L138) supplies a deleted middle reply with null HTML and a visible child. Verify the actual server response, redacted snippet, absence of actions and navigation for a hidden or deleted answer with a visible response separately. The reverse fragment change from an unavailable question to its answer remains unchecked. Source review suggests the initial notice may persist on Ghost. Other threads, pagination, off-page links, staff views, dark backgrounds, precise animation timing and other browsers remain separate. No exception was approved. [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) remain open.

## Reproduce

Follow [reference startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and the [parent link commands](../../packages/parity/README.md#compare-links-to-questions-with-visible-answers). For each Ghost build and the Worker run the following normal comparisons in the same environment as the parent link test.

```powershell
pnpm parity test/unavailable-comment.test.ts test/permalink-reply.test.ts test/first-reply.test.ts test/nested-reply.test.ts --reporter=verbose
```

For adjacent tests follow the [sorting instructions](G15d-comment-sorting.md#reproduce) with `test/comment-sorting.test.ts` included in the first group. Use the same instructions for content, database, inventory, manifest and audit checks. For the Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) with a 20-second diagnostic allowance on the preview test alone, then set `CI=true` and run the full serial suite with its default timeout on that cache.

Both sites caught the inverted notice result. Restored runs passed. Both Ghost builds and the Worker passed the five adjacent link and reply cases. Across the adjacent runs and retries, both sites passed 24 shared cases. The Worker also passed the three cases for stale Portal controls, a large newsletter directory and Source design. The first Ghost Portal run timed out waiting for Sign in. A repeat timed out waiting for Your account. Under [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff) the complex migrator ran both subscription tests separately and they passed unchanged. An early click during Portal startup is possible. The logs do not establish the cause. The Worker discussion prompt timed out waiting for a dialog during a rebuild and passed unchanged on the rebuilt app. All 25 content observations agreed.

The pin, reference smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. The isolated client warned about a package’s Node.js range, package manager settings and Vite configuration. The Worker build warned about large chunks. All 188 database and 130 Worker tests passed. Preview took 5.299 seconds during warmup and 4.234 seconds at the default timeout.

All 225 migration checks passed. Inventory covered 10,202 paths in 69 groups. A second generation left the manifest unchanged. Removing only the new issue, review, evidence and seven operations in memory recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 672 operations and 97 files, including seven operations and one test file for #140.
