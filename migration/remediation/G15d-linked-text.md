# Editing the words after a link

[Phase 8.5 · #170](https://github.com/lukonik/ghostflare/issues/170) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133 and #134.

**The questioner can replace “first.” with “before boarding.” without losing the link on “the route”.** On both local Ghost 6.85.0 clients and the corrected Worker, the question kept its destination and the other subscriber’s answer. Pressing Ctrl+Enter on an untouched question added a line break.

## What the subscribers saw

[Batch 124](https://github.com/lukonik/ghostflare/blob/06d544b34921dad09d547d4290b41032bb7294cc/migration/sessions/phase-8.5.md#resume) assigned the [formatted edit](G15d-reply-draft.md#editing-beside-a-link) from the [discussion audit](../audit/follow-ups.md#g15--admin-and-discussion-surfaces). The [browser comparison](../../packages/parity/test/edit-comment.test.ts) reuses the link from [#134](G15d-edit-comment.md). Each case starts with a new public Source article under **All members**. One free subscriber posts the linked question through the member API. A second replies “The Sunday crossing leaves at eight.”

The packaged and pinned Comments UI 1.6.0 builds ran first on Ghost 6.85.0 with SQLite. The Worker used local D1. Each result held in Chrome at 1280 × 800 and 390 × 844.

| Questioner’s action | Ghost and corrected Worker | Original Worker |
| --- | --- | --- |
| Open Edit on “Check the route first.” | Caret at the end. “the route” remains pink and underlined. | Same starting words and caret. The editor has no anchor. |
| Backspace six times, type “before boarding.” and choose Save | “Check the route before boarding.” with the original link | Same visible words. The PUT and stored paragraph have no link. |
| On a fresh question press Ctrl+Enter without typing | Link preserved. A break follows “first.” | The shortcut keeps the original link and adds the break. |
| Reload as each subscriber | Two comments. The question alone is marked **(edited)**. The answer retains its author and parent. | The link is missing after the button save and present after the shortcut. |

Each submit sent one PUT to `/members/api/comments/{question}/`. The body contained only `comments`, an array with one object containing the question’s `id` and `html`. Both Ghost clients and the corrected Worker sent these paragraphs for Save and the shortcut respectively.

```html
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> before boarding.</p>
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> first.<br></p>
```

The 200 responses included the original answer and an edit timestamp on the question. The response and fresh public read kept the first paragraph verbatim and serialized the shortcut break as `<br />`. A guest’s overwrite returned 401 and the answering subscriber’s returned 403 in each case. The guest’s subsequent read verified both IDs, names, published states, the parent relationship and the absence of an edit timestamp on the answer. Both subscribers reloaded the article and saw the link and answer.

## Why the link disappeared

The pinned [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L16) loads the saved HTML and focuses the end. The [editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/editor.ts#L25) supports links and hard breaks. [Form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L80) submits the editor’s HTML. The [request](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287) returns the [sanitized comment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L175), which [replaces the question](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845). The [upstream edit test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838) covers opening the parent editor with replies visible.

The [original Worker](https://github.com/lukonik/ghostflare/blob/06d544b34921dad09d547d4290b41032bb7294cc/apps/worker/src/source/comments.js#L885) reduced the question to text. The shortcut could reuse the existing HTML, but changing the words sent `<p>Check the route before boarding.</p>`. The [updated editor](../../apps/worker/src/source/comments.js) clones the filtered paragraph for a top-level question containing one link and otherwise plain text. The browser edits the text around the existing anchor. The shortcut inserts a break at the selection before submitting. The [link styles](../../apps/worker/src/source/comments.css) follow the [pinned stylesheet](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/styles/iframe.css#L32).

The reader view now preserves the relative destination after the existing protocol check and opens comment links in a new tab with Ghost’s target and rel attributes. No change to server permissions, the [HTML sanitizer](../../apps/worker/src/comments/content.ts) or storage. The browser check inspects the destination and attributes without following an external link.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [linked edit commands](../../packages/parity/README.md#edit-words-after-a-link). The packaged run uses the local dependency with the bundle variable unset. The pinned run uses a disposable build from the verified Git objects. To reproduce the original loss on a disposable export of 06d544b, bring over only the updated edit comparison. The first assertion stops on the absolute instead of relative destination. To reach the PUT, replace the body of `checkRoute` only in the disposable copy with `console.log(await container.locator("a").count())`. The editor has zero anchors and the first button request fails the HTML comparison.

For regressions, run the [23 files from #153](G15d-edit-submission.md#reproduce) plus `unavailable-submission.test.ts`, `repeated-pagination.test.ts`, `pending-sort.test.ts`, `reply-reads.test.ts`, `discussion-prompts.test.ts`, `member-portal.test.ts` and `deep-replies.test.ts`. Keep the comments API and browser files in the same serial group. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The changed runs replaced `/maps/` with `/other/` in a copy of each observed PUT. The pinned client and Worker each caught four changed destinations. The real requests were unchanged. Both sites passed all three restored edit cases. The packaged client also passed the focused comparison.

Across 30 files, 71 shared cases passed per site. Ghost timed out waiting for Copy link after Back in `saved-comment.test.ts`. That case passed unchanged on an isolated retry. A PowerShell invocation split a single filename into characters and selected unrelated local fixtures. That run was stopped and excluded. The explicit `test/deep-replies.test.ts` run passed all 16 Worker cases. Six Worker-only checks passed across the suite for focus during delivery, sorting after posting, repeated navigation, deletion focus, stale Portal controls and the longer newsletter list. Separate expected observations for [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) still differ by site.

The Ghost pin, reference startup, smoke and shutdown, frozen installs, client and Worker builds, typecheck, lint and formatting passed. All 25 content observations agreed. The serial runs passed all 188 database tests and 130 Worker tests. The unconfigured preview took 4.150 seconds in warmup, 3.980 seconds alone and 2.576 seconds in the suite. Both restored runs used the default timeout. Warnings covered upstream pnpm settings, a dependency’s Node.js range, Vite configuration, large chunks, experimental SQLite and a busy local inspector port.

All 256 migration checks passed. Regeneration preserved the manifest. Independent inventory review found 10,202 unique paths in 69 groups and recovered the previous manifest by removing only #170’s assignment, evidence, review and five operations in memory. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 828 operations across the assignments and 112 comparison files. Six classification decisions remain open.

Independent review found no blocker for these two sequences. Visual review compared 48 captures in 16 sets under `packages/parity/test-results/edit-comment/`. Compare `ghost-link-save-editor-390.png` with its `packaged` and `worker` counterparts, then the saved, author and reader views for each action and width. The label, emphasis, words, controls, reply, bylines and count matched. The phone editor and reply differed by about one pixel. In the desktop reloads the social icons appear at the lower edge on Ghost and fall outside the Worker capture, consistent with the [earlier footer difference](G15d-deep-replies.md#browser-back-and-visual-review). The two local Ghost bundles had different hashes and produced byte-identical pairs. The browser assertions checked focus, destination and denied writes separately.

## Editing again after the shortcut

Independent review identified a separate case. The saved shortcut result has both an anchor and a break. The Worker’s `linkedParagraph` guard accepts one child element, so reopening that result can fall back to the plain editor. Ghost loads the stored HTML again. The browser comparison above ends after reload.

Reopen that question as its author, replace the trailing words while keeping the break, then choose Save. Compare with the same edit before a break exists. Check the initial caret, link and break in the editor, exact PUT, saved markup, original answer, denied writes and both subscribers’ reloads. This remains a source finding pending a paired run.

Changes within the label, other destinations, multiple links, quotes, linked answers, paste, other markup orders, simultaneous changes, moderation and notification behavior remain separate. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision), [draft loss](G15d-reply-draft.md#draft-loss-decision) and [release review](../sessions/phase-9.md) remain open.
