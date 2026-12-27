# Editing a question or answer with two links

[Phase 8.5 · #175](https://github.com/lukonik/ghostflare/issues/175) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #134, #137, #166, #170, #172 and #174.

**Both links used to disappear when a subscriber changed a word between them.** Each link now keeps its own destination, including after the subscriber reloads the article and revises the last word. This comparison covers one otherwise plain paragraph with two links.

## Paired results

[Batch 129](https://github.com/lukonik/ghostflare/blob/143e59f3d2aa90640b4d16624753c4f1d9ad1768/migration/sessions/phase-8.5.md#resume) assigned [two links in a paragraph](G15d-highlight.md#two-links-in-a-paragraph). Two free subscribers signed in through a loopback mailbox. They visited public Source articles with **All members** selected, using the plain article address. Chrome ran at 1280 × 800 and 390 × 844. The packaged and pinned Comments UI 1.6.0 builds ran separately on Ghost 6.85.0 with SQLite before the Worker comparison on local D1.

- In the [question](../../packages/parity/test/edit-comment.test.ts#L889), the first subscriber wrote “Check the route first and the route again.” The second answered “The Sunday crossing leaves at eight.”
- In the [direct answer](../../packages/parity/test/edit-comment.test.ts#L934), the first subscriber asked “Which pier?” The second answered with the paragraph containing both links. The first replied “Thank you.”

On each article the author of the linked paragraph made two edits. The first “the route” linked to `/maps/` and the second to `/updates/`. Both labels were underlined and pink in the editor and in the discussion.

| Author action | Both Ghost clients and the corrected Worker | [Original Worker](https://github.com/lukonik/ghostflare/blob/143e59f3d2aa90640b4d16624753c4f1d9ad1768/apps/worker/src/source/comments.js#L229-L241) |
| --- | --- | --- |
| Open the author menu and choose **Edit** | Edit and Delete available. The editor has focus with the caret at the end. Both links and the reply are visible. Cancel and Save are enabled. | The focused text area has no links. |
| Move left to the end of “first”, erase five letters and type `today` | The caret follows “today”. Each label retains its original destination. | The words change in plain text. |
| Choose **Save** | The question or answer reads “Check the route today and the route again.” Only that message shows **(edited)**. Both links survive. | Both links disappear from the request, response and fresh public read on all four first saves. |
| Reload both views, reopen Edit and replace “again.” with “tomorrow.” | The caret ends after the period. The second save preserves both links and the earlier revision. Both subscribers see the revised paragraph after reloading. | The first save already lost both links. No second linked edit was possible. |

Each client made eight successful saves in this comparison across the two threads and two widths. Each save sent just one PUT to `/members/api/comments/{id}/` without a query. The body contained only a `comments` array with one object holding the target’s `id` and `html`. The second revision contained the following HTML.

```html
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> today and <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/updates/">the route</a> tomorrow.</p>
```

The response returned 200, the submitted HTML and an edit timestamp. Focus returned to the discussion document’s body. The same endpoint refused an overwrite by a guest with 401 and by the other subscriber with 403. Public reads after the refusals confirmed the published text, authors, identifiers and reply relationships. Both subscribers reloaded after each save. The question retained its answer and the direct answer stayed between its question and the nested response.

## What changed

Ghost’s [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L16-L58) opens the saved HTML and places the caret at the end. The [editor configuration](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/editor.ts#L15-L48) enables links. [Form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L80-L100) serializes the HTML and the [API client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287-L302) sends it. The [edit action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845-L879) replaces the matching question or answer. The [upstream browser test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L872-L887) checks that replies stay visible while editing.

The Worker formerly accepted one anchor with an optional break. A second anchor sent the paragraph to a text area. After any wording change, the plain text replaced the saved HTML. The [editor](../../apps/worker/src/source/comments.js#L235) now keeps both text links in place in the filtered paragraph. No matching by label is needed. The display filter still excludes unsupported destinations. Server permissions, filtering and storage are unchanged.

### A line feed in an address

Independent review found that the first correction converted line feeds throughout the serialized HTML. The [additional comparison](../../packages/parity/test/edit-comment.test.ts#L964) seeds the first address as `/ma&#10;ps/`. The publication stores a line feed in that attribute. The author opens Edit and clicks Save without typing.

Both Ghost builds kept the line feed. The first Worker correction sent `/ma<br>ps/` and returned `/ma&lt;br&gt;ps/`. The [revised serializer](../../apps/worker/src/source/comments.js#L219) converts line feeds to breaks only in text nodes. It leaves attributes alone. The original address now survives the request, response, public read and both subscribers’ views at both widths.

## Reproduce

Use the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [two-link commands](../../packages/parity/README.md#edit-between-and-after-two-links). Build the pinned client in a temporary export. Run the packaged client with the bundle variable unset, then set it to the temporary build before running the pinned client. Keep captures under the ignored `packages/parity/test-results/edit-comment/` directory.

To reproduce the original loss, bring only the new edit comparison into a disposable export of [143e59f](https://github.com/lukonik/ghostflare/commit/143e59f3d2aa90640b4d16624753c4f1d9ad1768). Both tests stop at zero anchors instead of two. To observe the first write in a diagnostic copy, log the editor type and link count in place of the two editor link assertions. Expect `html(next.text)` for the first save and use the existing public read before stopping that sequence. The original Worker sent and stored `<p>Check the route today and the route again.</p>`.

For adjacent behavior run the [same 30 files as #170](G15d-linked-text.md#reproduce), keeping the comments API and browser files together. Use the [content, database, inventory and audit checks](G15d-comment-sorting.md#reproduce) and the [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The pinned client and Worker each caught eight altered destinations across the two authors and two more changes to the line feed in the unchanged question. Only copies of the observed requests were changed. The real submissions went to the disposable publication unchanged. The reviewer confirmed the serializer correction and the new regression. Review also narrowed the [reader guidance](../../docs/workspace.md#L199) to otherwise plain paragraphs and corrected the [port list](../../packages/parity/README.md#compare-edits-to-a-saved-comment).

### Visual review

Independent visual review checked all 48 triples from the focused runs. Each used the same thread, width, subscriber and action. Compare `{packaged,ghost,worker}-two-links-{question,answer}-{between,after}-{before,opened,typed,saved,writer,other}-{1280,390}.png`. The writer is the author of the linked paragraph. The last two captures show each subscriber after reload. The questioner writes in the first thread and reads the other subscriber’s answer in the second.

All 48 pairs from the two Ghost builds were byte-identical. A first attempt to switch builds had left the bundle variable unset and repeated the packaged run. The pinned run used the explicit path to a separate build. The two client bundles had different SHA-256 digests and the two capture sets had separate write times in their corresponding runs. The restored Ghost captures and the Worker captures after the serializer change matched the reviewed sets byte for byte. The reviewer found small rendering differences on the Worker, including about a pixel of vertical offset in `question-between-saved-390`. The sampled views agreed on labels, wrapping, controls, replies and edited markers. The browser assertions check destinations, focus and caret positions separately.

### Regression checks

Across 30 files, 79 shared cases passed per site and eight more passed on the Worker. The Ghost total includes the separate restored address check added during review. The Worker-only cases covered a display-only telephone link, focus and drafts during reply delivery, repeated navigation, deletion focus, stale Portal controls and longer newsletter lists. Separate assertions still record the different outcomes on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The pin, reference startup, smoke and shutdown, frozen installs, client and Worker builds, typecheck, lint and formatting passed. All 25 content observations agreed. The first serial database run passed 187 of 188 tests. The custom credentials case in `api-keys.test.ts` exceeded five seconds during concurrent browser runs. It passed unchanged in 4.260 seconds on the full serial retry and all 188 database tests passed.

All 130 Worker tests passed serially. With offline settings, a shared Node compile cache, `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`, the unconfigured preview took 7.173 seconds in warmup, 4.001 seconds alone and 3.348 seconds in the full suite. Both default runs returned 200 for the homepage and 503 for unconfigured Admin setup. Warnings covered upstream pnpm settings, a dependency’s Node.js range, Vite configuration, large chunks, experimental SQLite and a busy inspector port.

Independent inventory review verified 10,202 unique paths in 69 groups. Removing only #175’s assignment, five operations, evidence and review in memory recovered the previous manifest. Regeneration preserved the new manifest. All 261 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 854 operations and 112 comparison files. Six classification decisions remain open.

## Limits

The [Worker editor](../../apps/worker/src/source/comments.js#L235) still uses the plain text fallback for two links plus a break, more links or mixed formatting. A subsequent wording change in those cases can lose markup. Editing the link labels or destinations, paste, simultaneous writes, quotes and moderation remain separate. The decisions on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision) and the [release review](../sessions/phase-9.md) remain open. No new exception was approved.

## Reporting a comment

[G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces) also calls for a reader to report a comment. The [existing API check](../../packages/parity/test/comments-api.test.ts#L235-L244) verifies a report and the resulting staff queue. The [author menu comparison](G15d-saved-comment.md) does not cover the reporting dialog.

The pinned [reader menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/not-author-context-menu.tsx#L11-L39) offers a responsive report label. The [dialog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/popups/report-popup.tsx#L17-L112) shows Report, Sending and Sent. The [Worker](../../apps/worker/src/source/comments.js#L1116) uses a general confirmation dialog and an inline acknowledgment. These are source observations. The interaction still needs a paired comparison.

On separate public Source articles under All members, have the answering subscriber report the question and the questioner report the direct answer. Use the [two threads above](#paired-results) and plain URLs. At both widths, compare the non-author menu, keyboard access, cancel and reopen, confirmation, focus, pending and sent feedback and dismissal. Check the exact request and response, the staff queue after cancel and after sending, unchanged public messages and replies on reload, and which controls are available to guests and authors. Use only the local mailbox. Keep suspension, additional moderation actions, failures, duplicate reports and notification delivery separate.
