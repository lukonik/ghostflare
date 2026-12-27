# Opening a reported answer’s reply thread in Admin

[Phase 8.5 · #180](https://github.com/lukonik/ghostflare/issues/180) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 21 and 23 · Requires #30, #31, #32, #36, #133, #137, #143, #176, #178 and #179.

**The owner can read the answer and its immediate response together.** The reply count opens the thread. The red flag in the main list still opens the [reader’s report](G15d-report-details.md).

## Paired results

[Batch 134](https://github.com/lukonik/ghostflare/blob/8ca7ee6ec21ea9303c1c4c8aa2a29213d8df403a/migration/sessions/phase-8.5.md#resume) assigned [opening the reply thread](G15d-report-details.md#opening-the-reply-thread). The [comparison](../../packages/parity/test/admin-thread.test.ts) ran in Chrome at 1280 × 800 and 390 × 844 on Ghost 6.85.0 with SQLite, first with the packaged Comments UI 1.6.0 and then with the client built from the pin. The Worker used local D1. Both publications captured mail locally.

With **All members** selected, two free subscribers visited a new public Source article at each width. Ferry Passenger asked “Which pier?” and Harbor Reader answered “Check the route first and the route again.” Ferry Passenger replied “Thank you.” and reported the answer once. The [fixture](../../packages/parity/discussion-fixture.ts) checked the bodyless POST and its empty 204 response. Both subscribers retained permission to comment.

| Owner action | Ghost and the corrected Worker |
| --- | --- |
| Hover over the zero beside “Thank you.” and click it | The hint read **Replies**. The zero was outside the tab order. The list URL and focus on the document body stayed unchanged. No panel opened or thread request followed. |
| Hover over the answer’s one and click it | The hint read **View replies**. The URL became `/ghost/#/comments?thread=is%3A{answer-id}`. The right panel opened with **Close** focused. |
| Read the panel | **Thread** appeared above the article title and “The morning ferry leaves at seven.” The answer showed **Replied to** with the question as a link. Both “the route” links were underlined and retained their distinct destinations, `/maps/` and `/updates/`, with `target="_blank"` and `rel="ugc noopener noreferrer nofollow"`. |
| Inspect the response | Only “Thank you.” appeared beneath the answer. It had no second context line. Both rows showed full names and **Just now**. The direct reply counts were one and zero. Neither email address appeared. |
| Choose Close, focus the red flag, press Shift+Tab and Enter | The list returned at `/ghost/#/comments`. The reply link received keyboard focus and displayed **View replies**. Enter reopened the same thread with Close focused. |
| Press Escape, reopen by pointer, click outside and press Back | Each dismissal restored the list and focus on the document body. Back left the panel closed. Three openings used two Comments GETs in total. Admin made no comment or member writes. |

The right panel filled the height and measured 420 pixels wide at x = 860 on desktop and 292.5 pixels wide at x = 97.5 on the phone. The underlying list still has separate design differences.

## Staff reads and retained state

The [Admin client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/comments.ts#L296-L310) requests the selected message and a flat page independently. The browser comparison checks the exact encoded URLs and full JSON against direct staff reads, using each publication’s own IDs, timestamps and origin.

| GET under `/ghost/api/admin/comments/` | Observed result |
| --- | --- |
| `{answer-id}/` with the explicit Admin includes | 200 with the answer, the question as parent and snippet, author and post, zero total replies and one direct reply. No report total. |
| Collection with the direct reply filter | 200 with the single response, the original question as parent, the answer as the reply target and its text as the snippet. All counts were zero. Page 1 of 1, limit 100, total 1, null next and previous links. |
| `{answer-id}/` with only `count.reports` or only `replies.count.reports` | Each matched the default read, including one report. |
| Both panel URLs as guest, questioner or answer author | 403 with `NoPermissionError` and “Authorization failed” for each request. |

The [single-read allowlist](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/comment-replies.js) excludes report counts. Ghost [filters unsupported includes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/validators/input/all.ts#L85-L97) and [restores defaults](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/comment.js#L260-L318) when no includes remain. In the mixed sidebar request the other includes survive. The selected answer therefore **shows zero reports inside the panel while its list flag still shows one**. The report ID, reporter, details and filtered queue stayed unchanged. The guest’s complete discussion matched the original read. Neither public nor subscriber responses contained the report ID, email addresses or report counts. Reopening the plain article gave both subscribers the composer, menus, reply controls and votes.

## Changes and review

- The [previous list](https://github.com/lukonik/ghostflare/blob/8ca7ee6ec21ea9303c1c4c8aa2a29213d8df403a/apps/worker/src/admin/comments.tsx#L83-L108) had a static count. The [new control](../../apps/worker/src/admin/comments.tsx) follows [Ghost’s metrics](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comment-metrics.tsx) and the [Admin acceptance test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L80-L135). The [panel](../../apps/worker/src/admin/comment-thread.tsx) shares [link rendering, portraits and times](../../apps/worker/src/admin/comment-display.tsx) with the report dialog. The two queries use separate keys scoped to the staff identity and request path. The Worker also rechecks the Admin session on hash changes.
- The previous single read returned one report and a null snippet. The [mapper](../../apps/worker/src/comments/output.ts) now uses the single-read allowlist and the [loaded parent for a first-level staff snippet](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js#L56-L72). Independent code review caught the all-filtered fallback and the extra history entry on dismissal. The revised tests check both report-only requests and Back after dismissal.
- [Ghost’s flat browse](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js#L592-L617) accepts `(parent_id:ID+in_reply_to_id:null),in_reply_to_id:ID` in ascending creation order. The [Worker](../../apps/worker/src/comments/index.ts) previously rejected that filter. It accepts this expression only on the flat Admin route with matching 24-character lowercase hexadecimal IDs. The [D1 repository](../../packages/database/src/comments.ts) applies both branches before counting and paging. [Local tests](../../packages/database/test/comments.test.ts) check siblings, deeper replies, unrelated questions, hidden and deleted replies, permission and pagination. A disposable local check returned 257 replies in pages of 100, 100, 57 and zero twice. General filter expressions and hosted operation remain unverified.

## Reproduce

Use the [reference check](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [thread commands](../../packages/parity/README.md#open-a-reply-thread-in-admin-comments). To observe the original result, bring only the new comparison into a disposable export of [8ca7ee6](https://github.com/lukonik/ghostflare/commit/8ca7ee6ec21ea9303c1c4c8aa2a29213d8df403a). The final test reaches the report-only fallback check first. In the disposable copy, move the loop over the two report-only includes after the selected answer comparison to reproduce the initial failure on the report count and question snippet.

Run the [33 adjacent files](G15d-report-details.md#reproduce) plus `report-details.test.ts` with the pinned client on Ghost and on the built Worker. Keep the comments API and browser tests in one serial group. Run the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and the [offline Worker preview and serial suite](G05f-read-more.md#worker-preview-startup) with `CI=true` and `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.

## Verification and limits

The packaged client, pinned client and Worker passed the focused comparison. Substituting the question ID for the observed direct reply target in a copy of the result produced **Direct reply target** failures at both widths on the pinned client and Worker. The restored runs passed.

Independent visual review compared 36 captures. The first Worker version clipped the phone responder’s name, lacked a visible keyboard outline on the reply link and added an outline to Close on keyboard entry. Review confirmed all three corrections at both widths. The comparison now checks the name’s visible width and keyboard outline. Inspect `{packaged,ghost,worker}-{zero,hover,open,keyboard,reopen,closed}-{1280,390}.png` in the ignored `packages/parity/test-results/admin-thread/` directory.

Across 35 comparison files, 85 shared cases passed on each publication. The Worker passed eight additional cases skipped on Ghost. On Ghost, the saved comment test timed out waiting for Copy link after Back, and local sign-in failed before the linked answer edit. Both passed unchanged on isolated retries. The site-specific checks still record unresolved differences on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision) and [#169](G15d-reply-draft.md#draft-loss-decision).

The adjacent suspension test twice caught the phone menu’s right edge at 397.16 pixels. A temporary browser check traced the shift to the first load of Koenig Inter after the menu had been positioned. Loading the same face on the visible metrics moved that first measurement to 390.16 pixels. The unchanged menu bounds check passed alone and in the three-file run. Independent visual review confirmed the menu position against Ghost. Unusually slow font loading remains untested.

The pin, reference startup, smoke and shutdown, both frozen installs, builds, typecheck, lint and formatting passed. All 25 content observations agreed. The serial runs passed 192 database and 130 Worker tests. The offline preview took 3.162 seconds with the diagnostic allowance, 2.288 seconds alone at the default timeout and 2.202 seconds in the final suite. It served the homepage with 200 and unconfigured Admin setup with 503. Warnings concerned pinned workspace settings, the dependency Node range, Vite imports and chunk sizes, and experimental SQLite.

Regeneration verified 10,202 paths in 69 groups with six pending decisions. The audit caught the temporary menu probe during diagnosis. After its removal all 272 migration tests and the historical release coverage check passed. Independent inventory review confirmed 16 operations on 15 paths in four groups. The previous manifest is recoverable by removing #180 and restoring the two #179 target paths moved to the shared display helpers. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation now adds 903 operations and 117 comparison files.

The surrounding list, navigation, timestamps, portraits, filters and reply context still differ. These checks do not establish screen reader output, forced colors, other staff roles, feature images, old comments, long threads, simultaneous moderation, missing records, initial deep links, panel actions or notification delivery. No exception was approved. [Release review](../sessions/phase-9.md) stays blocked.

## Reply context in the main list

The [Ghost list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/components/comments-list.tsx#L175-L199) shows a “Replied to” link above each answer or response. The Worker list omits it. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/comments/comments.acceptance.test.tsx#L110-L135) exercises this second entry point.

Reuse the same discussion. From the main list, compare following “Which pier?” on the answer and the linked answer’s snippet on “Thank you.” by pointer and keyboard. Compare the question’s and answer’s distinct destinations, immediate responses, focus, staff requests, dismissal and unchanged report, permissions and public discussion. Keep navigation inside the panel, panel actions, initial deep links, filtering and further moderation separate.
