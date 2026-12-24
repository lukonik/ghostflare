# G03d · Nested lists in Koenig

24 December 2026 · [#69](https://github.com/lukonik/ghostflare/issues/69) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

An author could indent a bullet in Admin but could not save the resulting draft. The [original Worker](https://github.com/lukonik/ghostflare/commit/8a85f2a9ff2b1ab82498d2868e9fdb9f9b89abfa) returned 422 on the first keyboard save and on a direct draft creation. Ghost 6.85.0 returned 200 and 201 respectively. Both operations now match.

[Stories 7, 9, 10, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require editable drafts and compatible output. This extends the draft, card and integration checks in #11, #24 and #41 and the [adjacent lists](G03d-lists.md) and [paragraphs](G03d-paragraphs.md) checks in #66 and #68.

## How Ghost represents a branch

The [keyboard tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/list-behaviour.test.ts#L225) exercise Tab and Shift+Tab. [KoenigBehaviourPlugin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx#L1423) changes the selected item's indentation. The [Admin editor](../../apps/worker/src/admin/editor/body.tsx) already uses Koenig 2.5.5. It saves the branch inside a separate list item following the parent label.

The [list renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/transformers/element/list.ts#L34) places that branch inside the preceding HTML item. A branch at the beginning stays directly inside its list. Neither case creates an extra marker. The [pinned tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/test/lists.test.ts#L16) include three levels and mixed list types.

A client can also put a list after text in the same item. [Ghost's child exporter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/convert-to-html-string.ts#L68) then renders the inner labels inline. If the list comes first, only that list appears in HTML. The [Worker](../../apps/worker/src/posts/lexical.ts) keeps the entire submitted document for editing and validates links even in omitted siblings. [Unit tests](../../apps/worker/test/lists.test.ts) also cover invalid descendants, consecutive branches, breaks and empty items.

## Expected and observed

| Comparison | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| [Editor](../../packages/parity/test/nested-list-editor.test.ts) · Indent Harbor beacon under Copper buoy and add North dock | Save returns 200. After reload both children remain editable on the second level | Same stored order, item values, HTML and reopened text |
| Shift+Tab on North dock after reopening | Second save returns 200. Harbor beacon stays nested and North dock becomes the second outer item | Same revision in Admin and free web preview. Both sites return 404 without the draft text on the anonymous permalink and keyed slug read |
| [Admin API](../../packages/parity/test/nested-list-api.test.ts) · Create and reopen a post and a page with an indented first item | 201, unchanged Lexical and two different indentation levels in text. No extra parent bullet | Same on creation and readback |
| Integration edits and publishes the post. Owner edits and publishes the page | Outer numbering goes from 9 to 10. The intervening bullet retains bold Pier and a third level starting at 2. A stale edit gives 409 with UPDATE_COLLISION | Same saved Lexical, HTML, plaintext, excerpt and unmodified timestamp after rejection |
| Anonymous published reads | Keyed slug and filtered browse retain item order, starts and text. Source renders the saved HTML | Same for both resources |
| Free post email preview | HTML preserves the branch and start values. The preheader and text body preserve the marker spacing | Same for the leading branch, mixed levels and whitespace fixture |

The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823) derives output from changed Lexical. The [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L828) converts the selected audience's HTML. The [Worker text formatter](../../apps/worker/src/posts/plaintext.ts) aligns each level to its widest marker and indents continuation lines by that width.

## Independent review

A local diagnostic submitted 29 documents each for posts and pages. It included up to four levels, mixed inline children, adjacent branches, first-item indentation, empty items and flat controls. Ghost accepted all 58. The original Worker accepted the four flat controls and rejected the other 54. The final comparison matched all 58 on status, Lexical retention, HTML, plaintext and excerpt.

Code review found a lost nonbreaking space next to a break and an extra blank line after an empty leading branch. Five of 15 additional drafts differed. The expanded API test passed on Ghost and failed on the intermediate Worker for Admin text and excerpt, email text and preheader. All 15 matched after correction. The email assertions treat equivalent nonbreaking space entities alike and ignore inline styles and whitespace between tags.

The first successful browser save exposed a 0px gap above the nested list against 8px in Source 1.7.7. The [article rules](../../apps/worker/src/source/screen.css) now also use lowercase letters and Roman numerals at the second and third ordered levels. An independent visual reviewer checked six pairs. Text, indentation, markers and vertical positions matched in the reopened editor and preview at 1280 × 800 and the published post and page at 1280 × 800 and 390 × 844.

The Ghost editor showed a feature image row and the preview showed an audience selector and saved notification absent from the Worker captures. On the post, Ghost showed a subscription section where the Worker showed discussion. Keep the surrounding layout and controls under G05f and G15g. Mobile editing, focus styling, other email audiences and inbox rendering were outside this comparison. The earlier limitation on status-only writes of historical Worker HTML remains. No new exception or release decision.

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Each comparison uses a disposable publication. Both targets detected all five deliberate substitutions in changed mode. The API test changes a nested label and removes the innermost start on each resource. The browser test changes the published indented label. Restoring the original observations passed. Captures stay local under `packages/parity/test-results/nested-list-editor/`.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/nested-list-api.test.ts test/nested-list-editor.test.ts --mode changed --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/nested-list-api.test.ts test/nested-list-editor.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/heading-api.test.ts test/heading-editor.test.ts test/list-api.test.ts test/list-editor.test.ts test/alignment-api.test.ts test/alignment-editor.test.ts test/paragraph-api.test.ts test/paragraph-editor.test.ts test/draft.test.ts test/rich-card-api.test.ts test/admin-client.test.ts test/pages-api.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/restricted.test.ts test/content-client.test.ts test/listing-options.test.ts test/page-relations.test.ts test/large-draft.test.ts --testTimeout=420000
done
node migration/audit/content.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```
