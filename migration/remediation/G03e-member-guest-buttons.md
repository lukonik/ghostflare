# G03e and G06b · Member and guest buttons on the same article

24 December 2026 · [#88](https://github.com/lukonik/ghostflare/issues/88) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**Guests see the invitation. Signed-in readers see the timetable.** Free and complimentary readers saw the same web link. In a separate newsletter fixture, the two subscriber groups received different links.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require preserving both editable buttons and selecting the correct content for each caller.

The [Ghost 6.85.0 Content API test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/posts.test.js#L838-L890) checks adjacent HTML cards. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) also calls [renderWithVisibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L210-L256). Its [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L412-L455) check the marker and its line breaks. We exercised two complete button settings in the same document.

| Button | web.nonMember | web.memberSegment | email.memberSegment |
| --- | --- | --- | --- |
| Members only | false | `status:free,status:-free` | `status:free` |
| Guests only | true | empty string | `status:-free` |

[checkGatedBlockAccess](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L209) admits a visitor by the first flag. A signed-in reader must match the member segment. [Email rendering](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L518) uses the separate subscriber setting.

## Reproduction and fix

On [14971b6](https://github.com/lukonik/ghostflare/blob/14971b6/apps/worker/src/posts/lexical.ts#L65-L98), the Worker rejected the post edit and three draft creates with 422. Ghost returned 200 and 201 respectively. The first failed edit stopped the Worker loop before the page. Two repository tests exposed guest markers in post and page HTML. The search index passed those markers to the text extractor in three tests.

The [Lexical schema](../../apps/worker/src/posts/lexical.ts) now accepts the two complete settings. [Web filtering](../../packages/database/src/web-cards.ts) matches the guest marker for an anonymous reader and the combined or applicable individual marker for a member. It runs after the post access check and before deriving text. It preserves the line breaks around each block. The email selection rules did not change.

## Paired results

| Comparison | Ghost and Worker |
| --- | --- |
| [Edit a public post and page after a keyed read](../../packages/parity/test/rich-card-api.test.ts) | Both edits returned 200. A fresh staff read retained both nodes, markers and labels. The public HTML and projected text kept the guest button only. Selecting the custom excerpt alongside the excerpt returned the editor’s summary. Selecting only the excerpt returned the filtered text. |
| [Save, reopen and publish a draft](../../packages/parity/test/web-button-visibility.test.ts) | The two labels had two line breaks between them in the stored text. The anonymous preview showed the guest button. Free and paid simulations showed only the member button. All retained the two paragraphs. |
| Alternate a guest and two free readers | Both members saw the timetable before, during and after the first reader’s complimentary grant. The guest saw only the invitation. Raw HTML, DOM links, live Open Graph and Article descriptions agreed. No upgrade prompt or visibility marker appeared. |
| Revisit the public listing, article, RSS and keyed results | Repeated anonymous reads retained the guest label. The article, feed and keyed HTML included its attributed URL. The listing and projected browse text omitted the URL. Keyed results stayed anonymous with the first reader’s cookie. A second local Worker reported cache hits on the repeated reads. Search is recorded separately below. |
| [Three email previews](../../packages/parity/test/newsletter-button-visibility.test.ts) | The free preview included the member button. The paid preview included the guest button. The unfiltered preview included neither. Article, plaintext and preheader kept the email-only note and excluded the other link. |
| [Two local submissions](../../packages/parity/test/newsletter-preheader-delivery.test.ts) | The free subscriber received the member button. The complimentary subscriber received the guest button. Both tracked links returned 302 to the expected origin and path. The unsubscribed member received nothing. No external mail or destination was contacted. |

[Repository checks](../../packages/database/test/tiers.test.ts) also exercised all four button audiences on either side of a paywall with a missing profile, a free member and a changing grant. The [search test](../../packages/database/test/search-index.test.ts) covered short bodies and a prefix ending inside the hidden label.

## Feed attribution

Independent review found that a path fragment could pass even with the wrong host. We checked the complete URL in preview and live links and parsed the article anchor in the RSS item. Ghost supplied the publication hostname in `?ref=` on the visible guest link. The first Worker fix omitted that parameter on all six feed reads. The [pinned post mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/posts.js#L106-L126) adds attribution after gating and [generateItem](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/rss/generate-feed.js#L19-L42) uses that HTML. The [Worker feed](../../apps/worker/src/posts/rss.ts) now applies the same [reader transformation](../../apps/worker/src/posts/outbound-links.ts) as the Content API before preparing media for RSS.

## Open differences

- **G06b and G12b.** Ghost’s public search excerpt included both labels. The Worker returned only the guest label. Neither returned the URLs. The [search decision](G03e-web-buttons.md#open-differences) still weighs matching restricted text against disclosing it to anonymous clients.
- **G06b.** Ghost emitted filtered descriptions in the UUID previews. The Worker still omits sharing metadata there. The [preview privacy decision](G03e-paid-buttons.md#open-differences) remains open.
- **G03e.** The Worker rejected missing email settings on each restricted button and an unknown segment with 422. The document, HTML and revision stayed intact. These are Worker controls. Ghost normalization of incomplete inputs needs a separate comparison.
- **G05f.** Independent visual review compared seven pairs of 1280 × 192 article crops in `packages/parity/test-results/web-button-complementary/`. The guest and six member states agreed on visibility, placement, size, spacing and color. Worker lettering appeared slightly heavier as in [#86](G03e-web-buttons.md#open-differences). The captures do not establish the cause, mobile layout, navigation or focus.

No exception was approved. Other audience combinations, nested cards, editor controls, gifts and hosted caches remain unverified. These tests do not cover legacy feed images end to end or settle the [ambiguous query separator](G03b-buttons.md#g03h--ambiguous-query-separators).

## Independent review and verification

Code re-review cleared the link finding. All six corrected feed reads included the expected guest URL. [Tag](../../packages/parity/test/tags-api.test.ts), [author](../../packages/parity/test/authors-api.test.ts), [media](../../packages/parity/test/media-api.test.ts) and [private publication](../../packages/parity/test/private-site.test.ts) controls passed on both systems. Those controls cover the existing feed behavior for each caller. The paired button fixture exercises the default feed.

Both targets caught deliberate changes to projected page plaintext, a browse excerpt, the unfiltered preview’s list of links and the complimentary subscriber’s preheader. Both passed 41 distinct shared comparisons across 24 files after restoration. The Worker also passed the provider retry and unknown outcome check that Ghost skips. After the feed correction we repeated the eight Worker files covering articles, feeds, dividers, tiers and Content clients, plus the four deliberate differences and their restored cases. Repeated tests count once.

The Ghost pin, smoke and shutdown, frozen install, build, typecheck, lint, formatting, 102 Worker tests, 178 D1 tests and 137 migration tests passed. Vite retained its large chunk warning. All 25 [audit observations](../audit/content.mjs) agreed, including the absent offer, three listing caps, draft controls, five archive reads and privacy readback. Inventory, manifest regeneration and verification and the release audit passed. The original 37 scenarios, 359 operations, 66 files and 95 proposals remain accounted for. This issue adds 13 operations across two groups using four existing comparison files. Remediation now covers 276 additional operations in 65 additional files.

## Reproduce

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [local mail fixtures](../../packages/parity/README.md#compare-newsletter-delivery). From the root, expect four failures on each changed run. Run the restored comparisons without the flag.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t complementary --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/preview-dividers.test.ts test/newsletter-cards.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-cards.test.ts test/newsletter-preheaders.test.ts test/newsletter-delivery.test.ts test/content-search-index.test.ts test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/mobiledoc-buttons.test.ts test/page-relations.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/tags-api.test.ts test/authors-api.test.ts test/media-api.test.ts test/private-site.test.ts --testTimeout=420000 --reporter=verbose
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
