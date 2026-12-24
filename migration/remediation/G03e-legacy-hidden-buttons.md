# G03e and G06b · Legacy newsletter-only buttons

24 December 2026 · [#91](https://github.com/lukonik/ghostflare/issues/91) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

A client can save an older newsletter-only button through the Admin API without converting its audience fields. The Worker keeps the original flags in Lexical, omits the link from the website and uses the older segment rules for newsletters.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the original editable document and the correct content for each reader. [#83](G03e-button-visibility.md) checked legacy email fields alongside a current web audience. [#90](G03e-hidden-web-buttons.md) checked current objects for both audiences. Neither exercised the older flags alone.

At Ghost 6.85.0, [Koenig converts visibility when importing a card for rendering](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250). The [conversion rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L206) and [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L243-L327) distinguish two older formats. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) applies the chosen audience. The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823-L861) derives text from web HTML. The newsletter renderer [filters segmented content](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L617-L635) before [choosing the preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1257).

## Reproduction and fix

Publish a post containing a single public button. Reopen it through the Admin API, set the button's `visibility` to either object below and save with the current revision. Repeat on a page. For a separate draft place both buttons between paragraphs.

```json
{ "emailOnly": true, "segment": "status:free" }
```

```json
{ "showOnWeb": false, "showOnEmail": true, "segment": "status:paid" }
```

Ghost returned 200 for each edit and 201 for the draft creates. The [previous Worker](https://github.com/lukonik/ghostflare/blob/dfadf26e97525a767f4ba22d0010568beb3e8689/apps/worker/src/posts/lexical.ts#L63-L105) returned 422 on both post edits and four draft creates. The two edit comparisons stopped before attempting pages. The [unit test](../../apps/worker/test/newsletter.test.ts) failed at validation because the older objects lacked the required web settings.

The [Worker](../../apps/worker/src/posts/lexical.ts) now recognizes each format on top-level buttons. The validation step constructs the web and email audiences for rendering only. It reuses the existing email segment conversion and validates the original and decoded links before returning empty web output. No storage change is needed.

## Paired results

| Comparison | Ghost and Worker |
| --- | --- |
| [Post and page edits](../../packages/parity/test/rich-card-api.test.ts) | Each flag format worked on both resources. The edit and fresh Admin read preserved the entire document. HTML and excerpt were null and plaintext was absent. The former public label and URL disappeared from repeated reads of the same address. The second local Worker reported cache hits before and after each edit. |
| Content API | Slug reads retained access with no HTML, excerpt or plaintext content. Text projections omitted HTML and plaintext. After setting a custom excerpt, projecting the excerpt with or without the custom field returned the new summary. |
| [Two buttons in a draft](../../packages/parity/test/web-button-visibility.test.ts) | Before and after publication both flags remained in Lexical. The saved HTML contained adjacent paragraphs without markers. Two line breaks separated the paragraphs in the derived text. Guest, free and paid UUID preview bodies omitted both buttons. |
| Reader access | Neither a guest nor two signed-in free members saw either link. Granting and revoking complimentary access for one reader had no effect on either member’s view. Raw and visible articles, live Open Graph and Article descriptions, the public listing and RSS omitted both labels and destinations. Keyed slug, browse and search reads agreed with and without the changing member’s cookie. |
| [Two buttons in newsletter previews](../../packages/parity/test/newsletter-button-visibility.test.ts) | The free preview showed **Reserve a berth** and the paid preview showed **Visit the quay**. The unfiltered preview showed neither. All three kept the email note. HTML, plaintext and preheaders reflected the chosen audience. Only the opening paragraph contributed to web text. |
| [Local delivery](../../packages/parity/test/newsletter-preheader-delivery.test.ts) | The free and complimentary subscribers each received one message with the matching button. Neither received the other link. Each message had the same tracked destination in HTML and plaintext. Following each local link once gave a 302 to the intended URL with the publication hostname in `ref`. The unsubscribed member received nothing. No external mail was sent. |

### Sole-button previews

Six additional drafts each contained a single button. All 18 previews used the title followed by a space, an en dash and a space as the preheader. Each draft kept the submitted fields and had no web text. The following results concern the newsletter body.

| Legacy flags | Segment | Previews showing the link |
| --- | --- | --- |
| `emailOnly: true` | Empty string | Free, paid and unfiltered |
| `emailOnly: true` | Omitted | Free, paid and unfiltered |
| `emailOnly: true` | `status:-free` | Paid |
| `emailOnly: true` | `status:-free+status:-paid` | None |
| `showOnWeb: false`, `showOnEmail: true` | `status:free,status:-free` | None |
| `showOnWeb: false`, `showOnEmail: false` | `status:paid` | None |

With email enabled, the blank legacy segment reaches everyone and the combined legacy segment reaches nobody. [Current email settings](G03e-hidden-web-buttons.md#paired-results) reverse those two outcomes. Only the two-button edition was submitted for delivery in this comparison.

## Review and limits

- **G03e.** Sixteen Worker edits returned 422 and preserved the saved revision, document, publication status and derived text. Each of the four post or page edits had four refusal controls covering missing email settings, an unknown web segment, an unknown legacy segment and a malformed flag. Independent review confirmed that incomplete current settings cannot pass as legacy settings and both URL checks still run. These refusals are Worker controls. No exception was approved.
- **Incomplete flags.** With `showOnWeb: false` and a lone paid segment, the Worker requires an explicit `showOnEmail` flag. [Koenig’s default](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L169-L185) when neither email flag is present would allow all subscribers. Check that case separately against the running reference before changing delivery. Other mixed or unknown settings, legacy buttons visible on the web, editor insertion and nested cards remain open.
- **G06b and G12b.** The [previously observed search disclosure](G03e-web-buttons.md#open-differences) concerns labels within saved audience markers. The older flags tested here produced no such markers. Ghost emitted descriptions for UUID previews while the Worker omitted them. Gift access and hosted caches remain unverified.
- **G05f.** Independent visual review compared seven desktop article-body pairs under `packages/parity/test-results/web-button-legacy/`. The paragraphs had matching positions and spacing. No button was visible. The Worker text appeared slightly heavier. The 1280 × 83 crops leave mobile, full-page layout, keyboard focus and navigation unchecked.

## Verification

Both publications caught the six deliberate changes. The two edit comparisons each inserted plaintext into a projected page response. The reader check added a hidden label to a browse excerpt. The mail checks added a link to the unfiltered preview, substituted a link for the title fallback and appended the free button label to the complimentary subscriber’s preheader. Only disposable results were altered.

After restoration, the same 52 shared checks passed on each publication across 20 files. The Worker passed the [additional provider recovery check](../../packages/parity/test/newsletter-delivery.test.ts) that skips Ghost. All 25 [content observations](../audit/content.mjs) agreed, including both offers, all three listing caps, both draft creates, five uploaded-theme reads and the privacy update and readback.

The pinned checkout, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 105 Worker tests, 178 D1 tests, 143 migration tests, inventory, manifest regeneration and verification and release audit passed. Vite warned about chunk size. The original 37 scenarios cover 359 operations across 66 files. Remediation adds 311 operations and 65 comparison files. The [audit assignments](../audit/remediation.mjs) for this change add three Koenig and six Ghost operations, reusing four comparison files. Independent review confirmed that all earlier records remained intact. Both groups stay in progress.

## Reproduce

Use the [pinned reference](../../docs/reference.md), [workspace setup](../../docs/workspace.md) and [isolated mail provider](../../packages/parity/README.md#compare-newsletter-delivery). Run from the repository root. The first comparison for each target intentionally fails six tests. The next two commands run unchanged fixtures. The code and horizontal rule controls exercise the separate post gate.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'legacy hidden' --mode changed --testTimeout=420000 --reporter=verbose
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
