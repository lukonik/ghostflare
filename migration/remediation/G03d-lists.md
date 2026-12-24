# G03d · Adjacent lists in Koenig

24 December 2026 · [#66](https://github.com/lukonik/ghostflare/issues/66) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

**Required for writers, API clients and readers.** [Stories 7, 9, 10, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require editable saved lists and compatible output. This extends the draft, rich card and integration checks in #11, #24 and #41 and the [heading checks in #51](G03d.md).

## Source and scope

- The [keyboard tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/list-behaviour.test.ts) remove a paragraph between lists. [KoenigBehaviourPlugin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx#L1654) registers the [merge transform](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-transforms/src/transforms/merge-list-nodes.ts). It appends the next list's items in order when the list types agree. [Admin](../../apps/worker/src/admin/editor/body.tsx) already runs Koenig 2.5.5.
- A direct Admin write skips the keyboard transform. The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823) stores the document and derives HTML and plaintext. The [list transformer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/transformers/element/list.ts) and its [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/test/lists.test.ts) define inline formatting and start values. The [Worker renderer](../../apps/worker/src/posts/lexical.ts) derives the tag from the list type, writes only non-default integer starts and keeps the original JSON for editing.
- The [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L828) converts the audience's HTML to text. The [Worker email preview](../../apps/worker/src/posts/email.ts) and [API plaintext](../../apps/worker/src/posts/plaintext.ts) share marker spacing and numbering. The [Source styles](../../apps/worker/src/source/screen.css) follow the bundled Source 1.7.7 article rules.

## Expected and observed

The [original Worker](https://github.com/lukonik/ghostflare/commit/7f5bb42d9bf58b7102c4c569e05a6c9bf52cc670) returned 422 at the first API creation and on the editor save. Its schema omitted list nodes. A separate diagnostic submitted 17 list documents, including non-default starts, empty items and breaks. Ghost accepted every document with 201. The original Worker rejected every one with 422. The rebuilt Worker returned 201 for all 17. HTML, Admin and Content plaintext and Content excerpts agreed for each document.

| Operation | Ghost 6.85.0 | Local Worker after correction |
| --- | --- | --- |
| Owner submits a draft and reads it in Admin | 201, original Lexical, bullets and numbering from three | 201 and an exact match on creation and readback |
| Integration revises a post. Owner writes a standalone page | Two adjacent bullet lists stay separate. Numbered items run from 4 through 19. Shared bold and italic spans stay together | Both documents match. The first renderer split spans at text boundaries |
| Owner submits an older revision | 409 with `UPDATE_COLLISION`. The winning title, timestamp, document and HTML survive | Same code and unchanged revision |
| Owner removes separators, saves, reopens and edits | Two bullet lists merge. The numbered list stays separate. Both saves return 200 | Both saves return 200. Same item order, labels, values, HTML and editable blocks |
| Free web preview and anonymous draft reads | Preview shows the revision. Permalink and keyed Content lookup both give 404 | Revision visible in preview and absent from both 404 responses |
| Published post and page | Detail and Source retain the exact HTML. Content browse and detail preserve aligned plaintext and a 500-character excerpt | Matches on both resources. Initially page detail stopped during item 7 because it counted spaces instead of characters |
| Free email preview | HTML keeps the ordered start. Text and hidden preheader keep the markers and a blank line between lists | Matches. The first version lost the initial space and inserted two extra newlines in the preheader |

## Review and limits

The independent reviewer pointed to the [double formatting case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/test/lists.test.ts#L54), the [excerpt serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/extra-attrs.js#L59) and the [audience-specific preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236). The expanded [API comparison](../../packages/parity/test/list-api.test.ts) passed on Ghost and failed on the intermediate Worker for each of these reasons. The [formatting algorithm](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/utils/TextContent.ts#L81) keeps shared tags open and starts a fresh run at links. [Worker tests](../../apps/worker/test/lists.test.ts) cover breaks, link boundaries, values crossing zero, non-integer starts and unsupported node shapes.

## Editor and visual review

The [browser comparison](../../packages/parity/test/list-editor.test.ts) starts with a saved paragraph. The Owner creates a two-item bullet list, splits it at the first item with two Enters and removes the new paragraph with Backspace. The two bullet lists merge. Repeating the deletion between bullet and numbered lists keeps two blocks. Check both node types, the one-based item values, saved HTML and all four labels before and after a reload. Append “ at sunrise” to the second bullet, save again, inspect the free-member web preview and check both anonymous draft addresses before publication.

Early attempts timed out on Admin navigation, first Owner session setup or container initialization under load. One altered run on Ghost stopped during onboarding, before the editor assertion. The final fixture sets up the Owner, session and opening paragraph through Admin. Staff navigation allows 30 seconds. Editor actions retain the ten-second timeout. A click on the bullet text could put the separating paragraph below the numbered list on Ghost. Specialist review traced the cursor movement to the pinned keyboard workflow. The comparison uses arrow keys between list items and checks the caret, the separating paragraph and the surrounding lists before continuing. Moving down twice from the opening paragraph also missed the second item on one Ghost reload. The test now focuses the editor, verifies the caret at the last numbered item and moves up twice before checking the insertion point.

After keyboard editing, a single pointer jump sometimes left Preview hidden behind the editor. Ghost's [writing focus](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/writing-focus.ts#L45) reveals the toolbar when the pointer travels more than ten pixels. The test follows the shared publish workflow, moving the pointer in several steps before clicking Preview.

The first working renderer used 40px of indentation and no gap between items. Source uses 28px and 8px respectively. Independent review found that resetting list margins also removed the gap between blocks. The intermediate screenshots then showed a smaller offset with 25.5px between blocks. Both lists now use outside markers, 28px indentation, 28px above the block and 8px between items in preview and on the published page.

An independent reviewer compared the four corrected pairs. List text, markers, indentation, typography and vertical spacing agree in the reopened editor, preview and published Source. The first three views use 1280 × 800. The fourth shows Source at 390 × 844. The Ghost editor showed a feature-image row and its preview showed a Free member selector and a transient saved message. The Worker lacks those controls. The published Ghost captures continued to the subscription section where the Worker displayed Discussion. Keep the surrounding layout and controls under G05f and G15g.

The screenshots do not establish mobile editing, focus behavior or other viewer identities. Alignment, nested lists and nested blocks remain open in G03d. G03h retains complex styles, whitespace and link attributes, including empty targets and supplied rel values. The email check covers a free preview. Text around the browser link and blank lines outside the list still differ under G08b. Live delivery and inbox rendering were outside the comparison. No new exception or release decision.

## Detection and restoration

On both sites, changing the saved first item from “Pack” to “Drop” failed the Admin document comparison. Removing `start="4"` failed the Content HTML comparison. Swapping the published bullets failed the browser comparison after the revision and publication checks. An independent reviewer confirmed all three failures on each site and the passing results with the observations restored. The final browser runs were repeated separately after the navigation changes.

Seven existing comparisons passed on each site, covering heading API and editor behavior, drafts, cards, integration edits, pages and newsletter output. All 25 [audit observations](../audit/content.mjs) agreed. The 13 Content routes matched for GET, HEAD, OPTIONS and origin headers. All three listing requests at 101 returned 200. Both drafts returned 201, all five uploaded archive reads agreed on status and order, and privacy returned 200 and remained enabled.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [pinned local reference](../../docs/reference.md). From the repository root, run each pair first with the altered observations and then with the originals. Each comparison creates its own disposable publication. The longer Ghost timeout includes local container startup and cleanup.

```sh
pnpm build
pnpm parity test/list-editor.test.ts test/list-api.test.ts --mode changed --testTimeout=420000
pnpm parity test/list-editor.test.ts test/list-api.test.ts --testTimeout=420000
PARITY_WORKER=1 pnpm parity test/list-editor.test.ts test/list-api.test.ts --mode changed
PARITY_WORKER=1 pnpm parity test/list-editor.test.ts test/list-api.test.ts
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/heading-api.test.ts test/heading-editor.test.ts test/draft.test.ts test/rich-card-api.test.ts test/admin-client.test.ts test/pages-api.test.ts test/newsletter-cards.test.ts --testTimeout=240000
done
node migration/audit/content.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```
