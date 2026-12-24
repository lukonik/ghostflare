# G03b · Legacy callout cards

24 December 2026 · [#75](https://github.com/lukonik/ghostflare/issues/75) · [Proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

An integration can submit a Mobiledoc callout to the Admin API of a new publication. The writer needs to edit its text and publish it without losing its formatting. [Stories 7, 9–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require compatible saves, reader output and newsletter previews. These checks extend the [earlier direct writes](G03b-mobiledoc.md) and the [Lexical card workflow](../../packages/parity/test/rich-cards.test.ts).

## Source and behavior

- [Post saves](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L775-L860) convert changed Mobiledoc, clear the old field and render the resulting Lexical. The Worker [uses the same converter](../../apps/worker/src/posts/lexical.ts). The [pinned fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/test/mobiledoc-to-lexical.test.ts#L2584-L2625) turns the legacy translucent background into white and keeps the strong text. A missing emoji stays absent in the saved node.
- The [display defaults](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/callout/CalloutNode.ts#L20-L24) supply a lightbulb for an absent or null emoji. An empty string suppresses it. The [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/callout/callout-renderer.ts#L15-L48) unwraps blocks while retaining inline formatting. The [Worker parser](../../apps/worker/src/posts/card-html.ts) validates links and attributes inside supported wrappers before removing those wrappers.
- Ghost [handles saved HTML and Lexical URLs separately](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L207-L264). A callout link beginning with a single slash becomes absolute in the web body. The nested editor retains the submitted destination. The free newsletter [preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1256) uses filtered content. The [Worker](../../apps/worker/src/posts/email.ts) expands the callout link after producing that preview text. Its [email styles](../../apps/worker/src/posts/email-cards.ts) follow the [default newsletter palette](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/email-rendering/partials/card-styles.hbs#L272-L324).
- [Koenig](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/CalloutNode.tsx#L34-L56) imports the nested content and serializes the edited HTML. Both sites materialize the lightbulb on the first text edit.

## Paired results

The [API comparison](../../packages/parity/test/mobiledoc-callouts.test.ts) passed on Ghost 6.85.0. The [original Worker](https://github.com/lukonik/ghostflare/tree/f03d02307090c668c0786798a531db1365d6a3c1) failed 12 assertions before reaching page creation. It left a web link relative, used the same gray newsletter styling for both colors, inserted a blank line after the emoji, expanded a preheader link too early and returned 422 on the null payload. The [editor workflow](../../packages/parity/test/mobiledoc-callouts-editor.test.ts) already passed on both sites after calibrating the layout expectations against Source.

| Operation | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Staff create a post and a page with a 0.3.1 formatted callout between paragraphs, rename and reread | 201 then 200. Null Mobiledoc, white background, bold text, no explicit emoji in Lexical. The rename preserves the document. HTML and plaintext contain the lightbulb | Same on both resources |
| Preview the original post for a free subscriber | Flex layout, white background, 1px border, 24px padding and 8px radius. The lightbulb immediately precedes the text in the preheader and plain body | Same computed properties, bold text and text placement |
| Replace through the unchanged Admin client with a 0.3.2 green callout, empty emoji, emphasis, break and link | Edit succeeds. The stored callout keeps the relative link, paragraph and span. Web HTML omits the wrappers and emoji and uses the absolute link | Same on edit and fresh read for both |
| Submit an earlier body with a stale timestamp and then a missing card reference | 409 with Lexical and the current revision, then 422 for invalid Mobiledoc. The winning body, title, status and timestamp survive | Same after each refusal |
| Check the second free preview | Pale green card without the emoji. The preheader shows the relative link. The HTML opens the absolute URL in a new tab and plaintext includes the destination | Same color, formatting, text and link |
| Check draft UUID previews, then anonymous Source and keyed Content slugs before and after publication | Both previews return 200. Draft slugs return 404. Publication retains Lexical. Both reader routes return 200 with the revised callout and the API omits editable formats | Same on the post and page |
| Create additional drafts with null fields and a nested heading | 201 on each. Null fields render a blue card with a lightbulb and no text. The heading and container unwrap to their text | Same saved fields, HTML, plaintext and excerpt |
| Edit a converted post in Koenig, save, reopen and publish | The writer adds a sentence after the bold word. Both surrounding paragraphs survive. The published white card has a transparent background with an inset border | Same nested HTML, emoji, bold word and published card |
| Preview callouts adjacent to a button and an image | The button starts its own block with an absolute URL. The inline caption joins the adjacent text without a separator | Same free preheader and plain body |

## Independent review

The first 24 exploratory drafts included four Worker refusals. Extending the same set to 57 drafts gave 49 differences, including seven refusals. Ghost accepted all 57. The final run agreed on status, saved callout fields, web HTML, plaintext, excerpt, free email card content, preheader and article text. Inputs varied missing and null fields, emoji containing special characters, colors, wrappers, spacing, adjacent callouts, line breaks and relative, fragment, mail and external links. The comparison normalized origins and generated UUIDs, decoded email entities and treated empty attribute syntax as equivalent. It ignored inline styling. The shared test separately checks computed white and green styles with network requests blocked.

Independent code review reproduced the initial comparison counts. A separate check found a spacing regression beside a button and a change to button links in the preheader. It also exposed differences in inline image captions beside callouts, empty link labels and repeated slashes. Two new [unit tests](../../apps/worker/test/newsletter.test.ts) failed before correction. The [text conversion](../../apps/worker/src/posts/plaintext.ts) now distinguishes buttons, inline captions, paragraph captions and adjacent callouts. The updated shared test exercises all three cards together. The reviewer repeated 65 trials including controls and repeats. Creation status, Admin plaintext and excerpts, free preheaders and email body text agreed throughout.

The visual reviewer compared the reopened editor at 1280 × 720 and published article at 1280 × 800. Both preserve the white card, bold word, lightbulb, added sentence and adjacent paragraphs. The Worker editor has a small toolbar difference and the card sits about one pixel higher. The article matches through the closing paragraph. A discussion section below the Worker article shifts the subscription area and footer. The captures do not establish equivalent discussion settings.

### Button links

Five of the 65 independent trials differed in Admin web HTML. A button with the destination `/times/` gets the publication origin on Ghost. The Worker leaves the URL relative. This happens with one button, two buttons, a button before or after a callout and buttons on both sides. A standalone control isolates this earlier [button rendering](../../apps/worker/src/posts/lexical.ts) difference from the callout. Compare the [pinned button behavior](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/button-renderer.test.ts#L26-L117) separately under G03b. The corrected free newsletter text uses the absolute button destination in all five trials.

## Reproduce

Use the [pinned reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Both tests create disposable publications. Changed mode alters copies of the two stored colors, the newsletter lightbulb and the published sentence. Expect four assertion failures on each site. Normal mode restores the observations. Desktop pairs stay local in `packages/parity/test-results/mobiledoc-callouts-editor/`.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-callouts.test.ts test/mobiledoc-callouts-editor.test.ts --testTimeout=240000 --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-callouts.test.ts test/mobiledoc-callouts-editor.test.ts --testTimeout=240000
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-cards.test.ts test/mobiledoc-cards-editor.test.ts test/mobiledoc-images.test.ts test/mobiledoc-images-editor.test.ts test/unchanged-draft.test.ts test/stored-rendering.test.ts test/admin-client-input.test.ts test/rich-cards.test.ts test/rich-card-api.test.ts test/pages.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-delivery.test.ts test/restricted.test.ts test/large-draft.test.ts test/nested-list-api.test.ts test/paragraph-api.test.ts test/tier-access.test.ts test/tier-admin.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Verification and limits

Both targets detected the four deliberate differences and passed the restored comparisons. Each passed 22 earlier shared cases. Ghost skipped two Worker-only checks for newsletter retries and tier grants. Both passed on the Worker. All 25 content audit observations matched. The frozen offline install, build, typecheck, lint, formatting, 172 D1 tests and 75 Worker tests passed. The build retains its existing Vite size warning.

The inventory and manifest checks, 94 migration tests and release index passed. The [remediation tests](../audit/remediation.test.mjs) validate eight operations in five groups and two new comparison files separately from the original 37 scenarios, 359 operations and 66 files.

Other legacy families and existing legacy rows remain open. These comparisons do not establish general nested markup support, mobile or focused editor layout, custom newsletter designs, other audiences, inbox rendering or hosted behavior. No exception, module completion or release approval follows from this batch.
