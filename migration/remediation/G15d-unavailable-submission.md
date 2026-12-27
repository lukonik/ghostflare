# Posting from an unavailable comment link

[Phase 8.5 · #151](https://github.com/lukonik/ghostflare/issues/151) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #133, #138, #139 and #150.

**The unavailable-link notice stays above the editor when a subscriber posts a new question.** The new text gets a temporary highlight. The address still points to the unavailable question. Reloading shows the notice and the saved discussion without a highlight.

## Paired observations

The [comparison](../../packages/parity/test/unavailable-submission.test.ts) uses the [#139 fixture](../../packages/parity/comment-links.ts) on Ghost 6.85.0 with SQLite, both [local Comments UI 1.6.0 builds](G15d-saved-comment.md#two-client-builds) and the built Worker with local D1. Each build ran eight visits at 1280 × 800 and 390 × 844 in Chrome. Each article was public and tall, with **All members** selected. Synthetic sign-in messages stayed in the local mailbox.

One subscriber asked the original ferry question. The second subscriber opened a direct link, waited for any initial highlight to fade and submitted “Can I bring my bicycle?” from the fully expanded main editor. The links covered an absent ID, a second question hidden by staff, one deleted by its author and a published control. None of the questions had replies.

| Step | Absent, hidden or deleted link | Published link |
| --- | --- | --- |
| Open | The notice appeared above the editor. The original ferry question was the only visible question. The count was 1. | The linked text was centered and marked above the ferry question. The count was 2. No notice. |
| Save | The notice stayed. The bicycle question appeared first with a temporary mark. The count rose to 2. | The bicycle question appeared above both others without a mark. The count rose to 3. |
| Reload | The notice returned. Both published questions stayed in order. Neither was marked. | The browser centered and marked the original linked text, now second. All three questions remained in order. |

All document reads returned 200. On entry and reload the browser requested the first 20 questions in Best order and the count, then read the linked ID once. The first two reads returned 200. The direct read returned 404 for the absent ID and 200 otherwise. Hidden and deleted text stayed out of the article, discussion, browser GET responses and guest reads. The guest’s direct read returned the corresponding status with null HTML for both moderated questions.

On each article a single POST returned 201. It published one paragraph under the second subscriber’s identity without a parent or reply target. The button became inactive. The address never changed. The client made no further discussion request before reload. A fresh guest listing confirmed all published IDs, bodies, order and empty reply lists. The [request checks](../../packages/parity/submit-question.ts) allow either start order for the first two reads, optional trailing slashes and parameter order. They reject duplicate parameters.

## Source and correction

Ghost’s [initial lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L240) checks publication status even for a comment on page one. [Initialization](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L365) stores the notice separately and leaves the selected ID empty if the target was unavailable. The [submission action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L113) prepends the response, increments the total and scrolls to the saved question. The [highlight rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx#L198) then permits the new mark when the selection is empty. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L176) exercise unavailable links before submission.

On [4bf40fe](https://github.com/lukonik/ghostflare/commit/4bf40fe459ea885f6d2ed8a5a9d696a7e875c052) the Worker skipped the direct read for the published control. For unavailable links it requested the post relation and made a second detail read for hidden and deleted questions. Saving from an unavailable link repeated the count, page and detail reads after the POST. The new text was unmarked and landed about 127 pixels below its expected position on desktop and 98 pixels below on the phone.

The [Worker](../../apps/worker/src/source/comments.js) now reads the target once on arrival and selects a published destination only from the current article’s pages. It remembers an unavailable initial ID until navigation changes it. Posting uses the existing prepend path and keeps the notice. An incomplete count, a pending page read, an unpublished response or an already rendered ID still triggers a refresh.

## Scroll position

The [shared form check](../../packages/parity/submit-question.ts) uses the [#150 expansion and collapse measurements](G15d-linked-submission.md#where-the-new-question-lands). It waits for the opaque header and a 40 or 48 pixel expansion, puts the button 340 pixels from the top and checks the downward movement and closed height. On each site the new paragraph settled within six pixels of one header height above center.

An unavailable link initially centered the 152 pixel loading area. A separate trace on the packaged client recorded the following positions during reload after the highlight faded. Each value is the distance in pixels from the viewport top to the top of the discussion.

| Viewport | Reserved frame at 400 px | Loader at 152 px | Settled |
| --- | ---: | ---: | ---: |
| 1280 × 800 | 11.48 | 259.48 | 11.48 |
| 390 × 844 | −18.22 | 15.78 | 345.78 |

The desktop article had only the footer below it. The second article on the phone also had related reading. Chrome limited the restored scroll to the available page height. When the frame shrank on desktop the loader stayed inside [Ghost’s 64 pixel margin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/helpers.ts#L217). After expansion the browser restored the earlier position. On the phone [Ghost’s resize handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L318) centered the loader. This comparison does not isolate screen width from the content below the discussion.

The Worker uses the space after the article to account for both frame heights on restoration. The first correction moved the desktop view in the wrong direction and missed the target by 95 pixels on all three unavailable links. The corrected desktop positions passed within two pixels. Phone reloads and initial arrivals passed the existing one-pixel loader check. Published links kept the six-pixel paragraph check.

## Review and limits

Independent code review found no blocking issue. The [#150 check](../../packages/parity/test/linked-submission.test.ts) now shares the submit and read assertions with this comparison. It still checks all loaded questions, the answer and remaining pages. The reviewer identified a separate sequence by inspection. After following an unavailable link, edit another question and then submit a new one. [Ghost’s edit action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L845) changes the comments. A Worker refresh may clear the initial selection state and suppress the next highlight. This sequence needs a browser comparison.

The visual reviewer inspected all 12 distinct pairs across 24 states. On each site the hidden and deleted visits produced the same images as the corresponding absent ID visits. All 72 captures were present. Both Ghost clients produced byte-identical results for all 24 states. The notice, editor, count, question order and highlights agreed. In some views the Worker discussion sat up to three pixels lower. The desktop footer icons sat about 50 pixels lower in `missing-saved-1280` and `published-arrival-1280`. This [earlier spacing difference](G15d-unavailable-comment.md#position-and-review) remains open. The browser assertions check the address. Stills alone cannot establish keyboard focus.

[Loading another page after posting](G15d-linked-submission.md#review-and-limits) remains unverified. Inserting a new question shifts the page boundary. [Ghost](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L54) filters repeated IDs when joining pages. The Worker checks IDs during append. Compare visible order, remaining pages and the repeated row on the plain and linked articles.

Rapid saves, repeated manual pagination clicks, interrupted loads, other article lengths and viewport sizes, longer reply threads, other moderation flows, rich editing, keyboard order and notifications remain separate. [#131](G15d-first-comment.md#whitespace-refusal) still needs a maintainer decision. No new exception. [#45](https://github.com/lukonik/ghostflare/issues/45) stays open.

## Reproduce

Use the [reference setup, smoke and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#post-a-question-from-an-unavailable-link). Run the [adjacent comparisons](G15d-staff-replies.md#reproduce) with this group.

```powershell
$group = @("test/paged-question.test.ts", "test/paged-answer.test.ts", "test/edit-answer.test.ts", "test/comment-sorting.test.ts", "test/edit-comment.test.ts", "test/first-reply.test.ts", "test/nested-reply.test.ts", "test/middle-reply.test.ts", "test/answer-fragment.test.ts", "test/staff-replies.test.ts", "test/comments-api.test.ts", "test/comments-browser.test.ts", "test/comment-post.test.ts", "test/comment-access.test.ts", "test/permalink-reply.test.ts", "test/parent-link.test.ts", "test/unavailable-comment.test.ts", "test/linked-sorting.test.ts", "test/unloaded-fragment.test.ts", "test/first-comment.test.ts", "test/saved-comment.test.ts", "test/linked-submission.test.ts")
```

Use the [database, content, inventory, manifest and audit commands](G15d-comment-sorting.md#reproduce). For the unconfigured Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) and the serial suite with the same compile cache, CI mode and the default timeout.

## Verification

In early runs both Ghost clients displayed the two original published questions in the opposite order. Ghost records whole seconds. Waiting 1.1 seconds between the two fixture questions as in [the sorting check](../../packages/parity/test/comment-sorting.test.ts) produced the intended order on both clients. The first full run on the pinned client timed out after the missing-link arrival capture. The next operation was a response body check. Its temporary publication held the ports for the next three setups. That project was removed. The exact cause of the timeout is unconfirmed. The final check inspects the browser bodies for hidden and deleted questions. For the absent ID it checks the browser’s 404 status and reads a fresh guest response. All four cases passed on both Ghost builds and the Worker. Adding an extra marked question to the observed result caused all eight intended failures on the pinned client and Worker. Restored runs passed.

Both sites passed all 28 shared adjacent cases, including the manual page request during a fragment change. Ghost skipped the two Worker-only cases. The Worker passed both deletion focus and following a direct link again during a pending page read. The packaged client also passed all three [#150 cases](../../packages/parity/test/linked-submission.test.ts) with the shared helpers.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint, formatting and 25 content comparisons passed. The client warned about pnpm settings, a dependency’s supported Node.js versions and Vite imports. The Worker build warned about chunk sizes. All 188 database and 130 Worker tests passed. Preview took 3.103 seconds in warmup and 2.163 seconds in the default suite.

All 237 migration checks passed. Inventory covered 10,202 paths in 69 groups. Repeated generation preserved the manifest. Independent review verified that removing only the #151 issue, evidence, review and four new operations from a copy recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 724 operations and 107 files.
