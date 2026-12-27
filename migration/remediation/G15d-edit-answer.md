# Editing an answer after following its link

[Phase 8.5 · #144](https://github.com/lukonik/ghostflare/issues/144) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134 and #142.

**Saving the answer keeps the reader in place.** When the subscriber followed an answer from a hidden or deleted question, the notice stayed above the discussion through the edit. Reloading the answer cleared the notice and highlighted the revision. The previous Worker cleared the notice and highlighted the revision as soon as the subscriber saved.

## Paired observations

The [fixture](../../packages/parity/comment-links.ts) published a tall public Source article at each width with **All members** selected. A free subscriber asked about a ferry. A second free subscriber replied that it left at eight. Staff hid the question. After the first edit staff restored the question and its author deleted it. The same answering subscriber repeated the journey. The disposable publications used a loopback mailbox.

The [browser comparison](../../packages/parity/test/edit-answer.test.ts) passed four journeys per build in Chrome at 1280 × 800 and 390 × 844. The packaged and pinned [Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) ran on Ghost 6.85.0 with SQLite. The Worker used local D1.

| Action | Ghost and corrected Worker |
| --- | --- |
| Open the unavailable question | HTTP 200. The question fragment stayed in the address. The notice appeared above the discussion. No text was highlighted. |
| Switch to the answer | Only the fragment changed. No new document loaded. The answer came within six pixels of the viewport center. Its text was marked until the highlight faded. |
| Edit after the highlight faded | The editor opened with the current reply. The subscriber changed eight to seven for the hidden question, then seven to three for the deleted question. |
| Save | The member API returned 200 with the same answer and parent IDs and an edit timestamp. The answer showed the revised text and one edited label. The notice remained and the highlight stayed off. |
| Reload | HTTP 200 at the answer address. The notice disappeared. The revised text was centered and highlighted again. It stayed centered when the mark faded. |

The vertical scroll offset after the first highlight faded was unchanged in the filled editor and after Save. The [position check](../../packages/parity/comment-links.ts) measured settled bounds without scrolling to arrange captures. The thread showed one published comment below a hidden or removed placeholder. Article responses, rendered rows, edit responses and fresh thread reads omitted the original question text. A guest and the subscriber each read the same edited answer under its original parent with null question HTML.

## Source and correction

Ghost’s [edit form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L47) passes the parent and revised answer to [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845). The action replaces the reply under that parent. The [navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L266) remembers the last scroll target. The [upstream permalink tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L154) cover highlights and unavailable links. The shared comparison adds an edit and fresh reads to [the fragment change](G15d-answer-fragment.md).

On [056b91a](https://github.com/lukonik/ghostflare/commit/056b91a2c655a99fdcb0b0c77069d3a305b85d3a) the first save left no notice and one mark. The [Worker](../../apps/worker/src/source/comments.js) rereads the thread after writing. It now skips the second jump when an edit refresh already includes the linked target. New replies still use their own destination. Reload still processes the article link.

## Review and limits

Independent code review found a timing gap in the comparison. The new text could appear before the count request finished and the Worker handled the link. The test now waits for the loading message to disappear and checks the edited label as well. Both Ghost clients and the Worker passed again. The reviewer cleared the finding.

Visual review covered 24 sets of three captures across the six steps, two widths and two question states. The reviewer inspected 51 images and verified the other 21 were identical to their pinned counterparts. The notice, placeholders, controls, highlights and saved text matched. The discussion shifted down by about two to three pixels on the Worker in several views. The [desktop footer difference](G15d-permalink-reply.md#limits) of about 50px remains. The captures do not establish keyboard order or precise animation timing.

**Answers beyond the first page still need comparison.** Ghost [loads additional pages](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L254) to reach the linked thread. The Worker can prepend a separately fetched thread. Independent review flagged that the next refresh might omit that thread and repeat the lookup and highlight. Check a direct answer link whose question is outside the first 20 threads before drawing conclusions about that case.

Keep rich edits, reopening during a pending save, deletion fallback, [#131 recovery](G15d-first-comment.md#whitespace-refusal), notifications and [#45](https://github.com/lukonik/ghostflare/issues/45) open. No new exception.

## Reproduce

Follow [reference startup, smoke and shutdown](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and the [edit comparison](../../packages/parity/README.md#edit-an-answer-after-following-its-link). Both sites caught an inverted notice at Save and passed restored runs. For adjacent comparisons use the [staff reply commands](G15d-staff-replies.md#reproduce) with the following group.

```powershell
$group = @("test/edit-comment.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts")
```

All 11 shared cases passed on each site, including the #134, #141, #142 and #143 comparisons. Ghost skipped the Worker-only deletion focus check, which passed on the Worker. The pin, smoke check, frozen installs, builds, typecheck, lint and formatting passed. The isolated client warned about package settings, a dependency’s Node.js range and Vite imports. The Worker build warned about large chunks.

Follow the [database, content, inventory and audit checks](G15d-comment-sorting.md#reproduce). Use the [preview warmup](G05f-read-more.md#worker-preview-startup) with the diagnostic allowance for the single preview file. Then run the full serial suite with the same compile cache, `CI=true` and the default timeout.

All 188 database tests and 130 Worker tests passed. Unconfigured preview took 6.432 seconds in warmup and 4.969 seconds at the default five-second timeout. It served the homepage with 200 and kept Admin setup closed with 503. Startup timing remains variable. All 25 content observations agreed.

All 230 migration checks passed. Inventory covered 10,202 paths in 69 groups with no missing or duplicate paths. Repeated generation preserved the manifest. Independent review recovered the previous manifest by removing only the four new operations and associated #144 records. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 694 operations and 101 comparison files.
