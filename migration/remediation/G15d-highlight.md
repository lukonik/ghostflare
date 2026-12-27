# Editing a highlighted question or answer

[Phase 8.5 · #174](https://github.com/lukonik/ghostflare/issues/174) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #134, #138, #144, #170, #172 and #173.

**Opening Edit during a permalink highlight used to turn a link into plain text.** The author can now start editing immediately. The link survives Save and the yellow highlight never enters the editor or the saved paragraph.

## Paired results

[Batch 128](https://github.com/lukonik/ghostflare/blob/9c1840f43da8d071c5cc082775bab1b73b24d23f/migration/sessions/phase-8.5.md#resume) assigned [the highlighted edit](G15d-further-edits.md#editing-a-highlighted-comment). The [question](../../packages/parity/test/edit-comment.test.ts#L656) and [answer](../../packages/parity/test/edit-comment.test.ts#L791) comparisons ran in Chrome at 1280 × 800 and 390 × 844. Two free subscribers signed in using a loopback mailbox on each publication. Each visit used a fresh public Source article under **All members** with one thread.

- In the first thread the questioner wrote “Check the route first.” The other subscriber answered “The Sunday crossing leaves at eight.”
- On another article the questioner asked “Which pier?” The second subscriber answered “Check the route first.” The questioner replied “Thank you.” beneath the answer.

Only “the route” linked to `/maps/`. The author of that paragraph followed its `#ghost-comments-{id}` URL. The other subscriber opened the plain article. In each sequence the author chose **Edit**, pressed Backspace six times at the end of the text, typed `before boarding.` and chose **Save**.

Both local Comments UI 1.6.0 builds ran first on Ghost 6.85.0 with SQLite. Each build and the Worker on local D1 covered eight visits across the two authors, two sequences and two widths.

| Observation | Packaged Ghost, pinned Ghost and corrected Worker | [Worker before the fix](https://github.com/lukonik/ghostflare/blob/9c1840f43da8d071c5cc082775bab1b73b24d23f/apps/worker/src/source/comments.js#L944-L991) |
| --- | --- | --- |
| Follow the link | The target paragraph settles within six pixels of the viewport center. Only that paragraph is marked. Its menu offers Edit and Delete. | Same |
| Open Edit while highlighted | The editor has focus and a collapsed caret after “first.” It contains the underlined link and no mark. Cancel and Save are enabled. | A focused text area with no anchor |
| Save before the highlight expires | The revised paragraph retains the link. The mark returns briefly and then disappears. | The request and saved paragraph both contain `<p>Check the route before boarding.</p>`. The highlight is gone. |
| Wait for the highlight to disappear before opening Edit | The same editor and saved link. Save leaves the revised text unmarked. | The link survives and the text stays unmarked. |
| Reload both views after the corrected save | The direct URL marks the revised paragraph again. The plain article shows the revision without a mark. Only the edited message shows **(edited)**. | After the early edit the link is already missing from the public read. |

Each corrected save made one PUT to `/members/api/comments/{id}/` without a query. The only field was `comments`, an array containing one object with the target’s `id` and this `html`.

```html
<p>Check <a target="_blank" rel="ugc noopener noreferrer nofollow" href="/maps/">the route</a> before boarding.</p>
```

All eight saves per site returned 200 with that HTML and an edit timestamp. Focus returned to the discussion document’s body. Attempts to overwrite the revision as a guest and as the other subscriber returned 401 and 403 respectively. Fresh public reads confirmed the text, published status, authors and reply relationships. Reloading preserved both rows in the question case and all three in the answer case.

## Why the link disappeared

Ghost’s [navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L128-L136) selects the comment. [CommentBody](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L470-L506) wraps the paragraph contents in a temporary mark. [EditForm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L16-L58) loads the saved HTML and selects the end independently. The [members API](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L287-L302) sends the revision. The [edit action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845-L878) replaces the question or answer while the [highlight action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L965-L981) keeps its original timeout. The [upstream permalink test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L154-L174) checks the mark on arrival.

The Worker previously chose the editor by examining the [displayed paragraph](https://github.com/lukonik/ghostflare/blob/9c1840f43da8d071c5cc082775bab1b73b24d23f/apps/worker/src/source/comments.js#L213-L240). During the highlight the first element was a mark. This hid the anchor from that check, so a text area handled the edit. Saving rebuilt the paragraph from plain text. Replacing the row also discarded the mark.

The [editor](../../apps/worker/src/source/comments.js#L213) now loads saved HTML through the existing [display filter](../../apps/worker/src/source/comments.js#L158). The [replacement row](../../apps/worker/src/source/comments.js#L1120) picks up the [active highlight](../../apps/worker/src/source/comments.js#L1223) only for the same ID. Both copies share the original timer. No server, filtering, persistence or permission change.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [highlighted edit commands](../../packages/parity/README.md#edit-a-highlighted-comment). Use a temporary export to build the pinned client. Run the packaged client, the pinned build and then the Worker. Compare the opening, focused editor, typed revision, saved row and both subscribers’ reloads.

To see the original failure, bring only the updated edit comparison into a disposable export of [9c1840f](https://github.com/lukonik/ghostflare/blob/9c1840f43da8d071c5cc082775bab1b73b24d23f). Both tests stop at the missing anchor on entering Edit. To inspect the actual saves, use a diagnostic copy of the comparison. Record the editor type and anchor count on opening and typing. Log the outbound and returned HTML, visible marks and fresh public read before asserting the revised link. The original Worker lost the link on all four early edits. The four later edits preserved it.

Run [the same 30 files as #170](G15d-linked-text.md#reproduce) for adjacent behavior. Keep the comments API and browser tests in the same serial group. Use [the content, database, inventory and audit checks](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

The complete edit comparisons passed eight shared cases per site and the additional Worker case for the unchanged telephone link. In changed mode both sites caught 16 altered destinations, six missing breaks, four missing quote wrappers and an inverted Save state. The new cases account for eight of those destinations. The comparison alters a copy of the observed request. The server receives the original HTML.

Independent code review found no blocking issue. The reviewer identified a risk in checking the temporary highlight after two unrelated requests. The test now checks the mark immediately after the form closes and before running the denials.

The initial runs with real time passed on both Ghost builds and the Worker. During a later packaged run under load, the quick answer edit reached Save without the expected highlight. Over 2.5 seconds had elapsed between the first and last captures before Save. For the [quick sequence](../../packages/parity/test/edit-comment.test.ts#L381), Playwright now pauses the browser clock after arrival, advances it for editor focus and resumes it after the saved view. The test waits for the original timeout to clear the mark. The other sequence lets the mark disappear before opening Edit. This distinguishes the two states without treating the machine’s screenshot speed as a requirement.

Both Ghost builds and the Worker passed the final timed comparisons. The pinned client and Worker each detected all eight changed destinations again. Independent re-review cleared the timing concern. The test checks that the mark disappears. Source review confirmed that replacing a row preserves the original timer.

Across 30 files, all 76 shared cases passed on each site. Eight additional Worker cases passed for the unchanged telephone link, focus during reply delivery, draft preservation, repeated navigation, deletion focus, stale Portal controls and the longer newsletter list. The separate observations for #131, #155 and #169 still differ by site.

The pin, reference startup, smoke and shutdown, frozen installs, client and Worker builds, typecheck, lint and formatting passed. All 25 content observations agreed. The serial suites passed 188 database and 130 Worker tests. With offline settings, a shared Node compile cache, `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`, preview took 5.535 seconds in warmup, 3.149 seconds alone and 3.614 seconds in the full suite. Both default runs returned 200 for the homepage and 503 for unconfigured Admin setup. Warnings covered upstream pnpm settings, a dependency’s Node.js range, Vite configuration, large chunks, experimental SQLite and a busy inspector port.

Independent visual review checked 144 final captures under `packages/parity/test-results/edit-comment/`. Compare `{packaged,ghost,worker}-highlight-{question,answer}-{during,after}-{before,opened,editor,saved,author,reader}-{1280,390}.png`. The `author` view belongs to the questioner and `reader` to the answering subscriber. Of the 48 pairs from the two Ghost builds, 42 were byte-identical. Finishing the plain article fade before capture resolved the initial opacity mismatch. The direct reloads still show small variations during the animation. The link, highlight, controls, labels and nested response agreed. In `question-during-before-390` the Worker’s composer border was two pixels lower. In `question-during-before-1280` the desktop footer icons were about 50 pixels lower, as in the [earlier comparison](G15d-unavailable-submission.md#review-and-limits). The browser assertions check focus and navigation separately.

Independent inventory review reconciled 10,202 unique paths across 69 groups. Two regenerations produced the same manifest. Removing only #174’s assignment, five operations, evidence and review in memory recovered the previous manifest exactly. All 260 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 849 operations and 112 comparison files. Six classification decisions remain open.

## Two links in a paragraph

The [editor selection](../../apps/worker/src/source/comments.js#L229) still accepts one anchor with an optional trailing break. A paragraph with two anchors can fall back to plain text. This is a source observation. [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces) still requires formatted edits to preserve markup and replies.

On plain article URLs, compare a linked question with an answer and a linked direct answer with a nested response. Use “Check the route first and the route again.” Link the first “the route” to `/maps/` and the second to `/updates/`. Replace “first” with “today”, save and reload. Then replace “again.” with “tomorrow.” and save again. Check each destination independently before and after both revisions. Preserve the authors, replies, denials and both subscribers’ reloads.

Keep changes to the labels or destinations, other formatting, quote creation, simultaneous writes, moderation, precise transition timing and other permalink targets separate. No exception was approved. Keep [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision), [#169](G15d-reply-draft.md#draft-loss-decision) and [#45](../sessions/phase-9.md) open.
