# Loading a linked answer on page two

[Phase 8.5 · #167](https://github.com/lukonik/ghostflare/issues/167) · 27 December 2026 · [G15d](../gaps.md#g15) · Stories 15 and 21 · Requires #31, #32, #36, #135, #138, #145, #148, #149, #154 and #165.

**The discussion shows a spinner until the linked answer is ready.** The reader stays at the top of the article with the original address. When the second page arrives, the entire discussion appears in Best order and the answer comes into view with a temporary highlight. On an already open discussion, using **Load more** keeps the existing messages visible.

## What the reader sees

The [browser comparison](../../packages/parity/test/paged-answer.test.ts) uses two free subscribers on a tall public Source article under **All members**. The [fixture](../../packages/parity/paged-discussion.ts) dates 24 questions a second apart. The second subscriber answers question 22 and opens that answer’s address directly. Chrome holds the automatic request for page two. The packaged and pinned builds of Comments UI 1.6.0 ran locally on Ghost 6.85.0 with SQLite before the Worker on local D1.

| While waiting | Both Ghost clients and corrected Worker | [Original Worker](https://github.com/lukonik/ghostflare/blob/78d76334392f31228e0178ecf0b761809e443961/apps/worker/src/source/comments.js#L1402) |
| --- | --- | --- |
| 1280 × 800 | 720px row in a 152px high discussion | 2667px high discussion |
| 390 × 844 | 341px row in a 152px high discussion | 2591.5px high discussion |
| Messages and actions | No visible messages, heading, count, editor, sort or pagination control | 20 questions, heading, count, composer, Best and Load more |
| Indicator | 48px spinner centered horizontally and 52px below the top | Loading comments… |
| Position and address | Zero scroll, answer fragment, no mark | Same |

The direct visit made four successful discussion GETs. The count and the first page came first, in either order. The answer lookup preceded a single second page. The [request check](../../packages/parity/submit-question.ts#L80) verifies the article, target, parameters, status and order. Both pages used a limit of 20. The author of the questions reread both pages and confirmed all IDs, authors, messages and the reply’s parent.

After release the count read **25 comments**, the composer and Best control appeared and no continuation remained. Only the answer was marked. Its paragraph settled within six pixels of the viewport center before and after the mark faded. The [pending navigation checks](G15d-pending-answer.md) still cover a quick return, a return during movement and staying at the discussion address. The direct visit does not change the fragment.

## How the comparison caught the difference

The pinned [later-page test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/permalink.test.ts#L543) checks the final answer. Ghost [loads its parent’s page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/app.tsx#L317) before [showing the controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content-box.tsx#L80). The [frame](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/frame.tsx#L57) fits the [128px loading row](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/loading.tsx#L5) and 24px bottom inset. The [spinner](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/images/icons/spinner.svg#L3) has its own 24px bottom margin. [Navigation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts#L253) follows the initial target after the discussion mounts.

The diagnostic measured both widths with the second request held. The original Worker exposed 20 messages and 104 visible controls or links at each width. The shared check failed on the first width at **Hide page one while the answer loads** and then timed out waiting for the spinner.

The [Worker](../../apps/worker/src/source/comments.js) retains the rows for thread lookup. When the initial link is absent from the first page and another page remains, the [loading styles](../../apps/worker/src/source/comments.css) hide the other discussion elements from view and tab order. The composer shortcut stays inactive. The active navigation restores the layout before scrolling. Manual pagination has no initial lookup. There are no API, storage or permission changes.

Two checks changed the implementation during development.

- Revealing the rows only in the original navigation passed the direct visit. Both repeated-link checks missed the desktop center by 4528.11px. A second navigation could resume from the same pending read and try to scroll to a hidden row. Revealing the rows in the active navigation fixed both checks without changing the tolerance.
- Putting the spinner in the Liquid template broke three [installed theme upgrade tests](../../apps/worker/test/source-signup-access.test.ts) for f5581ac, 87da172 and 5e2ea80. The script now builds the spinner with the existing icon helper. The templates and [recognition rules](../../apps/worker/src/source/index.ts#L94) are unchanged. All six tests in that file passed on the corrected version.

## Reproduce

Follow the [reference checks](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [direct link commands](../../packages/parity/README.md#wait-for-a-linked-answer-on-page-two). To reproduce the original failure, build a separate export of 78d7633 with only the updated `packages/parity/test/paged-answer.test.ts`. Run the Worker with `-t 'A linked answer waits'`. To measure the original layout at both widths, log the bounding box of `.gh-comments`, the visible message count and the visible control count at the held request in a diagnostic copy. Allow that copy to proceed without requiring the spinner. The ordinary comparison clips the discussion below the fold and checks that capture did not move the page.

Remove the filter for the full restored file. Use the [same adjacent files as #165](G15d-pending-answer.md#reproduce) including the [full discussion edit](G15d-full-edit.md). Keep the two comments API and browser files together in a serial group. Run the [content, database, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and [Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification

Independent code review checked the shared read and the manual path. It recommended applying the deliberate change to the measured count. Adding 20 to the observation failed at both widths on the pinned client and Worker. The same file also detected a moved question and six offsets shifted by 12px. The restored comparisons use unmodified observations.

The restored file and 29 adjacent files passed 66 shared cases per site. The four additional Worker cases covered repeating the answer link, deletion focus, stale Portal controls and the longer newsletter directory. The [late Best page](G15d-pending-sort.md#late-page-decision) still has separate expected outcomes. After the template correction, all Worker results counted here came from the final build.

Independent visual review compared 24 captures and repeated the comparison after the spinner moved into the script. Both Ghost builds and the Worker matched on the spinner’s size, placement, arc and color. Rotation changed the angle between captures. In all eight paired views after loading, the Worker’s rows sat about two to three pixels lower than the pinned client’s. The mark, nesting, controls and readable text matched. Compare `ghost-direct-390.png` and `worker-direct-390.png` under `packages/parity/test-results/pending-answer/`. The captures do not establish timing or keyboard focus.

The Ghost pin, reference startup, smoke and shutdown, frozen installs, builds, typecheck, lint and formatting passed. All 25 content observations agreed. All 188 database tests and 130 Worker tests passed. The final unconfigured preview took 4.580 seconds during warmup, 4.302 seconds alone and 4.502 seconds in the serial suite. The latter two used the default timeout. Warnings concerned pnpm settings, the Node.js range of a client dependency, Vite imports and large Worker chunks.

All 253 migration checks passed. The inventory covered 10,202 paths in 69 groups with no omissions or duplicates. Regeneration preserved the updated manifest twice. Independent inventory review removed only the five new operations and associated #167 records in memory and recovered the previous manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 812 operations and 112 files. Six classification decisions remain open.

## Limits

This case covers a successful second page with one linked answer. Other targets, additional automatic pages, failed reads, mid-visit resizing, exact animation timing, full keyboard order and spoken feedback need separate comparisons. [Editing during a reply read](G15d-full-edit.md#overlapping-reply-read), the [whitespace refusal](G15d-first-comment.md#whitespace-refusal), the [late Best page](G15d-pending-sort.md#late-page-decision) and [release review](../sessions/phase-9.md) remain open.
