# Editing a second line or a linked answer

[Phase 8.5 · #172](https://github.com/lukonik/ghostflare/issues/172) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #134, #137, #166, #170 and #171.

**Changing a word on the second line used to remove a link on the first.** The same loss occurred when the author edited the words after a link in an answer. Both edits now preserve the label, destination and surrounding discussion.

## Paired results

[Batch 126](https://github.com/lukonik/ghostflare/blob/6a894ff73f8295e5bc7f19a3ee84a77ab39ea312/migration/sessions/phase-8.5.md#resume) assigned [two follow-ups](G15d-saved-break.md#further-edits). The [comparison](../../packages/parity/test/edit-comment.test.ts#L503) runs in Chrome at 1280 × 800 and 390 × 844. Each article is public and uses Source with **All members**. Two free subscribers sign in with a local mailbox. The packaged and pinned Comments UI 1.6.0 clients ran first on Ghost 6.85.0 with SQLite. The Worker used local D1.

The starting paragraph is “Check the route first.” Only “the route” links to `/maps/`. In the question cases, the other subscriber answers “The Sunday crossing leaves at eight.” In the answer case, the questioner asks “Which pier?” and responds to the linked answer with “Thank you.”

| Action | Both Ghost clients and corrected Worker | Original Worker at [6a894ff](https://github.com/lukonik/ghostflare/commit/6a894ff73f8295e5bc7f19a3ee84a77ab39ea312) |
| --- | --- | --- |
| Replace “first.” with “before boarding.” in a fresh question and save | Link kept, no break | Same |
| On a fresh question press Ctrl+Enter unchanged, reload and reopen Edit | Link kept, caret on the empty second line | Same |
| Move left and edit the words before that break | Link and one trailing break kept | Same |
| On a separate article repeat the shortcut and reload. Type “Bring a ticket.” at the starting caret and choose Save | Link on the first line, new words on the second | Same |
| Reload, reopen and replace “ticket.” with “pass.” | The caret starts after “ticket.” The link and the break survive Save. | Plain text editor with no anchor. The break survives but the link disappears. |
| As the answering subscriber change “first.” to “before boarding.” and choose Save | Link kept, no break. The question and nested response remain in place. | Plain text editor with no anchor. Save drops the link. |

Opening Edit focused the editor with a collapsed caret. The range before it included one break when starting on the second line. Moving left from the blank line crossed the break without changing the text offset. After Save, focus returned to the discussion document’s body. The [answer check](../../packages/parity/test/edit-comment.test.ts#L535) also checked that the response was visible while editing.

Each save sent one PUT to `/members/api/comments/{id}/` without a query. Its only field was `comments`, an array containing one object with the original `id` and `html`. The new button saves sent these paragraphs in order.

```html
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> first.<br>Bring a ticket.</p>
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> first.<br>Bring a pass.</p>
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> before boarding.</p>
```

The 200 responses included an edit timestamp and serialized each break as `<br />`. A guest’s overwrite returned 401 and the other subscriber’s returned 403. Fresh public reads confirmed the stored paragraphs, authors, published states and IDs. The answer and final response both belonged to the question. Only the final response pointed to the answer. Both subscribers reloaded after each save. They saw two or three messages as appropriate, the same nesting and **(edited)** only on the revised message.

## Where the link went

Ghost’s [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L16-L58) loads the comment HTML and selects the end. The [editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/editor.ts#L21-L36) supports links and hard breaks. The [form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L80-L91) submits HTML through the [members API](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287-L302). After [sanitization](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L166-L185), [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845-L878) replaces the question or its matching reply. The [upstream parent edit test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838) covers opening Edit with replies visible.

The [original Worker](https://github.com/lukonik/ghostflare/blob/6a894ff73f8295e5bc7f19a3ee84a77ab39ea312/apps/worker/src/source/comments.js#L213-L227) required the break to be the last node. Text following it disqualified the paragraph. [Answers](https://github.com/lukonik/ghostflare/blob/6a894ff73f8295e5bc7f19a3ee84a77ab39ea312/apps/worker/src/source/comments.js#L924-L951) always took the plain text path. The [corrected editor](../../apps/worker/src/source/comments.js#L213) checks the last **element**, so text may follow the break. Questions and answers now use the same filtered paragraph. No changes to permissions, storage or the [server filter](../../apps/worker/src/comments/content.ts).

## Keeping the caret

Independent review caught a regression in the first correction. When the author posted a second answer and its reply list arrived during Edit, the Worker restored focus only for a text area. The linked paragraph kept its draft but lost focus. A [Worker regression test](../../packages/parity/test/deep-replies.test.ts#L1251) recorded offset 0 instead of 22. The [fix](../../apps/worker/src/source/comments.js#L577) keeps the live paragraph with the draft and restores the two selection endpoints in the matching clone. This distinguishes the positions before and after a break. The reviewer rechecked the fix.

At each width the test now types without clicking again. In a revised draft, “early ” lands before “today.” In an untouched editor ending in a break, “Bring a pass.” lands after the break. The exact PUT and response keep the link. These are Worker regression checks. The [#169 draft loss decision](G15d-reply-draft.md#draft-loss-decision) remains open.

## Reproduce

Use the [reference](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [linked edit commands](../../packages/parity/README.md#edit-words-after-a-link). Start with the packaged client, then the separate pinned build. Run the Worker after building it. The initial packaged attempt expected `post_id` on a reply in the public listing. Ghost omits it there. The comparison uses the post-specific endpoint and checks the IDs of the parent and immediate target.

To reproduce the losses, copy the updated edit comparison into a disposable export of 6a894ff. The first failures are the text and caret on reopening the second line and zero links on opening the answer. To observe the original writes in that copy, wait for the editor and log its type, anchor count and selection before typing. Keep the same keystrokes and inspect the PUT and response before checking the resulting markup. At both widths the respective text area offsets were 38 and 22. The original PUTs were `<p>Check the route first.<br>Bring a pass.</p>` and `<p>Check the route before boarding.</p>`.

Run the [same 30 files as #170](G15d-linked-text.md#reproduce), including the [held reply regression](../../packages/parity/README.md#keep-typing-when-replies-arrive). Keep the comments API and browser cases together in a serial group. Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce) and the [preview procedure](G05f-read-more.md#worker-preview-startup).

## Verification

The packaged client passed all three linked comparisons. The pinned client and final Worker each detected eight changed destinations and six missing breaks in copies of the submitted data. The real requests were unchanged. All five restored edit cases passed on each site.

All 73 shared cases in 30 files passed on each site, plus seven Worker-only cases. The Worker cases cover the linked caret, focus moved elsewhere, posted and unsent replies, repeated navigation, deletion focus, stale Portal controls and long newsletter lists. The two shared typing cases also passed on a separate Ghost rerun after the Worker regression was added. The [late Best page](G15d-pending-sort.md#late-page-decision) and [unsaved edit](G15d-reply-draft.md#draft-loss-decision) comparisons still record different outcomes by site.

The pin, reference startup, smoke check and shutdown, frozen installs, both builds, typecheck, lint and formatting passed. All 25 content observations agreed. The serial runs passed 188 database and 130 Worker tests. With the same compile cache, offline settings, `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`, preview took 4.402 seconds in warmup, 4.039 seconds alone and 3.044 seconds in the suite. The two default-timeout runs returned 200 for the homepage and 503 for unconfigured Admin setup. Warnings concerned upstream pnpm settings, a dependency’s Node.js range, Vite configuration, chunk size, experimental SQLite and a busy inspector port.

Independent visual review covered 90 captures under `packages/parity/test-results/edit-comment/`. Compare `{packaged,ghost,worker}-link-{append,revise,answer}-{opened,editor,saved,author,reader}-{1280,390}.png`. Here `author` is the questioner and `reader` is the answering subscriber. Of 30 packaged and pinned pairs, 29 were byte-identical. The remaining phone pair for `link-append-editor` looked alike. The reviewer inspected all 30 pinned and Worker pairs. The pink underlined link, second line, response, bylines, labels and controls agreed. Vertical positions differed by about a pixel in some views, including `link-answer-opened-1280` and `link-append-opened-390`. The browser tests checked focus and keyboard behavior separately.

All 258 migration checks passed. Regeneration preserved the manifest. Independent inventory review accounted for 10,202 paths in 69 groups and recovered the previous manifest by removing only #172’s assignment, evidence, review and five operations in memory. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 838 operations and 112 comparison files. Six classification decisions remain open.

## Editing after a quote

The [G15d audit](../audit/follow-ups.md#g15--admin-and-discussion-surfaces) requires preservation of formatted comments. The [original discussion finding](../gaps.md#g15) includes lost quotes. The [pinned editor test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/editor.test.ts#L173-L209) creates a two-paragraph blockquote followed by a separate paragraph ending in a break. The Worker still uses a plain text area for that structure. The effect of a subsequent edit needs a paired comparison.

Seed that saved comment above another subscriber’s answer. On one article open Edit and save unchanged. On another, move before the trailing break and replace “paragraph” with “message” outside the quote. Check the quote and paragraph boundaries, final break, caret, PUT, response, answer, permissions and both subscribers’ reloads at both widths.

## Editing a highlighted comment

Independent review also identified a separate timing question. The Worker’s [temporary highlight](../../apps/worker/src/source/comments.js#L1203) wraps the target paragraph’s children in a mark. Opening Edit from a direct link while that mark is visible may bypass the linked editor. Compare with waiting for it to fade in a separate batch. This is a source observation only.

Edits inside a link, destination changes, multiple links, paste, other markup, simultaneous writes, moderation and notifications remain separate. Keep [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision), #169 and [#45](../sessions/phase-9.md) open.
