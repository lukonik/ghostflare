# G03e and G06b · Buttons with empty or segment-only visibility

24–25 December 2026 · [#95](https://github.com/lukonik/ghostflare/issues/95) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**A legacy segment alone cannot make a button private.** On a public article, even a button saved with just `{"segment":"status:paid"}` in its visibility settings appears to guests and free readers. Every recipient selected for that newsletter gets the link. Explicit controls still work, including [paid-only web access](G03e-paid-buttons.md) and [paid-only email](G03e-omitted-web.md).

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the original editable document and the same audience on each surface. This comparison covers the [question left by #94](G03e-omitted-web.md#review-and-limits) for a top-level button with neither current visibility object nor any of the three legacy flags.

Ghost 6.85.0 [imports the saved settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250) through [`migrateOldVisibilityFormat`](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L206). It chooses the default web audience when both `showOnWeb` and `emailOnly` are absent. It chooses the default email audience before consulting the segment when both `showOnEmail` and `emailOnly` are absent. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L232-L323) check these defaults. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L45) applies the selected audience to each template.

## Reproduction

Publish a post and page through the Admin API with one button as the body. Warm the public pages. Edit the label and destination, setting `visibility` to each value below. Read the result with `formats=lexical,html,plaintext`. Use the same settings on drafts for the newsletter comparisons.

| Button visibility | Web on public content | Free, paid and unfiltered email previews |
| --- | --- | --- |
| `{}` | Visible | Included in all three |
| `{"segment":""}` | Visible | Included in all three |
| `{"segment":"status:free"}` | Visible | Included in all three |
| `{"segment":"status:paid"}` | Visible | Included in all three |
| `{"segment":"status:-free"}` | Visible | Included in all three |
| `{"segment":"status:-free+status:-paid"}` | Visible | Included in all three |
| `{"segment":"status:free,status:-free"}` | Visible | Included in all three |

Ghost accepted all 14 edits with 200. The [previous Worker](https://github.com/lukonik/ghostflare/blob/8588b6a09e7805f1cb118438b6b3bae6b0ec36dc/apps/worker/src/posts/lexical.ts#L92-L120) returned 422 on each of the seven post edits before those tests reached pages. The other four comparisons stopped at draft creation with 422 instead of 201. The new [unit check](../../apps/worker/test/newsletter.test.ts) also failed at validation.

The [validator](../../apps/worker/src/posts/lexical.ts) now accepts the strict legacy object without requiring a boolean. The existing web and email defaults apply on the rendering copy. The original Lexical stays intact. The separate `emailOnly` format, current audiences, destination checks and post access rules are unchanged.

## Web checks

- **[Post and page edits](../../packages/parity/test/rich-card-api.test.ts).** Both publications retained all seven settings on both content types. The saved HTML, plaintext and excerpt included the replacement. Keyed HTML carried the attributed destination. The text projection omitted HTML, and both custom excerpt queries returned the custom value. Repeated public reads lost the old label and destination, including confirmed Worker cache hits.
- **Refused edits.** Six invalid writes after each of the 14 edits tested an incomplete restricted web setting, an unknown web segment, an unknown legacy segment, a string web flag, a current email object without a web object and a null segment. The Worker returned 422 for all 84. Fresh reads preserved the document, HTML, text, excerpt, publication status and revision. These are Worker safeguards. The unit tests also check unknown fields and a decoded invalid destination.
- **[Reader access](../../packages/parity/test/web-button-visibility.test.ts).** A second fixture put two buttons between paragraphs, one with empty settings and one with a paid segment alone. All three simulated draft audiences saw both links. A guest and two signed-in readers kept both links through a complimentary grant and revocation for one reader. Raw responses, the DOM and attributed destinations agreed.
- **Public outputs.** Both labels appeared in the live Article, Open Graph and Twitter descriptions. RSS and keyed slug HTML retained the attributed links in order. The listing, projected browse and search excerpts carried both labels without the destinations. Keyed reads with the changing member's cookie agreed with the anonymous responses.

## Newsletter checks

The [preview comparison](../../packages/parity/test/newsletter-button-visibility.test.ts) puts an email-only note between a paragraph and a button. The seven single-button drafts produced 21 previews. Free preheaders used the filtered email text with the note and link. Paid and unfiltered preheaders used the saved web text with the button label. This follows [Ghost’s preheader rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1257).

The [mixed draft](../../packages/parity/newsletter-buttons.ts) adds three previews. Bay (paid segment alone), Dock (empty object) and Cove (exclusion segment alone) appear in all three. Free subscribers also see **Reserve a berth** and paid subscribers see **Visit the quay**. The saved web HTML includes both buttons with email disabled. All three email previews omit them. Each preheader uses the filtered newsletter text.

The [local delivery comparison](../../packages/parity/test/newsletter-preheader-delivery.test.ts) submitted the mixed edition once each for the free and complimentary subscribers. Both publications skipped the unsubscribed member. The HTML, plaintext and preheaders matched each recipient's selection. All eight tracked links redirected to the expected attributed destinations. No real mail was sent.

## Review and limits

Independent code review confirmed that the existing defaults run before legacy segment filtering and that the change preserves explicit settings. The review identified a stale boolean requirement in the #94 manifest target. The target now describes the retained public web default. The original #94 observations remain in place.

Independent visual review compared seven matching 1280 × 261 article crops per publication in `packages/parity/test-results/web-button-no-legacy-flags/`. Button order, location, spacing, dimensions and color agreed in each viewer state. Worker text appeared slightly heavier, as recorded in [G05f](../gaps.md#g05). The crops exclude mobile views, the rest of the page, focus, pointer and keyboard interactions.

The [earlier differences](G03e-web-buttons.md#open-differences) remain open. Ghost includes sharing metadata on UUID previews and the Worker omits it. Restricted search labels are a separate case from these public buttons. These checks do not establish parity for mixed formats, incomplete current settings, unknown segments, nested cards, editor insertion, gifts or hosted caches. No exception was approved.

## Verification

Both publications detected all 11 altered comparisons. Seven restored the previous button label in projected page text. One duplicated a label in the browse excerpt. The remaining three removed a link from a free preview, dropped the first shared link from the unfiltered mixed preview and removed different links from the two delivered preheaders. The changes affect copies of test results only.

The [content audit](../audit/content.mjs) agreed on all 25 observations, covering response methods and headers, listing limits, draft creation, uploaded archives and privacy readback. The [audit assignments](../audit/remediation.mjs) track three Koenig and ten Ghost operations in the [manifest](../manifest.json). Both groups remain in progress. The release audit retains the original 37 scenarios, 359 operations and 66 files. Remediation covers 365 additional operations across 65 comparison files.

After restoration, all 86 shared comparisons in 20 files passed on both targets. The Worker also passed the provider recovery case that skips Ghost. The reference pin, smoke check and shutdown, frozen install, build, typecheck, lint, formatting, 111 Worker tests, 178 D1 tests, 151 migration tests, inventory, manifest regeneration and verification and release audit passed. Vite warned about bundle sizes.

## Reproduce the checks

Use the [pinned reference](../../docs/reference.md), [Worker workspace](../../docs/workspace.md) and [isolated provider](../../packages/parity/README.md#compare-newsletter-delivery) from the repository root. Run the focused checks on Ghost first. The commands with `--mode changed` should fail 11 cases on each target. The final two comparisons per target run all 20 files with normal responses. Files can run in separate invocations.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'no legacy flags' --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'no legacy flags' --mode changed --testTimeout=420000 --reporter=verbose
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
