# G03e and G06b · Legacy buttons without a web flag

24 December 2026 · [#94](https://github.com/lukonik/ghostflare/issues/94) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**On a public article, a legacy button with only an email setting is public on the website.** A paid newsletter segment leaves the link visible to guests. Turning email off also leaves the link visible. To keep the button off the site, set [`showOnWeb` to `false`](G03e-legacy-hidden-buttons.md) explicitly.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the same editable document, reader visibility and newsletter behavior. This resolves the [missing web flag question from #93](G03e-omitted-email.md#review-and-limits) for top-level buttons with a boolean `showOnEmail` and a recognized or absent segment.

In Ghost 6.85.0, [Koenig imports the saved settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250). Its [visibility conversion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L206) defaults the web audience to everyone when both `showOnWeb` and `emailOnly` are absent. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L234-L323) cover that default and the separate email switch. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L45) selects the web or email template. The [newsletter preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1257) can use saved web text or text derived from the filtered email.

## Reproduction

Edit a published post and a page through the Admin API. Replace the original button label and destination and save each of these complete `visibility` values on a single button. Reopen with `formats=lexical,html,plaintext`. Compare the article and the keyed responses again without clearing caches.

| Saved visibility | Public website | Newsletter |
| --- | --- | --- |
| `{"showOnEmail":true,"segment":"status:paid"}` | Visible | Paid audience, including complimentary subscribers |
| `{"showOnEmail":false,"segment":"status:paid"}` | Visible | Hidden |
| `{"showOnEmail":true}` | Visible | All newsletter recipients |
| `{"showOnEmail":false}` | Visible | Hidden |

Ghost returned 200 on all eight edits. The [previous Worker](https://github.com/lukonik/ghostflare/blob/fe9d4b028101559f400f1a757bc567f232633d28/apps/worker/src/posts/lexical.ts#L96-L120) returned 422 on all four post edits before reaching pages. The four other comparisons stopped at draft creation with 422 instead of 201. The new [unit test](../../apps/worker/test/newsletter.test.ts) failed at validation.

The [Worker validator](../../apps/worker/src/posts/lexical.ts) now requires at least one boolean in the legacy `showOnWeb` and `showOnEmail` format. It defaults only an absent web flag to true on the rendering copy. The separate `emailOnly` format, link checks and original Lexical storage remain unchanged.

## Web checks

- **[Posts and pages](../../packages/parity/test/rich-card-api.test.ts).** Both publications retained the submitted fields on all eight edits. HTML, plaintext and excerpts showed the replacement. The Content API added publication attribution to the link and omitted HTML from text projections. Both custom excerpt projections returned the custom value. The old label and destination disappeared from repeat visits, including local Worker cache hits.
- **Refused edits.** Six requests per edit tested a restricted current setting without an email object, unknown current and legacy segments, strings for the two flags and a paid segment with neither flag. All 48 Worker requests returned 422 with a validation error. Fresh reads preserved the document, HTML, text, excerpt, publication status and revision. These are Worker safeguards. The unit tests also check empty and mixed settings and a decoded invalid destination.
- **[Reader access](../../packages/parity/test/web-button-visibility.test.ts).** Put all four buttons between two paragraphs. All three simulated draft viewers, a guest and two members saw all four links. Granting and revoking complimentary access for one member preserved both readers’ views. The test checks the raw responses, DOM, link text and attributed destinations.
- **Public outputs.** Live Article, Open Graph and Twitter descriptions included all four labels. RSS and the keyed slug included the attributed links in article order. The listing, projected browse and search excerpts showed the labels without the destinations. Repeated reads and keyed reads with the changing member’s cookie agreed.

## Newsletter checks

The [30 previews](../../packages/parity/test/newsletter-button-visibility.test.ts) cover free, paid and unfiltered views on ten drafts.

- Nine drafts placed a button after a paragraph and an email-only note. The four settings above matched the table. With email enabled, a blank segment included everyone, `status:free` selected free readers and `status:-free` selected the paid audience. Both `status:-free+status:-paid` and the old combined `status:free,status:-free` selected nobody. The legacy combined string differs from the current combined audience in `email.memberSegment`.
- The free preheader used filtered email text, including the note and each visible link. For an unrestricted button the paid and unfiltered preheaders used stored web text with the label alone after the paragraph. With any restricted button, all three preheaders used filtered email text.
- A [mixed draft](../../packages/parity/newsletter-buttons.ts) combined the four settings with an explicit free-only control. Every preview included **Bay**. Free readers also saw **Reserve a berth** and paid readers saw **Visit the quay**. The unfiltered view contained just **Bay**. Neither disabled button appeared in email.

The [local delivery test](../../packages/parity/test/newsletter-preheader-delivery.test.ts) sent the mixed edition to a loopback receiver. It recorded one accepted submission each for the free and complimentary subscribers and none for the unsubscribed control. HTML, plaintext and preheaders agreed. All four tracked links redirected to their attributed destinations. No real mail was sent.

## Review and limits

Independent evidence review distinguished the draft link checks from the order verified in live captures and RSS. Independent code review confirmed that explicit false values survive, malformed inputs remain guarded and the earlier comparisons retain their coverage. Independent visual review compared all seven 1280 × 398 article crops per site in `packages/parity/test-results/web-button-omitted-web/`. Button order, placement, spacing, colors and legibility agreed. Worker lettering appeared slightly heavier, consistent with [G05f](../gaps.md#g05). The crops exclude mobile, the surrounding page and keyboard or pointer interactions.

Ghost includes sharing metadata in UUID previews. The Worker omits it. The [earlier search difference](G03e-web-buttons.md#open-differences) concerns restricted labels. Both questions remain open. This comparison does not settle empty or segment-only visibility objects, mixed formats, unknown segments, nested cards, editor insertion, gift access or hosted cache behavior. No exception was approved.

## Verification

All eight comparisons detected deliberate changes on each target. Four restored an obsolete label in projected page text. One duplicated a label in the browse excerpt. The newsletter checks added a disabled link to the paid preheader, removed the shared button from the unfiltered preview and altered both delivered preheaders. The normal runs use unchanged responses.

The [content audit](../audit/content.mjs) agreed on all 25 rows. These include paragraph and extended heading drafts, listing caps, protocol checks for present and absent resources, uploaded archives and privacy readback. The [audit assignments](../audit/remediation.mjs) add three Koenig and ten Ghost operations to the [manifest](../manifest.json). Both groups remain in progress. The release audit preserves the original 37 scenarios, 359 operations and 66 files. Remediation now covers 352 operations and 65 additional comparison files.

After restoration, all 75 shared tests in 20 files passed on both publications. The Worker also passed the provider recovery case that skips Ghost. The reference pin, smoke check and shutdown, frozen install, build, typecheck, lint, formatting, 110 Worker tests, 178 D1 tests, 149 migration tests, inventory, manifest regeneration and release audit passed. Vite warned about bundle sizes.

## Reproduce the checks

Run from the repository root with the [pinned reference](../../docs/reference.md), [Worker workspace](../../docs/workspace.md) and [isolated mail provider](../../packages/parity/README.md#compare-newsletter-delivery). Run the normal comparison on Ghost before the Worker. The changed run should fail eight cases on each. Leave out `--mode changed` for the restored suites. The files may run in separate invocations.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'omitted web' --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'omitted web' --mode changed --testTimeout=420000 --reporter=verbose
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
