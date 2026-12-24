# G03b · Email-only cards on direct Admin writes

24 December 2026 · [#80](https://github.com/lukonik/ghostflare/issues/80) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

Staff and integrations can submit an email-only card between public paragraphs. The author needs to edit it again. A newsletter subscriber should see the personalized message while a visitor to the website should see only the public paragraphs. [Stories 7, 9–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require these outcomes for new writes.

## Source and callers

- The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L774-L853) converts a changed Mobiledoc. The [converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L435) copies the card payload. Ghost [transforms the URLs](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/lexical.js#L147-L168) in the [email HTML field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/email/EmailNode.ts#L4-L14) and in the [adjacent linked paragraph](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L261-L308). The Worker [checks the revision](../../apps/worker/src/posts/admin.ts) and [expands site links in the saved document](../../apps/worker/src/posts/card-html.ts).
- Ghost’s [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/email/email-renderer.ts#L12-L30), [helper cleanup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/replacement-strings.ts#L1-L55) and [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/email-renderer.test.ts#L20-L153) cover the two targets, whitespace, code and personalization. The [Worker](../../apps/worker/src/posts/email-cards.ts) validates the original anchors and their substituted destinations. The [newsletter](../../apps/worker/src/posts/email.ts) uses the [filtered article before link resolution](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L593-L646) and checks [web text before the preheader cutoff](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259).
- The [Koenig node](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/EmailNode.tsx#L34-L75) loads the saved HTML in a nested editor and exports cleaned markup. The [upstream editor test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/email-card.test.ts#L41-L76) checks the imported card and its visibility label. The [browser comparison](../../packages/parity/test/mobiledoc-email-editor.test.ts) edits the converted card, saves, reloads and publishes.

## Paired results

The [original Worker](https://github.com/lukonik/ghostflare/tree/28d780a844b2c09ba17d7244a76244074b5d8210) kept the local link relative in the initial save, in Koenig and in the saved edit. The [HTTP comparison](../../packages/parity/test/mobiledoc-email.test.ts) also found differences in newsletter destinations, title attributes, text and preheaders. The Worker refused a null HTML field with 422. Three [focused tests](../../apps/worker/test/newsletter.test.ts) failed before correction.

| Operation | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Owner creates a 0.3.1 post and page and renames each | 201 then 200. The saved Lexical contains the email HTML. Mobiledoc is null. Web HTML, text and excerpt contain only the two public paragraphs | Same fields on create, rename and fresh read |
| Integration replaces each draft with 0.3.2 sections | Missing, empty and whitespace-only values survive in the editable document and add no paragraphs to the message. The local anchor becomes absolute with repeated slashes folded. Its query, fragment and the original formatting survive | Same on the unchanged Admin client and a staff read |
| Owner retries an old revision and then references a missing card | 409 with changed Lexical and current revision, then 422 with invalid Mobiledoc context | Same errors. Each read retains the winning revision, document, title, status, web body and text |
| Read UUID previews, anonymous Source and keyed Content | The UUID resolves before and after publication. Both slugs return 404 as drafts and 200 once published. The email text, helper and destination stay out of every raw response | Same on posts and pages. Published Content omits editable fields |
| Preview the default free post newsletter | The greeting uses Jamie. Consecutive spaces collapse. The helper loses its code wrapper and ordinary code retains it. The bold link has a personalized title. A document-relative link stays relative in the preheader and resolves against the draft UUID or published slug in the message | Same paragraph sequence, formatting, HTML links, decoded preheader and article text |
| Save a public paragraph link beside two personalized email links | The public link becomes absolute. The first name in the email hostname and the full name in the local query remain literal after substitution | Same saved public link and newsletter links. The test inspects markup without opening the links |
| Write Lexical with null HTML and a populated email-only card | 201 with null web HTML and excerpt and no plaintext property. The preheader uses the title and dash. The email body retains an unknown helper with its percent delimiters | Same saved nodes, preheader and message |
| Owner edits the card in Koenig and publishes to the web | Bold greeting, local link and added sentence survive reopening. The free preview includes the edit. Source has just the public paragraphs. No delivery | Same editor fields, reader result and unchanged local mailbox count |

## Independent review

The first 40 exploratory draft pairs exercised absent and nullable fields, helper forms, code, nested formatting, whitespace, entities and link destinations. The original Worker differed on 19, including two refusals. Another 24 pairs checked adjacent links, fragments, unquoted hrefs, repeated slashes, ordinary linked paragraphs and the 500-character cutoff. The original Worker differed on 21. After correction all 64 pairs agreed on the compared fields. The checks normalized origins and UUIDs, decoded HTML entities and removed the newsletter layout wrapper and inline styles. They compared write and preview status, saved email nodes, web HTML, plaintext and excerpt, preheader, article markup and the message text between the public paragraphs when present.

The reviewer found two additional problems. HTML recovery can rebuild an anchor more than once from one source tag. The Worker now edits each source range once. Temporary helper delimiters can make a valid templated hostname fail URL parsing. The Worker now validates the authored and personalized URLs separately. Both new regression tests failed before the corrections. The tracking checks assert the recorded URLs after the callback returns so a failed assertion cannot be swallowed by delivery fallback. No personalized link entered the shared registration list in the tested case.

Independent desktop review compared the reopened editor at 1280 × 800 and full-page Source captures. The card label, envelope, bold greeting, pink underlined link and saved sentence aligned closely. Header text and control spacing differ slightly. Both articles omitted the private note. The Worker capture included a discussion section that shifted the subscription area and footer down by about 394 pixels. The captures do not establish whether settings or load state caused that difference.

### G08b · Malformed personalized hostnames

The reviewer confirmed 14 matches in 15 additional link cases. One malformed destination remains open under [G08b](../gaps.md#g08). Submit an email card containing `<a href="https://{name}.example.test/times">Desk</a>` between public paragraphs and request the default free preview. Both sites save the draft with 201. Ghost returns 200 with a space in the hostname after substituting the example full name. The Worker returns 422 at preview time. The [existing CTA control](../../packages/parity/test/newsletter-cards.test.ts) also checks refusal of invalid personalized URLs. No link was followed. This result grants no exception. Compare malformed substitutions separately from the valid first-name hostname and full-name query.

Other card families, existing legacy rows, repeated dividers, restricted cards, full-access paid preheaders, focused toolbar appearance, mobile editing, custom designs, provider delivery and inbox rendering remain unverified here. No whole group is complete.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) instructions. Changed mode inserts an email-only label in the observed post and page Content responses, replaces the resolved newsletter destination and appends a private sentence to the observed Source page. Both sites caught all four changes. The restored comparisons passed. The desktop captures stay in `packages/parity/test-results/mobiledoc-email-editor/`.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-email.test.ts test/mobiledoc-email-editor.test.ts --testTimeout=420000 --reporter=verbose --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-email.test.ts test/mobiledoc-email-editor.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-cards.test.ts test/mobiledoc-cards-editor.test.ts test/mobiledoc-images.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-buttons.test.ts test/mobiledoc-files.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-video.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/stored-rendering.test.ts test/unchanged-draft.test.ts test/paragraph-api.test.ts test/alignment-api.test.ts test/list-api.test.ts test/nested-list-api.test.ts test/rich-card-api.test.ts test/pages.test.ts test/admin-client-input.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Verification

Both targets passed the two new comparisons and 22 earlier shared cases. All 25 content observations agreed, including both draft types, protocol headers, listing caps, uploaded theme pagination and the privacy readback. The reference pin, smoke and shutdown checks, frozen install, build, typecheck, lint and formatting passed. Vite retained the large chunk warning. All 91 Worker and 172 D1 tests passed. Inventory, manifest regeneration and verification, 119 migration tests and the release index passed. The 37 original scenarios cover 359 operations in 66 files. Remediation adds 205 operations and 56 files.
