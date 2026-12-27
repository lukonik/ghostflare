# Returning to a Source answer while page two loads

[Phase 8.5 · #165](https://github.com/lukonik/ghostflare/issues/165) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #138, #145, #148, #149, #158 and #164.

**The reader lands on the answer they opened.** Returning to its link while the remaining questions load keeps the reply within six pixels of center once scrolling stops. If the reader stays at `#ghost-comments`, that address remains in the browser and the original answer still gets a temporary highlight. Both Ghost clients keep the opening answer as their target because they start listening for fragment changes only after loading the discussion.

## Comparison

The [browser comparison](../../packages/parity/test/paged-answer.test.ts) opens a tall public Source article under **All members**. The [fixture](../../packages/parity/paged-discussion.ts) dates 24 questions a second apart with equal scores. A second free subscriber answers question 22. That subscriber follows the answer's direct link. The comparison holds the automatic second page and switches to the discussion address. It runs three fresh visits per width in Chrome. The packaged and pinned builds of Comments UI 1.6.0 on Ghost 6.85.0 with SQLite ran before the built Worker on local D1.

| Visit | Action while page two is pending | Address after loading |
| --- | --- | --- |
| Quick return | Follow the same answer link immediately. | Answer |
| Return during motion | Start a smooth scroll toward the discussion. Return after moving more than 50px. Check that the page is still moving toward the discussion before releasing page two. | Answer |
| Stay | Leave the address at the discussion and observe two animation frames. | Discussion |

**While waiting**, Ghost showed a spinner and no questions. The Worker showed the first 20 questions and a loading message. Neither showed the answer or a mark. On a return, the Worker looked up the answer again. The comparison waits for that response only on the Worker. Each visit had a single request for page two. The [original Worker check](../../packages/parity/test/paged-answer.test.ts#L109) still returns as soon as page two is requested.

**After release**, both Ghost clients and the corrected Worker showed 25 messages in Best order with one answer below question 22, no remaining page and no loading indicator. Only the answer was marked. The paragraph stayed within six pixels of the viewport center before and after the highlight faded. The questioner reread both pages and confirmed the authors, text, order and parent relationship.

## Reproducing the missed landing

The [earlier failure](G15d-focused-edit.md#returning-to-an-answer-while-page-two-loads) came and went under load. A local diagnostic sampled each animation frame from the pending page request until the answer settled. It recorded the fragment, article scroll offset, top of the discussion, visible message count, Worker loading-line height, mark and answer midpoint. The shared test checked the Ghost spinner separately. For Ghost, add the iframe's top to the answer's position inside it. The signed offset is the paragraph midpoint minus half the viewport height. Negative values mean the reader sees the paragraph above center.

The first traces let the fragment alone initiate motion. Both Ghost builds stayed at scroll position zero while waiting, even after a pause of over a second. The [original Worker](https://github.com/lukonik/ghostflare/blob/967ed6bbf1b203fe1a41507e1d15030e6c81c70e/apps/worker/src/source/comments.js#L1190) immediately scrolled toward the discussion. At 1280px the scroll position rose from 96px at release to 121px in the last frame before the answer appeared. It then jumped to 4557px. At 390px it rose from 77px to 122px and jumped to 4366px. The 22px loading line cleared as the list grew from 20 messages to 25.

| Viewport | Original Worker, quick | Original Worker, returning during its scroll | Original Worker, stay | Both Ghost clients, marked | Corrected Worker, settled |
| --- | ---: | ---: | --- | ---: | ---: |
| 1280 × 800 | −4.89px | −28.89px | Section at top, no mark | −1.89px | +0.11px |
| 390 × 844 | −5.23px | −30.23px | Section at top, no mark | −2.23px | −0.23px |

The paragraph midpoint in the document was 4928.11px on desktop and 4757.77px on the phone in every trace. Subtracting half the viewport height gives the scroll positions needed to center it, 4528.11px and 4335.77px. The original Worker scrolled past those positions during motion. The shared regression explicitly starts motion on **both** sites so it exercises a real mid-scroll return on Ghost too. It reproduced a 48.89px miss on the original desktop Worker. The Ghost column shows the marked landing in both diagnostic runs. After the mark faded, subtracting the deliberate 12px change from each failed measurement gave the same values for the pinned client and the offsets in the last column for the corrected Worker. The packaged client also passed the six-pixel check after fading. Its exact post-fade values were not logged.

## Correction and review

Ghost [captures the opening fragment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/index.tsx#L51) and [loads the target and its parent’s page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L317) before [mounting the discussion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content-box.tsx#L89). The [fragment listener](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L192) therefore misses the trip to the discussion while loading. The [initial scroll](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L253) follows the answer and the [highlight action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L965) clears the mark. The [upstream later-page test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L543) checks visibility. Here the real second page also tests the interaction between movement and loading.

The [Worker](../../apps/worker/src/source/comments.js) associates the opening answer with the automatic page read. While that read is pending, the discussion fragment leaves the original navigation in charge. Returning to the answer verifies it again, waits for the same page and redirects smooth scrolling to the answer. Other destinations can still supersede that navigation. Manual pagination never sets the opening answer. The loading line, timing limits, shared [landing check](../../packages/parity/comment-links.ts#L143), APIs and storage are unchanged.

Independent architecture review traced the difference to when the fragment listener runs. Code review confirmed that a different target clears the pending selection and manual reads keep their own behavior. Independent visual review compared all 18 highlighted views. The visible questions, nesting, text, controls and highlight matched. The Worker content appeared about two to four pixels lower at both widths. Screenshots show the landing. The browser checks cover motion, addresses and loading separately.

## Reproduce

Follow the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [pending answer commands](../../packages/parity/README.md#return-to-a-linked-answer-while-page-two-loads). For the original miss, build a separate export of 967ed6b with the updated `packages/parity/test/paged-answer.test.ts`. Run the Worker with `-t 'initial answer survives'`. To inspect the natural movement, omit the call to `scrollIntoView` in a diagnostic copy, sample the bounds above with `requestAnimationFrame` and allow the stationary Ghost visit to proceed without requiring movement.

For the adjacent comparisons, use the [same discussion files as #164](G15d-focused-edit.md#reproduce). Run `paged-answer` separately and include `deep-replies` in the other 29 files. Keep `comments-api` and `comments-browser` together in a serial group. Use the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [preview warmup](G05f-read-more.md#worker-preview-startup).

## Verification

In changed mode the pinned client and Worker each rejected six offsets increased by 12px after the mark faded. They also caught the moved question in the existing edit comparison. The restored file and 29 adjacent files passed 64 shared cases per site and four additional Worker cases across attempts. The checks for the [late Best page](G15d-pending-sort.md#late-page-decision) still assert separate outcomes.

The original Worker-only return passed in the focused run, again in the full restored file and four more times during other comparisons. Each run checked both widths. The [manual fragment checks](G15d-pending-fragment.md) exercise both question and answer links while a reader’s **Load more** request is pending.

One eight-file Worker group reported an unhandled Playwright error in [comment sorting](../../packages/parity/test/comment-sorting.test.ts). All 16 tests passed but the run exited with an error. The [local request handler](../../packages/parity/member-helpers.ts#L153) reported that a route had already been handled. Repeating the entire group without changes passed all 16 tests with no unhandled error. The cause remains unconfirmed.

The pin, reference startup, smoke check and shutdown, frozen installs, builds, typecheck, lint and formatting passed. All 25 content comparisons agreed. All 188 database and 130 Worker tests passed. Unconfigured preview took 4.829 seconds in warmup, 3.274 seconds alone and 4.295 seconds in the serial suite at the default timeout. Warnings included pnpm settings, a client dependency’s Node.js range, Vite imports and large Worker chunks.

All 251 migration checks passed. The inventory covered 10,202 paths in 69 groups. Regenerating the manifest twice produced identical bytes. Independent inventory review removed only the five new operations and other #165 records in memory and recovered the prior manifest. The historical audit still has 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 801 operations and 112 files. Six classification decisions remain open.

## Limits

The Worker still presents the first 20 questions while Ghost shows only a spinner. This comparison covers the answer destination, loading state and final list. Intermediate layout, exact animation timing, other direct targets, additional automatic pages, failures, resizing, concurrent changes, keyboard order and [edits in the full discussion](G15d-focused-edit.md#editing-in-the-full-discussion) remain separate. The [whitespace refusal](G15d-first-comment.md#whitespace-refusal), [late Best page](G15d-pending-sort.md#late-page-decision) and [release gate](../sessions/phase-9.md) remain open.
