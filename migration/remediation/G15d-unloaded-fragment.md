# Following a link to a discussion thread that has not loaded

[Phase 8.5 · #148](https://github.com/lukonik/ghostflare/issues/148) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #138 and #145–147.

**Changing only the fragment leaves the reader in place until Load more brings in the linked message.** Reloading the address takes the reader straight to the message. If the reader followed the link before choosing Newest, Load more brings the thread back without replaying the jump.

## Paired observations

The [browser comparison](../../packages/parity/test/unloaded-fragment.test.ts) uses isolated Source publications with **All members** selected and a loopback mailbox. Ghost 6.85.0 ran with SQLite and [two local builds of Comments UI 1.6.0](G15d-saved-comment.md#two-client-builds). The built Worker used local D1.

At 1280 × 800 and 390 × 844 the [fixture](../../packages/parity/paged-discussion.ts) creates a tall public article. One free subscriber asks 41 questions one second apart with equal scores. Another answers question 22. A guest and the questioner each read all three pages through the member API and exercise both links in Chrome. The changed fragment and the Newest control start on separate publications.

Both Ghost clients and the corrected Worker passed 16 journeys each. The following outcomes agreed across all three builds.

| Action | Ghost and corrected Worker |
| --- | --- |
| Open the plain article and reach the discussion | HTTP 200. The count and page one load. Best shows questions 1–20, 42 comments and **Load more (21)**. Neither linked message is present. |
| Change only the fragment to question 22 or its answer | The address changes. No discussion request, unavailable notice, highlight, movement or list change occurs. |
| Choose Load more | One page-two request in Best order returns 200. The first 40 questions appear in order with one answer under question 22. Only the linked text is centered and marked. The count stays at 42 with **Load more (1)** available. |
| Reload at this address | HTTP 200. The count, first page, target and second page load. The same message is centered and highlighted in Best order. |
| Open the link directly, let the mark fade and choose Newest | The direct visit matches the reload. Newest replaces the discussion with page one, retaining the link and offering 21 more questions. |
| Choose Load more without changing that link | One page-two request in Newest order returns 200. The 40 questions and one answer reappear in order with one question left to load. The address and scroll offset stay unchanged. No new highlight appears. |

The test puts the top of Load more 300 CSS pixels below the viewport top before changing the fragment or clicking the button in the control. It compares unchanged vertical offsets exactly. For a new destination the [landing check](../../packages/parity/comment-links.ts) takes two equal measurements within six pixels of the viewport center. Captures follow row opacity checks. The test compares discussion request methods, paths, query parameters and statuses, using each publication’s own IDs. It treats a trailing slash and query parameter order as equivalent. Page one and the count may start in either order.

## Source and correction

Ghost [initializes from the address](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L331) and [reads the target](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L307) before paging. The [fragment handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L204) instead sets a destination and checks for an existing row. When [Load more](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/actions.ts#L27) appends comments, the [navigation hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L266) checks again and remembers the last jump. The [upstream link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L543) and [pagination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/pagination.test.ts#L19) tests cover the individual operations.

On [1608dee](https://github.com/lukonik/ghostflare/commit/1608deeed1381aea01495445d1a5f731cd8e2073) the guest’s new question fragment immediately requested the target with `include=post` and page two. The first page grew from 20 to 41 messages before the click. At desktop width the offset went from 4,424 to 4,476 pixels. On the phone it went from 4,230 to 4,253. The first Worker comparison failed on the premature mark. Both Ghost clients kept the original offsets until the click and then landed at 4,477 and 4,254.

The [Worker](../../apps/worker/src/source/comments.js) now remembers the new fragment when another page is available. A matching row on a later page consumes that destination. A new navigation or a successful list refresh clears it. Direct links and reloads use Ghost’s plain target read while paging. Only the current article’s ordered pages supply displayed rows. The separate thread insertion path still checks the post relation. [Repeating a direct link during a pending read](G15d-paged-answer.md#review-and-limits) keeps sharing that read.

## Review and limits

Independent visual review sampled 18 images during the runs and six Ghost and Worker pairs after recapture. The final inventory has 96 screenshots at the expected sizes. Both Ghost clients produced identical files for all 32 states. The final sample covered both widths, viewers, links and all four steps. The linked answer alone was marked in `guest-answer-fragment-loaded-1280`. The question alone was marked in `questioner-question-fragment-loaded-390`. Neither was marked in `questioner-question-sorted-loaded-1280`.

The Worker content sat about two to three pixels lower in the sampled landings. In `guest-question-fragment-1280` the subscription heading and form appeared about 48 pixels lower on the Worker even though Load more aligned to within a pixel. These spacing differences remain open. The captures omit the open sort menu and the direct visit before sorting. Static images cannot establish keyboard focus or animation timing.

Independent code review found no blocker for the settled visits and prompted stricter checks for repeated query parameters and late count requests. A separate timing case remains. If a reader changes the fragment while a manual page request is already pending, the Worker can also look up the destination. The [Ghost handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L204) records the destination. This source finding needs a paired comparison.

[Adding a top-level question after following a link](G15d-linked-sorting.md#review-and-limits), sorting during pending navigation, links belonging to another article, other off-page targets, longer threads, precise animation timing, keyboard order, deletion fallback, richer edits, moderation and notifications remain separate. Leave [#131](G15d-first-comment.md#whitespace-refusal) and [#45](https://github.com/lukonik/ghostflare/issues/45) open. No new exception.

## Reproduce

Follow the [reference setup, smoke and shutdown](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#follow-a-link-to-an-unloaded-thread-on-the-same-page). For adjacent coverage use the [previous group](G15d-linked-sorting.md#reproduce) and add `test/linked-sorting.test.ts` to `$group`. Use the [adjacent commands](G15d-staff-replies.md#reproduce) with that list.

Run the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce). For the unconfigured Worker use the [preview warmup](G05f-read-more.md#worker-preview-startup) and then run the serial suite at the default timeout with the same compile cache and `CI=true`.

## Verification

Both the pinned client and the Worker caught a removed highlight on the new link and an added one in the sorted control. The restored comparisons passed. The packaged client passed both cases as well.

The Worker passed all 22 adjacent cases, including deletion focus and the pending page read. Ghost skipped those two Worker cases and passed 19 of 20 shared cases in the group. The nested reply fixture stopped during [reader sign-in](../../packages/parity/member-helpers.ts) when the local link returned `success=false`. The cause remains unconfirmed. The unchanged case passed separately with the pinned client and `PARITY_WORKER=0` using `pnpm parity test/nested-reply.test.ts --reporter=verbose`.

The pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. Client warnings covered pnpm settings, a dependency’s Node.js range and Vite imports. Vite reported large Worker chunks. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. Unconfigured preview took 2.944 seconds in warmup and 2.408 seconds in the default run.

All 234 migration checks passed. Inventory covered 10,202 paths in 69 groups. Repeated generation preserved the manifest. Independent review removed the four operations and the issue, evidence and review entries for #148 in memory and recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 712 operations and 105 comparison files.
