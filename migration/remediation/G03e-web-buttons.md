# G03e and G06b · A free-member web button

24 December 2026 · [#86](https://github.com/lukonik/ghostflare/issues/86) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**A free member sees the button on the public article.** A complimentary grant hides it on the next read in the same session. Removing that grant restores it. Neither change restricts the rest of the article. The email audience can still include both subscribers or just the complimentary subscriber.

## Decision and source

[Stories 7, 10, 12, 13, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require editable cards and independent reader and newsletter access. This case uses one top-level Lexical button with `web.nonMember` false, `web.memberSegment` set to `status:free` and an explicit `email.memberSegment`.

- On Ghost 6.85.0 the [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) uses [separate web and email settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L210-L256). The [marker format](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L289-L295) preserves line breaks around the block. See the [visibility tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L87-L101).
- [Member matching](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L209) determines which blocks remain after the post gate. [Gating](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L121) derives the permitted reader text. [Projections](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/utils/gating.ts#L11-L29) need the body even when the client asks for text alone. See the [gated block tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/api/endpoints/utils/serializers/output/utils/post-gating.test.js#L204-L248).
- The [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L518) selects the audience and [chooses preheader text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259). The Worker retains the [newsletter rules](../../apps/worker/src/posts/email.ts) and [per-subscriber delivery](../../apps/worker/src/posts/delivery.ts) from earlier batches.

## Reproduction and fix

The [previous Worker](https://github.com/lukonik/ghostflare/blob/c2de3f7f5893662de652b71148b4951a0f527f7b/packages/parity/test/rich-card-api.test.ts#L141-L168) required a refusal on edit. Ghost accepted the post edit with 200 and the web and newsletter creates with 201. The Worker returned 422 on that post edit and all three creation paths. The first failed edit stopped the loop before the page. Three new D1 cases also failed when a hidden label reached search or an unfiltered block reached a reader.

The [renderer](../../apps/worker/src/posts/lexical.ts) now validates this shape and writes the marked web body. [Public queries](../../packages/database/src/index.ts) check membership and grants in the same snapshot as the article. [Card filtering](../../packages/database/src/web-cards.ts) runs after the post gate and before reader text, including for [draft previews](../../apps/worker/src/posts/public.ts). Staff retain the complete body. [Plaintext](../../apps/worker/src/posts/plaintext.ts) preserves the newlines on either side of the card.

## Paired results

| Fixture | Ghost and Worker |
| --- | --- |
| [Edit a public post and page](../../packages/parity/test/rich-card-api.test.ts) after a keyed read | The single button has no explicit label. Both edits returned 200. Staff reopened the same document and saw “Button Title” with a line break on each side. Public HTML, plaintext and excerpt contained just the two line breaks. With a custom excerpt, requesting both excerpt fields returned the custom text. Requesting only the excerpt returned the filtered text. |
| [Create a draft and publish it](../../packages/parity/test/web-button-visibility.test.ts) | Staff got 201, then 200 and the same two paragraphs, button, marked HTML and complete text on reread. Of the three simulated UUID viewers only the free reader saw the link. See the metadata difference below. |
| Sign in, grant a complimentary tier, revoke it and alternate anonymous reads | The link was visible, hidden and visible again for the same member. Anonymous readers never saw it. Both paragraphs stayed visible without an upgrade prompt. Raw responses and the DOM contained no block markers. Live Open Graph and Article descriptions retained three line breaks on each side of the label or four between the public paragraphs when hidden. |
| Repeat anonymous home, article, RSS, keyed slug and projected browse reads | The public title and lead remained. Neither the label nor the destination appeared. The keyed reads still omitted both with a member cookie. The second local Worker reported cache hits on warm reads. Search is tracked separately below. |
| [Six newsletter previews](../../packages/parity/test/newsletter-button-visibility.test.ts) | With the combined email segment the free, paid and unfiltered previews showed the button. With `status:-free` only the paid preview showed it. The email-only note remained in the article, plaintext and preheader. |
| [Four local deliveries](../../packages/parity/test/newsletter-preheader-delivery.test.ts) | Both subscribers received both editions. Only the free subscriber’s second message omitted the button, including from plaintext and the preheader. All three visible tracked links returned 302 with the expected destination. The unsubscribed member received neither edition. No external delivery or destination was contacted. |

Worker refusals for an unknown web segment and missing email settings still returned 422 with a validation error. Rereading showed the same document, HTML and timestamp. The [D1 grant tests](../../packages/database/test/tiers.test.ts) exercise a paid post and page with a block before and after the paywall, including a query without tier relations. These are repository checks only.

## Open differences

- **G06b and G12b · Public search.** The [search endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index-public.js#L15-L39) requests an excerpt. Ghost returned the hidden button label in that excerpt with and without a member cookie. It omitted the destination. The Worker omits both. The paired test checks each result explicitly. [Short and long labels](../../packages/database/test/search-index.test.ts) also exercise the Worker’s prefix and full-body paths. Matching Ghost would disclose a restricted label to public clients. Keeping the filtered excerpt changes what search clients can display and match. Reopen this part of [#54](G12b.md) pending a maintainer decision. Its original fixtures still pass.
- **G06b · Draft metadata.** With structured data enabled, Ghost emitted audience-filtered Open Graph and Article descriptions for all three UUID views. The [Worker preview guard](../../apps/worker/src/source/metadata.ts) omits both, consistent with its [preview tests](../../apps/worker/test/source-metadata.test.ts). Matching Ghost would add sharing data to private previews. Review preview URL handling and the metadata policy before changing that guard. The live article and simulated body checks are separate.
- **G05f · Lettering.** Independent visual review compared four matching 1280-pixel-wide article body captures under `packages/parity/test-results/web-button/`. Visibility, placement, spacing, colors and dimensions matched. Worker lettering appeared slightly heavier. Check font loading and weight at both layout widths. The captures do not establish the cause or cover navigation, focus or the rest of the page.

None of these differences has an approved exception. Other web segments, nested cards, editor audience controls, two simultaneous same-tier readers, gifts, real billing and hosted cache behavior remain outside this comparison.

## Independent review and verification

Independent review found that live Article descriptions collapsed line breaks. The exact description checks passed on Ghost and failed on five Worker views. [Source](../../apps/worker/src/source/index.ts) now derives those descriptions from filtered text. Re-review found no remaining blocker for the scoped fix and kept search and preview metadata open.

Changed mode inserts a label into projected page plaintext and the browse excerpt, removes a paid preview link and adds a hidden link to the free delivery preheader. Each publication detected all four deliberate differences. The original mail preview fixture shared a port with the post edit fixture. The final preview uses the existing serial newsletter port.

All 29 shared tests in 20 files passed on each publication. The Worker also passed its provider retry and unknown outcome case, skipped on Ghost. The pinned checkout, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 102 Worker tests and 175 D1 tests passed. Vite reported its existing large chunk warning. All 25 content audit observations matched, including the absent offer, pagination, headings and privacy reread.

Inventory and manifest verification, 133 migration tests and the release audit passed. The original 37 scenarios still cover 359 operations and 66 files. Remediation adds 251 operations and 65 files. This batch adds 12 operations in two groups, one new comparison file and cases in three existing comparison files. Independent evidence review confirmed the counts and prompted a clarification about the synthetic free reader in the [database guide](../../packages/database/README.md).

## Reproduce

Use the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [controlled mail setup](../../packages/parity/README.md#compare-newsletter-delivery). Run from the root. The changed-mode command is expected to fail four tests on each target.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'free-only button|web button' --mode changed --testTimeout=420000 --reporter=verbose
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
