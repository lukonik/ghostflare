# G03e and G06b · Buttons shared with guests and one member group

24 December 2026 · [#89](https://github.com/lukonik/ghostflare/issues/89) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**Guests saw both buttons. Signing in narrowed the choice to one.** A free reader saw the invitation, switched to the timetable during complimentary access and saw the invitation again after revocation. The other reader stayed on the free plan and kept the invitation throughout.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the editable document, reader views and independent newsletter selection to survive the port.

The [Ghost 6.85.0 Koenig test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L447-L455) expects a marker even when a guest can see the card. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) passes both settings to [renderWithVisibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L194-L256). In [checkGatedBlockAccess](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L209), the guest flag applies only to a signed-out reader. A signed-in reader must match the member segment. The [email renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L518) selects content for the subscriber separately.

We used two adjacent top-level Lexical buttons. Each button has both visibility objects. The email fixtures give each subscriber the opposite button from the one that group can read on the site.

| Web label | web.nonMember | web.memberSegment | email.memberSegment | Label in the separate newsletter fixture |
| --- | --- | --- | --- | --- |
| Turquoise timetable | true | `status:-free` | `status:free` | Reserve a berth |
| Coral invitation | true | `status:free` | `status:-free` | Visit the quay |

## Reproduction and fix

On [89b2eb2](https://github.com/lukonik/ghostflare/blob/89b2eb2/apps/worker/src/posts/lexical.ts#L65-L90), the Worker returned 422 for the public post edit and three draft creates. Ghost returned 200 and three 201s. The failed edit stopped the Worker comparison before the page. Two D1 tests also lost the shared links from a guest’s preview, and three search tests lost the labels.

The [Lexical validator](../../apps/worker/src/posts/lexical.ts) now accepts the two additional guest settings on buttons with an explicit email segment. The [reader filter](../../packages/database/src/web-cards.ts) recognizes the exact saved markers for each audience. [Post access](../../packages/database/src/index.ts) still determines how much of the document can be read before the filter runs. A guest flag on a card cannot reveal the part beyond a paywall. No newsletter or cache rule changed.

## Paired results

| Operation | Results on Ghost and the Worker |
| --- | --- |
| [Edit a public post and page](../../packages/parity/test/rich-card-api.test.ts) | Both edits returned 200. The responses and fresh Admin reads preserved the nodes, both markers, text and line breaks. Keyed HTML included both buttons, added the site hostname to the first destination and preserved the second link’s existing `ref`. Text-only projections agreed. Selecting the custom excerpt field alongside the excerpt returned the saved summary. Selecting only the excerpt returned the generated text. |
| [Create, reopen and publish a draft](../../packages/parity/test/web-button-visibility.test.ts) | The staff views kept both complete buttons. The anonymous UUID preview showed both. The free preview showed only the invitation and the paid preview only the timetable. All three retained the paragraphs. |
| Change one of two signed-in readers’ grants | The changed reader switched buttons twice. The second kept the invitation. The guest kept both. Raw HTML, visible links with their attributed URLs, live Open Graph descriptions and Article descriptions followed the current viewer. No gating marker or upgrade prompt appeared. |
| Repeat public reads before, during and after the grant | A second local Worker reported hits on the repeated public reads. Both buttons appeared in keyed article HTML and in order with exact attributed destinations on all six RSS reads. The listing, projected browse response and search excerpt contained both labels without the destinations. Keyed reads with a member cookie retained the guest view. |
| [Preview the newsletter](../../packages/parity/test/newsletter-button-visibility.test.ts) | The free preview linked to Reserve a berth and the paid preview to Visit the quay. The unfiltered preview omitted both buttons. Each article, preheader and plaintext included the email-only note and excluded the other audience’s link. |
| [Submit through the local provider](../../packages/parity/test/newsletter-preheader-delivery.test.ts) | Exactly two submissions were accepted. The free and complimentary subscribers received their respective preview buttons. The unsubscribed control received nothing. Each tracked link returned 302 with the expected origin, path and `ref` hostname. The fixtures followed no external destination and sent no real mail. |

The [newsletter fixture](../../packages/parity/newsletter-buttons.ts) also exercises the [earlier complementary buttons](G03e-member-guest-buttons.md) with the same recipient checks. The stronger destination assertion now checks the full redirect URL for both cases.

## Open differences

- **G06b and G12b.** Both labels are public in this fixture. The [earlier search disclosure](G03e-member-guest-buttons.md#open-differences) concerns labels hidden from guests. The two publications still differ there.
- **G06b.** Ghost emitted viewer-specific descriptions in the UUID previews. The Worker omitted the sharing metadata. The [preview decision](G03e-paid-buttons.md#open-differences) remains open.
- **G03e.** The Worker returned 422 for each missing email object and for an unknown web segment on both the post and page. All six refusals preserved the published revision, document, HTML and text. These are Worker controls. The [legacy normalization rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L56-L68) need their own paired comparison.
- **G05f.** Independent visual review found slightly heavier Worker lettering in the body and buttons. Placement, size, spacing, color and visibility agreed in all seven pairs under `packages/parity/test-results/web-button-shared/`. The anonymous body measured 1280 × 261 and each member body 1280 × 192. These desktop crops do not establish the cause, mobile layout, focus or navigation.

No exception was approved. Buttons hidden from all web readers, other card types, nested cards, editor controls, gift access and hosted cache behavior remain outside this comparison.

## Independent review and verification

Independent code review cleared the audience checks, the order of post and card filtering and the exact attributed links. Both targets detected changes to the projected page text, browse excerpt, unfiltered preview links and complimentary subscriber preheader. The [D1 post and page tests](../../packages/database/test/tiers.test.ts) cover all six restricted buttons on each side of a paid boundary. The [search tests](../../packages/database/test/search-index.test.ts) check both a short body and a prefix ending inside a hidden label.

After restoration, 41 shared comparisons passed on each publication across 20 files. The Worker also passed the [provider retry and unknown outcome case](../../packages/parity/test/newsletter-delivery.test.ts) that skips Ghost. The controls included the four earlier button audiences, repeated dividers, tiers, withdrawal, legacy buttons, page relations, metadata, search, newsletters and an unchanged Content API client.

All 25 [content audit observations](../audit/content.mjs) agreed. The absent offer, three listing caps, two draft writes, five uploaded archive reads and the private setting readback matched their expected results. The pin, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 102 Worker tests, 178 D1 tests and 139 migration tests passed. Vite reported large chunks. The inventory, repeatable manifest regeneration, manifest check and release audit passed. The original 37 scenarios still cover 359 operations in 66 files and the release index retains all 95 proposals. This issue adds 13 operations across two groups and reuses four comparison files. Remediation now accounts for 289 more operations and 65 additional comparison files.

## Reproduce

Follow the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [isolated mail](../../packages/parity/README.md#compare-newsletter-delivery) instructions. Run from the repository root. Expect four intentional failures per changed run. The next command reruns the same files with the original results and all their controls.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'shared guest' --mode changed --testTimeout=420000 --reporter=verbose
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
