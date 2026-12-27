# Editing the paragraph after a saved quote

[Phase 8.5 · #173](https://github.com/lukonik/ghostflare/issues/173) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #134, #171 and #172.

**Changing one word below a quote used to collapse three paragraphs into one.** The editor now keeps the two quoted paragraphs together. The author’s last paragraph and its line break stay outside the quote.

## Paired results

[Batch 127](https://github.com/lukonik/ghostflare/blob/2ffbdb2ddc290ffc8a840c6a4043d8bc7981ac6b/migration/sessions/phase-8.5.md#resume) assigned the [saved quote comparison](G15d-further-edits.md#editing-after-a-quote). The [browser test](../../packages/parity/test/edit-comment.test.ts#L697) uses Chrome at 1280 × 800 and 390 × 844. At each width a free subscriber posts the [pinned editor fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/editor.test.ts#L173-L209) through the member API on two public Source articles under **All members**. A second subscriber answers “The Sunday crossing leaves at eight.” Both use a loopback mailbox.

The packaged and pinned Comments UI 1.6.0 builds ran first on Ghost 6.85.0 with SQLite. The Worker used local D1.

| Action | Both Ghost clients and corrected Worker | Original Worker on [2ffbdb2](https://github.com/lukonik/ghostflare/blob/2ffbdb2ddc290ffc8a840c6a4043d8bc7981ac6b/apps/worker/src/source/comments.js#L947-L976) |
| --- | --- | --- |
| Open Edit | Focused editor with two indented paragraphs beside a pink rule. The caret is on the blank line after the final break. The answer stays visible. | A plain text area with the three lines separated by newlines. No quote styling. The caret follows the final newline at offset 59. |
| Save unchanged | The request keeps the quote and ends the last paragraph with `<br>`. The response uses `<br />` and includes an edit timestamp. | The same stored result, but the request also uses `<br />`. |
| On the other article press Left Arrow once, delete “paragraph”, type “message” and save | The caret moves before the break. Both quoted paragraphs, the last paragraph and the break survive. | The request replaces the quote and paragraphs with `<p>This is a quote<br>This is a new line<br>This is a new message<br></p>`. The saved HTML also lacks the quote. |

Each corrected save sent exactly one PUT to `/members/api/comments/{id}/` with no query. The body contained only `comments`, an array with one object holding the question’s `id` and `html`. After the revision the client sent this HTML.

```html
<blockquote><p>This is a quote</p><p>This is a new line</p></blockquote><p>This is a new message<br></p>
```

Both saves returned 200 and restored focus to the discussion document’s body. The response still included the same answer. A guest’s attempted overwrite returned 401 and the answering subscriber’s returned 403. Fresh public reads confirmed the HTML, authors, IDs, published states and direct reply relationship. Both subscribers reloaded. Each saw two comments with **(edited)** only on the question, including after the unchanged save.

## Keeping the blocks

Ghost’s [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L16-L58) loads the stored HTML and selects its end. The [editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/editor.ts#L21-L36) supports quotes and hard breaks. The [form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L80-L91) submits the editor HTML through the [members API](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287-L302). The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L166-L185) retains the allowed tags. [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845-L878) replaces the question with the returned thread.

The [Worker editor](../../apps/worker/src/source/comments.js#L213) now clones the filtered blocks for a plain quote followed by a paragraph. A single linked paragraph uses the same editor. The [caret](../../apps/worker/src/source/comments.js#L1065) starts inside the last paragraph. A second break gives Chrome a place to draw the caret. [Save](../../apps/worker/src/source/comments.js#L978) removes that placeholder from a copy. The test counts breaks before the caret because the text offset is identical on either side of the hard break.

The [discussion styles](../../apps/worker/src/source/comments.css#L738) follow the [pinned stylesheet](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/styles/iframe.css#L38-L53). The test checks a 3px accent border, a total indent of 13px and 12px between paragraphs in the editor and saved comment.

## Unchanged links

Independent code review found a regression in the first correction. The [display filter](../../apps/worker/src/source/comments.js#L158) shows a stored telephone link as a plain label. Saving that display HTML stripped the stored destination. The [Worker regression](../../packages/parity/test/edit-comment.test.ts#L782) reproduced the loss. The block editor now accepts only quotes, paragraphs and breaks in this case. An unchanged save of the mixed content keeps the original stored HTML. The label remains non-clickable and a fresh read retains its destination at both widths. No change to [server filtering](../../apps/worker/src/comments/content.ts), permissions or storage.

## Reproduce

Follow [reference setup and smoke](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [the quote commands](../../packages/parity/README.md#edit-after-a-saved-quote). Build the pinned client in a temporary export. Run the packaged client first, then the pinned build, then the Worker. Compare the saved and revised questions, the answer and the two readers’ views in the ignored edit folder.

To reproduce the original loss, copy the updated edit comparison into a disposable export of 2ffbdb2. The original Worker displayed no accent border, so the style check stops the comparison before Edit. To inspect the original requests, use the same seed, menu, keystrokes and Save button in a diagnostic run. Record the field type, text and selection on opening Edit, then inspect the request HTML and 200 response before asserting the saved result. No changes to the upstream tree are needed.

For adjacent comparisons use [the 30 files from #170](G15d-linked-text.md#reproduce), including the [held reply regression](../../packages/parity/README.md#keep-typing-when-replies-arrive). Keep the comments API and browser checks in the same serial group. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The packaged client passed both saves at both widths. The pinned client and the Worker each caught four missing quote wrappers, eight changed link destinations and six missing breaks. These changes were made to copies of the PUT data. The requests that reached the server were untouched. All six shared edit cases passed on each site, plus the Worker check for the telephone label and destination. Independent re-review confirmed the fix.

Across 30 files, all 74 shared cases passed on each site. Eight additional Worker cases passed, covering the unchanged telephone link, the caret in a linked answer, focus moved elsewhere, posted and unsent replies, repeated navigation, deletion focus, stale Portal controls and long newsletter lists. The comparisons for [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [the late Best page](G15d-pending-sort.md#late-page-decision) and [draft loss](G15d-reply-draft.md#draft-loss-decision) still record different outcomes by site.

Independent visual review covered 66 captures in `packages/parity/test-results/edit-comment/`. Compare `{packaged,ghost,worker}-quote-{unchanged,revise}-{before,opened,saved,author,reader}-{1280,390}.png` and the six `revise-typed` captures. The first comparison found the pointer over **Cancel** in two phone views. Moving the pointer away before capturing the editor cleared that difference. All 22 final pairs from the two Ghost builds were byte-identical. The reviewer found the same quote, text, controls, label and reply in the Worker captures, with small differences in type rendering and about a pixel of vertical variation. There was no clipping or reflow. The browser test checked focus, typing and persistence separately.

The pin, reference startup, smoke and shutdown, frozen installs, client and Worker builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. With the offline settings, a shared Node compile cache, `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`, preview took 3.096 seconds in warmup. Both full serial runs passed at the default timeout, with preview taking 2.944 and 2.383 seconds. An isolated default run took 2.891 seconds. The unconfigured homepage returned 200 and Admin setup returned 503. Warnings covered upstream pnpm settings, a dependency’s Node.js range, Vite configuration, large chunks, experimental SQLite and a busy inspector port.

All 259 migration checks passed. Independent inventory review accounted for 10,202 unique paths in 69 groups. Regeneration preserved the manifest. Removing only the #173 assignment, six operations, evidence and review in memory recovered the previous manifest exactly. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 844 operations and 112 files. Six classification decisions remain open.

## Limits

[Editing a highlighted comment](G15d-further-edits.md#editing-a-highlighted-comment) still needs a paired comparison. The [Worker highlight](../../apps/worker/src/source/comments.js#L1218) temporarily wraps paragraph contents in a mark. Ghost’s [CommentBody](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L470-L506) applies the mark for display while EditForm loads the saved HTML. The effect on editing a linked question or answer is unverified.

Quote creation, edits within the quote, changes to mixed formatting or link destinations, simultaneous writes, moderation and notifications remain separate. No exception was approved. Keep [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision), [#169](G15d-reply-draft.md#draft-loss-decision) and [#45](../sessions/phase-9.md) open.
