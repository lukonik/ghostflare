# G03e and G06b · Paid-only web buttons

24 December 2026 · [#87](https://github.com/lukonik/ghostflare/issues/87) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**The public post stays readable for everyone.** Of the two signed-in readers, only the one with a complimentary subscription saw the paid button. Revoking the grant hid it on the next visit. The editor could still include that button in a newsletter for free subscribers.

## Decision and source

[Stories 7, 10, 12, 13, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the saved cards and each viewer’s permitted output. This comparison extends [#86](G03e-web-buttons.md) to one top-level button with `web.nonMember` false, `web.memberSegment` set to `status:-free` and an explicit email segment.

- The Ghost 6.85.0 [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) selects [separate web and email renderings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L210-L256). The [visibility tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L160-L185) distinguish restricted web settings.
- [Post gating](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L122) applies [member matching](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L209) before deriving reader text. [Content API tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/content/posts.test.js#L586-L655) require anonymous reads and browse results to omit paid block text even when the client requests only derived fields.
- The [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L518) selects the email audience and [derives the preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259) separately.

## Reproduction and fix

At [cff6880](https://github.com/lukonik/ghostflare/blob/cff68807300d344625466a2018c516d12d2085ab/apps/worker/src/posts/lexical.ts#L65-L94), the Worker returned 422 on the post edit and the three creates for the reader, preview and delivery fixtures. Ghost returned 200 on edit and 201 on create. The first Worker edit failure stopped the loop before the page. Three local D1 comparisons also failed when supplied with a stored paid block. The post and page still contained the block for an unknown reader and the search filter passed its label to the text extractor.

The [Lexical renderer](../../apps/worker/src/posts/lexical.ts) now accepts the complete paid setting and stores Ghost’s block markers. The [D1 query](../../packages/database/src/index.ts) distinguishes anonymous, free and paid readers in the same snapshot as the article. It checks [current grants and entitled subscriptions](../../packages/database/migrations/0017_paid_subscriptions.sql#L103-L109) independently of the article’s tier selection. [Filtering](../../packages/database/src/web-cards.ts) runs on the permitted body before projection. [UUID previews](../../apps/worker/src/posts/public.ts) use the simulated audience. Email rendering and delivery retain their existing selection rules.

## Paired results

| Check | Ghost and Worker |
| --- | --- |
| [Restrict the only button in a public post and page](../../packages/parity/test/rich-card-api.test.ts) | Both edits returned 200 after a keyed read. Staff reopened the same document with “Button Title” between two line breaks. Anonymous HTML, plaintext and excerpt contained only two line breaks. An explicit excerpt appeared when the client selected both excerpt fields. Selecting only the excerpt kept the filtered text. |
| [Create, reopen and publish a draft](../../packages/parity/test/web-button-visibility.test.ts) | Staff saw the full marked HTML, label and two paragraphs after create, reread and publication. Only the paid UUID simulation showed the link. All three simulations retained the paragraphs. |
| Alternate a guest and two signed-in readers | Both members began free. The first reader’s button appeared with the grant and disappeared on revocation. The other member stayed free and never saw it. The guest never saw it. No upgrade prompt or block markers appeared. Live Open Graph and Article descriptions preserved the exact filtered text and line breaks. |
| Repeat anonymous homepage, permalink, feed and keyed reads | The homepage, permalink and feed retained the title and lead. Slug and projected browse reads returned only the public text, including with a member cookie. All five omitted the label and destination. A second local Worker reported cache hits on repeated anonymous reads. Search differs as described below. |
| [Six email previews](../../packages/parity/test/newsletter-button-visibility.test.ts) | The combined setting showed the link in free, paid and unfiltered previews. The free-only setting showed it only in the free preview. The article, plaintext and preheader retained the email-only note. |
| [Four local submissions](../../packages/parity/test/newsletter-preheader-delivery.test.ts) | Both subscribers received both editions. Only the complimentary reader’s free-only message omitted the button from the article, plaintext and preheader. All three tracked links returned 302 to the expected destination. The unsubscribed member received neither edition. No external mail or link destination was contacted. |

The [D1 grant checks](../../packages/database/test/tiers.test.ts) also cover adjacent free and paid blocks on either side of a paywall in posts and pages, including queries without tier relations. A [synthetic subscription](../../packages/database/test/subscriptions.test.ts) revealed the button on activation, kept it through scheduled cancellation and hid it on the final cancellation event. The public article stayed accessible and keyed reads omitted the link throughout. These are repository tests.

## Open differences

- **G06b and G12b.** [Public search](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index-public.js#L15-L39) returned the paid label on Ghost with and without a member cookie. Neither publication exposed the destination. The Worker withheld the label in both the [prefix and full-body paths](../../packages/database/test/search-index.test.ts). Matching Ghost would expose restricted text. Filtering changes what clients can match. The [#86 decision](G03e-web-buttons.md#open-differences) remains pending.
- **G06b.** Ghost emitted audience-filtered Open Graph and Article descriptions in the three draft views. The [Worker preview guard](../../apps/worker/src/source/metadata.ts) omitted both. Review sharing metadata and preview URL privacy before changing that behavior.
- **G03e.** Unknown web segments and missing email objects returned 422 on the Worker. The last accepted document, HTML and timestamp remained intact. These are Worker refusal controls only. [Ghost normalizes legacy and invalid inputs](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L207). Those inputs need their own paired comparison.
- **G05f.** Independent visual review compared seven pairs of 1280-pixel-wide article body captures in `packages/parity/test-results/web-button-paid/`. The button appeared only for the complimentary reader. Placement, spacing, size and color matched. Worker lettering appeared slightly heavier, as in #86. The crops do not establish the cause or cover mobile layout, navigation or focus.

No exception was approved. Other web segments, nested restrictions, editor controls, gifts, real billing and hosted cache behavior remain unverified.

## Independent review and verification

Independent code review found no blocking issue. It prompted a stricter destination check using the exact web origin and path and the clarification about Worker refusal controls. Both publications caught deliberate changes to projected page plaintext, the browse excerpt, a free newsletter preview link and the complimentary subscriber’s preheader.

Both publications passed all 33 shared comparisons in 20 files after restoration. The Worker also passed the provider retry and unknown outcome check that Ghost skips. The two repeated Worker article tests with the stricter destination check count once each.

All 102 Worker tests, 177 D1 tests and 135 migration tests passed. The pinned checkout, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, inventory and manifest checks passed. Vite retained its large chunk warning. All 25 audit observations matched, including the absent offer, privacy readback, heading and archive controls. The release audit preserved 95 proposals and the original 37 scenarios, 359 operations and 66 files. Remediation now covers 263 additional operations and 65 additional files. This comparison added 12 operations in two groups and reused four comparison files.

## Reproduce

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [local mail setup](../../packages/parity/README.md#compare-newsletter-delivery). Run from the repository root. The changed run should fail four tests per target.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'paid-only|Paid web buttons' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts test/preview-dividers.test.ts test/newsletter-cards.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-cards.test.ts test/newsletter-preheaders.test.ts test/newsletter-delivery.test.ts test/content-search-index.test.ts test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/mobiledoc-buttons.test.ts test/page-relations.test.ts --testTimeout=420000 --reporter=verbose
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
