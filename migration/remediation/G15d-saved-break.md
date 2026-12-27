# Editing a linked question after Ctrl+Enter

[Phase 8.5 · #171](https://github.com/lukonik/ghostflare/issues/171) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #134 and #170.

**The second save now keeps the link and one line break.** The original Worker reopened the question as plain text. Editing the words after “the route” silently dropped the link even though the break survived.

## What the subscribers saw

[Batch 125](https://github.com/lukonik/ghostflare/blob/524cb73b46f2364700553061d8ee6e034dc0d883/migration/sessions/phase-8.5.md#resume) assigned the [follow-up to #170](G15d-linked-text.md#editing-again-after-the-shortcut). The [comparison](../../packages/parity/test/edit-comment.test.ts#L458) uses two public Source articles per width under **All members**. On each, a free subscriber posts “Check the route first.” with “the route” linked to `/maps/`. Another free subscriber answers “The Sunday crossing leaves at eight.”

The packaged and pinned Comments UI 1.6.0 builds ran first on Ghost 6.85.0 with SQLite. The Worker used local D1. Chrome showed the same results at 1280 × 800 and 390 × 844.

| Questioner’s action | Both Ghost clients and corrected Worker | Original Worker at [524cb73](https://github.com/lukonik/ghostflare/commit/524cb73b46f2364700553061d8ee6e034dc0d883) |
| --- | --- | --- |
| On the first article, replace “first.” with “before boarding.” and choose Save | Link preserved. No break. | Same |
| On the second, open Edit and press Ctrl+Enter without typing | Link preserved. One break follows “first.” | Same |
| Reload and reopen Edit | The link is still underlined. The caret starts on the blank line. Left Arrow moves it before the break, after the period. | Plain text area with no anchor. The value ends in a newline and the caret offset is 23. |
| Press Backspace six times, type “before boarding.” and choose Save | The original link and one trailing break survive. | The PUT and response both lack the link. One trailing break survives. |

Each action sent one PUT to `/members/api/comments/{question}/`. The only field was `comments`, an array containing one object with the original `id` and `html`. In order, the three paragraphs were

```html
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> before boarding.</p>
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> first.<br></p>
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> before boarding.<br></p>
```

The 200 responses kept the answer and returned an edit timestamp. Each saved break came back as `<br />`. A guest’s attempted overwrite returned 401 and the answering subscriber’s returned 403. Fresh public reads after those refusals confirmed the HTML, IDs, authors, published states and parent. Both subscribers reloaded each result and saw two comments, the link, the expected break count and **(edited)** only on the question.

## Why the caret matters

Ghost’s [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L16) loads the saved HTML and selects the end of the document. Its [editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/editor.ts#L25) enables links and hard breaks. The [form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L89) serializes the document for the [edit request](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287). The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L166) sanitizes the HTML and the [client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) applies the returned comment. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838) covers opening the parent editor with replies.

The [Worker’s filter](https://github.com/lukonik/ghostflare/blob/524cb73b46f2364700553061d8ee6e034dc0d883/apps/worker/src/source/comments.js#L213) previously allowed a single anchor as the paragraph’s only element. The [updated editor](../../apps/worker/src/source/comments.js#L213) also accepts a final break after that link. Chrome needs another line box for the caret. Ghost uses a trailing editor break. The Worker places a marked break after the caret and [removes it from the copy used for submission](../../apps/worker/src/source/comments.js#L944). The sanitizer, permission checks and storage are unchanged.

The text offset is 22 on **both** sides of the break. The [browser check](../../packages/parity/test/edit-comment.test.ts#L343) counts breaks in the range before the collapsed caret. It finds one on opening and zero after pressing Left Arrow once, with the text and offset unchanged. The exact PUT and subsequent reads catch both a missing break and a leaked extra break.

## Reproduce

Use the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [linked edit commands](../../packages/parity/README.md#edit-words-after-a-link). Keep the packaged run separate from the disposable pinned client build. Use local publications and a captured mailbox. Compare `{packaged,ghost,worker}-link-reopen-{opened,editor,saved,author,reader}-{1280,390}.png` under the ignored `packages/parity/test-results/edit-comment/` directory alongside the `link-save` and `link-keyboard` controls.

To reproduce the original failure, copy the new comparison to a disposable export of 524cb73 and run the Worker case. The first reopened input check sees a newline and offset 23. To inspect the write in that disposable copy, wait for the editor, log the field type, value, anchor count and selection, and keep Left Arrow and the typing sequence while omitting the rich editor assertions. Inspect the second PUT and response. The original Worker sent `<p>Check the route before boarding.<br></p>` at both widths.

Run the [same 30 files as #170](G15d-linked-text.md#reproduce) against the pinned client and Worker. Keep the comments API and browser cases together in a serial group. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [preview procedure](G05f-read-more.md#worker-preview-startup).

## Verification

The changed comparisons removed the break from a copy of the second edit and substituted a different destination in the other two copies. Both sites reported two missing breaks and four changed destinations. The real requests stayed intact. The packaged client passed the focused case and the pinned client and Worker passed all three restored edit cases.

Across the same 30 files, 71 shared cases passed on each site. Six additional Worker cases passed for focus, drafts after posting, repeat navigation, deletion focus, stale Portal controls and long newsletter lists. The comparisons retain the separate expected results on [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The pin, reference startup, smoke check and shutdown, frozen installs, client and Worker builds, typecheck, lint and formatting passed. All 25 content observations agreed. The serial suites passed 188 database and 130 Worker tests. Warnings covered upstream pnpm settings, a dependency’s Node.js range, Vite configuration, chunk size, experimental SQLite and a busy local inspector port.

The first preview warmup timed out at 20 seconds during database and browser runs. After those finished, the same cache and offline settings with `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false` gave a 3.301-second warmup. At the default five-second timeout the isolated check passed in 3.601 seconds and the full suite’s preview passed in 2.433 seconds. Both returned 200 for the homepage and 503 for unconfigured Admin setup. The cause of the first timeout is unconfirmed. No test timeout changed in the repository.

Independent code review found no blocker in the assigned sequences. Visual review checked 78 captures, comparing all 26 pinned Ghost and Worker pairs by eye. The two Ghost clients had 24 byte-identical pairs. The remaining phone captures of the reopened editor looked alike. The discussion, link emphasis, labels, answer and actions matched across all three builds with about a pixel of vertical variation. In the desktop direct save and both reloads, the tops of two social icons appeared at the bottom of the Ghost captures only. Compare `ghost-link-save-reader-1280.png` with `worker-link-save-reader-1280.png`. This [existing footer difference](G15d-linked-text.md#verification) was outside the edited discussion. The shortcut and second edit showed **Read more** on both sites.

All 257 migration checks passed. Regeneration left the manifest unchanged. Independent inventory review verified 10,202 paths in 69 groups and recovered the prior manifest by removing only #171’s assignment, evidence, review and five operations in memory. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 833 operations and 112 comparison files. Six classification decisions remain open.

## Further edits

Two paths still need paired checks under the [formatted comment finding](../audit/follow-ups.md#g15--admin-and-discussion-surfaces).

- **Words after a break.** Independent review found that adding “Bring a ticket.” on the empty line leaves a link and a break followed by text in Chrome. The Worker’s paragraph check requires the break to be last. Save, reload, reopen and change the second line to “Bring a pass.” Check for link loss on the next PUT. The isolated editor observation has no paired save evidence yet.
- **A link in an answer.** The [Worker](../../apps/worker/src/source/comments.js#L929) selects this editor only for the question. Ghost’s EditForm also loads answer HTML. Repeat the [single link edit](G15d-linked-text.md) on a direct answer with a response below it using the [full discussion fixture](G15d-full-edit.md). Check the answer’s link, the original question and the response separately.

Keep label and destination edits, multiple links, quotes, paste, concurrent changes, moderation and notifications separate. The decisions on [whitespace](G15d-first-comment.md#whitespace-refusal), [late sorting](G15d-pending-sort.md#late-page-decision) and [draft loss](G15d-reply-draft.md#draft-loss-decision) remain open.
