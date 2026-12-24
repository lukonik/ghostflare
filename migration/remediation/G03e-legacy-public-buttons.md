# G03e and G06b · Legacy public buttons

24 December 2026 · [#92](https://github.com/lukonik/ghostflare/issues/92) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

An editor can keep a button public on the website and select its newsletter recipients separately. The Admin API preserves the older fields so that the client can reopen and edit the original document.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require editable cards, reader access and subscriber selection. [#83](G03e-button-visibility.md) used current web settings with older email fields. [#91](G03e-legacy-hidden-buttons.md) compared the newsletter-only variants. This comparison uses top-level buttons without either current audience object.

At Ghost 6.85.0, [Koenig imports the visibility settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250) for rendering. The [migration rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L206) and [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L238-L327) separate web visibility from the email segment. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L45) emits a public link without surrounding markers. The newsletter renderer [filters the links](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L617-L635) before [choosing the preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1257).

## Reproduction and fixes

Publish a post with one public button. Through the Admin API, change its label and destination and set its Lexical `visibility` to each of the following objects in separate fixtures. Save with the current revision. Reopen the saved post and repeat on a page.

| Visibility | Website | Newsletter |
| --- | --- | --- |
| `{"emailOnly":false,"segment":"status:free"}` | Everyone | Free only |
| `{"showOnWeb":true,"showOnEmail":true,"segment":"status:paid"}` | Everyone | Paid, including the complimentary subscriber |
| `{"showOnWeb":true,"showOnEmail":false,"segment":"status:paid"}` | Everyone | Nobody |

Ghost returned 200 on all six edits. The [previous Worker](https://github.com/lukonik/ghostflare/blob/1d094fd8754bcc795b3aa514f2fd6d7911e2d46f/apps/worker/src/posts/lexical.ts#L92-L123) returned 422 on each post edit. Those runs stopped before the page edits. The reader, preview and delivery fixtures also received 422 on three draft creates where Ghost returned 201. The [newsletter unit test](../../apps/worker/test/newsletter.test.ts) failed during validation.

The [button schema](../../apps/worker/src/posts/lexical.ts) now accepts both boolean values for the two legacy web controls. It builds the web audience on a rendering copy and uses the existing segment conversion for email. The two formats still have distinct required fields. No data migration is needed.

### Sharing descriptions

With the first fix, the Worker passed 39 of 40 checks in the four affected files. The public article failed for every live viewer. Ghost separated the opening paragraph, the adjacent button labels and the closing paragraph with two line breaks. The Worker replaced each break with a space in Open Graph and Article descriptions. The keyed text was already correct.

Ghost uses the article excerpt for [structured data](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/meta/excerpt.js) and [social descriptions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/meta/description.js#L50-L85). [Source](../../apps/worker/src/source/metadata.ts) now uses the Content API text conversion on the HTML authorized for that viewer. The change applies to automatic post and page descriptions, including other unmarked bodies. Listings retain their existing text conversion. The [regression test](../../apps/worker/test/source-metadata.test.ts) failed before this fix and passed afterward for both post and page descriptions.

## Paired results

| Comparison | Ghost and Worker |
| --- | --- |
| [Edits and fresh reads](../../packages/parity/test/rich-card-api.test.ts) | Three post and three page edits kept the original fields, public HTML, button text and excerpt. Repeated requests to the same permalink showed the new label and attributed destination and lost the old ones. The second local Worker reported cache hits before and after editing. |
| Content API | Keyed slug reads returned the attributed link and public text. Text projections omitted HTML. Once a custom excerpt was saved, both excerpt projections returned it. The first test expected the automatic excerpt when selecting only `excerpt`. Ghost returned the custom value on both resources. The [gated text recomputation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L81-L134) does not apply to these unmarked public links. |
| [Article and readers](../../packages/parity/test/web-button-visibility.test.ts) | A separate article placed two adjacent buttons between paragraphs. Both retained their flags through publication. The guest, free and paid draft bodies and live article contained both attributed links. A guest and two free members saw both before, during and after a complimentary grant to one member. The other member remained free. |
| Reader output | Live Open Graph, Twitter and Article descriptions preserved both labels together and the paragraph breaks. The listing, search and projected browse included both labels without their URLs. RSS and keyed slug HTML had both attributed links. Repeated public reads and keyed reads with the changing member’s cookie agreed. |
| [Newsletter previews](../../packages/parity/test/newsletter-button-visibility.test.ts) | The email fixture saved three web links. The free preview included **Reserve a berth** and the paid preview included **Visit the quay**. The unfiltered preview contained neither. **Check the tide** stayed on the website only. HTML, plaintext and preheaders reflected those choices and retained the email note. |
| [Local delivery](../../packages/parity/test/newsletter-preheader-delivery.test.ts) | The free and complimentary subscribers received one submission each with the matching button. The unsubscribed control received nothing. Each tracked link matched between HTML and text and returned 302 to the original destination with publication attribution. No real mail was sent. |

## Review and limits

The Worker refused four edits after each of the six successful edits. A missing email object on a restricted web setting, an unknown web segment, an unknown legacy segment and a malformed flag each returned 422. All 24 checks preserved the saved revision, document, status, HTML and derived text. These refusals are Worker controls. Incomplete settings, mixed formats, unknown segments, editor insertion and nested cards remain separate obligations.

Independent review identified the whitespace mismatch in live descriptions and cleared the correction after checking the restored article and the metadata assertions. The paired article checks cover a post. The Worker unit test covers posts and pages. Automatic descriptions for other card families were not exhaustively compared.

The visual reviewer inspected seven pairs of 1280 × 261 article crops under `packages/parity/test-results/web-button-legacy-public/`. **Turquoise timetable** appeared above **Coral invitation** throughout. Placement, legibility and spacing matched. The Worker lettering looked slightly heavier. G05f remains open for typography. The crops exclude mobile, the surrounding page, focus and navigation.

G06b and G12b retain the [earlier search disclosure and UUID preview difference](G03e-web-buttons.md#open-differences). Here both labels were public. Ghost supplied sharing descriptions for the simulated draft readers. The Worker omitted them. Gift access and hosted cache behavior remain unverified. No exception was approved.

## Verification

On both targets, the three edit cases detected the original label substituted into a projected page response. The article case caught a duplicate label in a browse excerpt. The preview and delivery cases caught a paid link in an unfiltered preview and a free label appended to a complimentary subscriber’s preheader. Only disposable results changed.

After restoration, both targets passed the same 58 comparisons across 20 files. The Worker also passed the [provider recovery case](../../packages/parity/test/newsletter-delivery.test.ts) skipped on Ghost. All 25 [content audit](../audit/content.mjs) observations matched, including both offers, three listing caps, two draft creates, five archive requests and the privacy update and readback.

The pin, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 107 Worker tests, 178 D1 tests, 145 migration tests, inventory, manifest regeneration and verification and release audit passed. Vite warned about chunk sizes. The original 37 scenarios cover 359 operations in 66 files. Remediation adds 326 operations and 65 files. The [assignments](../audit/remediation.mjs) for #92 add three Koenig and twelve Ghost operations using four existing comparison files. Both groups remain in progress.

## Reproduce

Use the [pinned reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [isolated mail provider](../../packages/parity/README.md#compare-newsletter-delivery). From the repository root, run Ghost first. The changed comparison should fail six tests on each target. Run the following commands without stopping on those two expected failures. Separate invocations may be used for the web and mail files.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'legacy public' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/preview-dividers.test.ts test/newsletter-cards.test.ts test/restricted.test.ts test/rich-cards.test.ts test/newsletter-preheaders.test.ts test/newsletter-delivery.test.ts test/content-search-index.test.ts test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/mobiledoc-buttons.test.ts test/page-relations.test.ts --testTimeout=420000 --reporter=verbose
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
