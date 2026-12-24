# G03d · Alignment in Koenig

24 December 2026 · [#67](https://github.com/lukonik/ghostflare/issues/67) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

**Required for writers, integrations and readers.** [Stories 7, 9, 10, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) cover both editable documents and their rendered output. This extends #11, #24 and #41 and retains the [heading](G03d.md) and [list](G03d-lists.md) checks.

## Why the input path matters

- On paste, Ghost's [style tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/paste-behaviour.test.ts#L526) expect a paragraph, heading, quote and list to lose alignment. The [Koenig plugin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/plugins/KoenigBehaviourPlugin.tsx#L1650) registers the [default transforms](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-transforms/src/default-transforms.ts#L23). The [alignment transform](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-transforms/src/transforms/remove-alignment.ts) clears element format. Pasted quotes use the [extended quote importer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/ExtendedQuoteNode.ts#L61). Lists have their own import path. [Worker Admin](../../apps/worker/src/admin/editor/body.tsx) reuses Koenig 2.5.5.
- On direct writes the [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823) derives HTML and plaintext from the supplied Lexical. Both sites keep the serialized element formats. The [quote tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/test/quotes.test.ts) and [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-lexical-html-renderer/src/transformers/element/blockquote.ts) give web quotes inline children and email quotes an inner paragraph. The [Worker renderer](../../apps/worker/src/posts/lexical.ts) accepts flat quote and extended-quote nodes with the same inline rules as list items.
- The [free email preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236) uses the audience's HTML when there is article text. The [Worker](../../apps/worker/src/posts/email.ts) builds it after selecting the visible content. [API text](../../apps/worker/src/posts/plaintext.ts) retains the breaks in a quote. Email prefixes each quoted line with a greater-than sign and a space.

## Expected and observed

At [e1fe63b](https://github.com/lukonik/ghostflare/commit/e1fe63b569b6524cfe23fcd1f6ac26a2f2785d7e) the Worker removed pasted alignment in the editor, then returned 422 on the first save. The Owner saved the aligned heading, paragraph and list. The unchanged integration client received a validation error when it tried to add quotes. In a separate set of twelve direct writes Ghost accepted every document. The Worker accepted the paragraph control and returned 422 for the eleven documents containing quotes.

| Operation | Ghost 6.85.0 | Corrected local Worker |
| --- | --- | --- |
| Owner pastes aligned HTML, saves and reloads | 200. Bold paragraph, H2, italic extended quote and bullet retain text and order. Block formats are empty | Same result in the editable DOM and on an independent Admin read |
| Owner extends the heading, saves and previews | 200. New heading text and ID in free preview. Anonymous slug and keyed lookup both return 404 | Same revision, anchor and draft denials |
| Owner creates an aligned draft and the integration revises it | 201 then 200. Original Lexical strings persist. HTML has no explicit alignment. A non-leading H2 has three preceding newlines in plaintext | Matches after fixing the two-newline boundary. The integration adds both quote types |
| Owner submits an old revision | 409 with UPDATE_COLLISION. No change to document, title or timestamp | Same rejection and unchanged readback |
| Integration publishes the post. Owner creates and publishes a page, then edits the live page to contain only two quotes | Content and Source serve the saved HTML. The new page text and excerpt preserve a line break and the boundary between quotes | Same output after a previous read of the published page |
| Free email preview | Both quotes contain a paragraph. No alignment style on either element. Both quote markers appear in plaintext and the hidden preheader | Matches, including inline bold and italic text |
| Publish a whitespace-only quote | Both APIs omit plaintext, Content excerpt is null, HTML preserves the spaces. The preheader uses the title and a dash | Matches after correcting empty strings and an isolated quotation marker. The test decodes equivalent dash entities |

Both sites detected all four altered observations in the [API](../../packages/parity/test/alignment-api.test.ts) and [editor](../../packages/parity/test/alignment-editor.test.ts) comparisons. These removed the saved extended quote format and added alignment to email, direct publication and editor publication. Restored comparisons passed. [Worker tests](../../apps/worker/test/quotes.test.ts) cover formatting, escaping, explicit breaks, heading levels and rejected children.

## Independent review and limits

The code reviewer identified two cases the original comparison could miss. Removing inline styles before checking newsletter HTML concealed alignment. A list on the page could also select the right plaintext path even if quotes alone failed. The revised checks inspect the raw styles first and update the same published page to remove the list. Review also distinguished the extended quote importer and flagged the mobile email inset. An isolated rendering of the default free preview with external requests blocked showed a 2px accent border, 17px type and 25px side margins at 1280px. At 390px the Worker initially kept the wide margins. Both sites now use 16px type and 15px side margins as in the [email template](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-templates/partials/styles.hbs#L1145).

The visual reviewer noticed an offset after the first paragraph. The computed gap was 25.5px on the Worker and 28px on bundled Source 1.7.7. The extended test failed on that difference. With [corrected spacing](../../apps/worker/src/source/screen.css), both sites use 28px, a 4px quote border, 20px of inset and 48px above and below the quote. The reviewer confirmed the refreshed pairs for the reopened editor, free preview and public article at 1280 × 800 and the public article at 390 × 844. The visible audience selector, surrounding toolbar and discussion section still differ. Mobile editing, other audiences, inbox rendering and distributed caching are unverified.

A separate diagnostic compared 31 documents, including repeated breaks, adjacent quotes, links, whitespace and headings at six levels. A paragraph containing a single empty text leaf returned null HTML on Ghost and an empty paragraph element on the Worker. Retain this as a G03d paragraph cleanup case. Nested paragraphs and lists remain open. Rich paste beyond this fixture, complex link behavior and broader newsletter presentation remain under G03a, G03h and G08b. No exception was approved.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [pinned reference](../../docs/reference.md) from the repository root. Each test creates a disposable publication. Expect the altered runs to fail only on the named observations. The browser fixture captures local screenshots on restored runs.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/alignment-api.test.ts test/alignment-editor.test.ts --mode changed --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/alignment-api.test.ts test/alignment-editor.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/heading-api.test.ts test/heading-editor.test.ts test/list-api.test.ts test/list-editor.test.ts test/draft.test.ts test/rich-card-api.test.ts test/admin-client.test.ts test/pages-api.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/restricted.test.ts test/content-client.test.ts test/listing-options.test.ts --testTimeout=420000
done
node migration/audit/content.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```
