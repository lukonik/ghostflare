# Editing an answer while another reply loads

[Phase 8.5 · #168](https://github.com/lukonik/ghostflare/issues/168) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #134, #156, #157 and #166.

**The edit is saved even when an earlier list puts the old text back on screen.** Reloading the article shows the revision. Waiting for the second reply to appear before editing keeps the revision visible throughout.

## Two response orders

The [browser test](../../packages/parity/test/deep-replies.test.ts) uses a public Source article under **All members**. One free subscriber asks “Which pier?” and another answers “The west pier.” The answering subscriber opens the article without a fragment and posts “Board at eight.” as a second direct answer. Chrome holds the real replies response after checking that it contains both messages and the original wording. The questioner makes independent reads after each response.

Both local Comments UI 1.6.0 builds ran on Ghost 6.85.0 with SQLite before the Worker on local D1. The following results agreed at 1280 × 800 and 390 × 844.

| Step | Edit while waiting | Edit after delivery |
| --- | --- | --- |
| POST succeeds | Two comments on screen. The submitted text is locked beside a spinner. The questioner already reads three messages. | Same |
| Open Edit | Available while the reply form is busy. Both forms are visible. | Available after the second answer appears and its highlight fades. |
| PUT succeeds | “The east pier.” appears with **(edited)**. The count stays at two. | “The east pier.” appears with **(edited)**. The count stays at three. |
| List arrives | After the PUT, the first answer returns to “The west pier.” and loses its label. The questioner still reads “The east pier.” | Before the PUT, the first answer reads “The west pier.” without a label. |
| Reload | Three messages. Only “The east pier.” has an edited label. Both answers are in view. | Same |

The editor opened with the caret at the end of the first answer. Clearing and replacing the paragraph preserved focus and left the caret at the end. Neither edit moved the page. The list closed the reply form, raised the count to three and marked only “Board at eight.” Its paragraph settled within six pixels of center before and after the highlight faded. The plain article address stayed unchanged. The reload comparison checks visibility of both answers. Exact offsets remain [separate](G15d-permalink-reply.md#navigation-and-review).

The browser read the count and the first Best page on entry and reload. Between them it issued three requests in the same order in both cases. Only the response order changed.

1. POST to `/members/api/comments/` with the article ID, question ID, published status and second paragraph returned 201 and a distinct ID.
2. GET to `/members/api/comments/{question}/replies/` with `limit=100&page=1` returned 200 with both original answers and no next page.
3. PUT to `/members/api/comments/{answer}/` with the first answer’s ID and `<p>The east pier.</p>` returned 200 and an edit timestamp.

The questioner verified the published status, IDs, authors, HTML, edit timestamps and relationships. Both answers had the same parent and no intermediate target. Reloading showed the saved text without a second PUT. The original Worker already showed the earlier list after the edit. The comparison records this shared behavior. No exception was proposed or approved.

## Form timing and review

The pinned [reply form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/reply-form.tsx#L27) awaits [addReply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L132), including the follow-up read, before [closing](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L80). The first answer’s [author menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/comment-context-menu.tsx#L82) still offers Edit. [editComment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) replaces just that answer. The arriving list replaces both. This comparison combines the upstream [reply](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L275) and [edit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/actions.test.ts#L838) actions. The [stale list control](G15d-stale-replies.md) separately covers a missing second answer.

The [original Worker](https://github.com/lukonik/ghostflare/blob/6c21b7d7b38e5f3069800e21c1a4e33c2bece1d8/apps/worker/src/source/comments.js#L449) closed the form on POST. Both tests failed at **Keep the busy reply form until the list arrives**. At each width the first answer moved back up 200px while the read was pending. On Ghost the form kept the answer 228px below its initial position. The [28px margin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/form.tsx#L415) sits inside [the padding above existing replies](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L382). The [script](../../apps/worker/src/source/comments.js) now closes the form when the read finishes. The [styles](../../apps/worker/src/source/comments.css) include the extra margin in the gap and connector. No API, permission, storage or template change.

Independent review found a regression in the first correction. Choosing **Oldest** during the held read rebuilt the thread with the already posted reply in an editable form. Typing there risked losing new text when the old request finished. The Worker now marks a draft as posted after the POST and excludes it from restoration. The Worker-only test found one reopened form before that guard and none afterward. At both widths the author could start a new draft, release the list and still read the unsent text. Only the original POST occurred. Independent re-review found no remaining blocker.

Independent visual review compared 60 captures across the two response orders, three clients, two widths and five stages. The busy forms, controls, spacing, answer text and labels agreed during submission and editing. The first reload captures caught Ghost mid-fade. After adding the same opacity check as on entry, all 12 new reload captures showed both answers clearly.

The [plain reload offsets](G15d-permalink-reply.md#navigation-and-review) still differ. In both orders the top of the questioner’s portrait was at 295px on Ghost and 248px on the Worker at desktop width. On the phone it was at 316px and 166px respectively. Compare `ghost-reload-390.png` with `worker-reload-390.png` in either folder. Both answers fit, but the Worker’s heading was above the viewport. These captures cannot isolate the effect of scroll restoration from page layout. In `reply-edit-settled/worker-put-1280.png` the social icons were about 48px below their Ghost position while the discussion rows aligned within two pixels. The [footer difference](G15d-deep-replies.md#browser-back-and-visual-review) remains open.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [reply list commands](../../packages/parity/README.md#edit-while-a-reply-list-loads). Use `-t 'Edit an answer with a'` for the two shared cases and `-t 'A refresh cannot'` on the Worker for the draft regression. For the original failure, build a separate export of 6c21b7d with only the updated comparison file. To reproduce the intermediate failure, use the corrected Worker in a disposable export, remove the assignment to `saved.posted` from the reply save callback and rebuild.

Run the [29 adjacent files](G15d-guest-actions.md#reproduce) with `paged-answer.test.ts` in place of `deep-replies.test.ts`, then run the rest of the deep reply file. Keep `comments-api` and `comments-browser` together in one serial group. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

An early measurement targeted a paragraph that Ghost removes during editing. Measuring the answer row fixed the probe. An initial assertion referenced test data inside the page context. The test now reads the locked state and value together and compares them outside the page. Typecheck caught a property access on a possible SVG element. The check now reads the editor’s attribute. One packaged run appended the replacement after the original text. The test explicitly selects and clears the paragraph, verifies the empty editor and checks the replacement before saving.

Both Ghost clients and the Worker passed both response orders. The pinned client and Worker each detected four deliberately altered observations of the first answer after list delivery. No response body or saved text was changed for that check.

The 30 files passed 68 shared cases per site and five additional Worker cases. The latter cover sorting after posting, deletion focus, repeated navigation during loading, stale Portal controls and the longer newsletter directory. The [late Best page](G15d-pending-sort.md#late-page-decision) retains its separate expected results. The two new shared cases and the Worker regression ran separately from the ten existing deep reply cases. After visual review, the focused comparisons and deliberate changes ran again with the reload opacity check.

The pin, reference startup, smoke and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 188 database and 130 Worker tests passed. The unconfigured preview took 4.784 seconds in warmup, 3.713 seconds alone and 1.747 seconds in the serial suite. The last two used the default timeout. Warnings concerned upstream pnpm settings, a dependency’s Node.js range, Vite imports and large Worker chunks. Preview selected another local inspector port when the default was busy.

All 254 migration checks passed. Regeneration preserved the updated manifest. Independent inventory review repeated discovery across 10,202 paths in 69 groups with no missing entries or duplicates. Removing only #168’s six operations and associated records in memory restored the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 818 operations and 112 files. Six classification decisions remain open.

## Unsaved edit

Independent review identified a different order to check. Open Edit while the list is pending. Type a revision and place the caret inside it. Release the list **before Save**. Compare focus, selection, continued typing without refocusing, the second answer’s highlight and position, requests, Save and reload with opening Edit after delivery. Ghost [keys each answer by ID](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/reply-tree.tsx#L65) and [positions the caret on editor creation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/forms/edit-form.tsx#L27). The Worker replaces the reply group and restores draft text. The effect on focus and selection needs browser evidence.

Other concurrent writes, redraws before POST completes, longer lists, failed reads, moderation and exact timing remain separate. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release review](../sessions/phase-9.md) remain open.
