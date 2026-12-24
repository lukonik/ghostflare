# G03e and G06b · Callout audiences

25 December 2026 · [#96](https://github.com/lukonik/ghostflare/issues/96) · [Card visibility](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**A callout can be visible to all members on the web and reach only free subscribers by email.** Both publications kept the formatted text and its link together when a reader gained or lost access. The rest of the public article stayed visible. Two differences remain open for public search and draft sharing metadata.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the editable document, reader access and independent newsletter selection. The [earlier conversion tests](G03b-callouts.md) exercised public callouts. This case covers top-level Lexical callouts with both current visibility objects present.

- Ghost 6.85.0 [imports the callout settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/callout/CalloutNode.ts#L13-L25). The [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/callout/callout-renderer.ts#L16-L49) builds the whole card before [applying visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L192-L295). The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/nodes/callout.test.ts#L211-L281) check saved restrictions, hidden output and separate web and email wrappers.
- [Reader access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L207) uses the guest flag for anonymous readers and the member segment for signed-in readers. [Gating and text projection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L121) determine which text can appear in the reader response.
- The [newsletter renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L518) selects the email segments and [derives the preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259) from the filtered HTML in these drafts, which have stored plaintext, restricted cards and no custom excerpt.

## Reproduction and fix

Publish a post and a page with a green callout as the entire body. Read their public URLs and keyed HTML and text twice. Keep the bold word and anchor unchanged and edit only the card visibility through Admin.

```json
{
  "web": { "nonMember": false, "memberSegment": "status:free,status:-free" },
  "email": { "memberSegment": "status:free" }
}
```

Ghost accepted both edits with 200. The [previous Worker](https://github.com/lukonik/ghostflare/blob/76b4759be74eb61e006ab006cde6a5447feaa1cc/apps/worker/src/posts/lexical.ts#L63-L138) returned 422 for both. It also returned 422 instead of 201 on four web drafts and the two newsletter draft creates. The new [unit test](../../apps/worker/test/newsletter.test.ts) failed on the same validation boundary.

The [Worker renderer](../../apps/worker/src/posts/lexical.ts) now shares the supported current web audiences and HTML wrapping with buttons. It validates the nested content before omitting a hidden card. The [reader filter](../../packages/database/src/web-cards.ts) applies after post access and before text projection. Email keeps its own selection. Legacy button handling remains separate.

## Edits and reader checks

The [edit comparison](../../packages/parity/test/rich-card-api.test.ts) verified the original Lexical, marked HTML and full staff text on the response and a fresh read. The nested anchor and its label disappeared from both public URLs on both publications. Keyed HTML, plaintext, excerpt and the text-only projection retained just the two line breaks surrounding the removed block. Repeated Worker requests confirmed cache hits before and after the edit.

Six additional Worker edits returned 422 with a validation error. Each content type rejected a missing email object, an unknown web segment and an unsupported link in a callout hidden from all web readers. After each refusal the document, HTML, text, excerpt, publication status and timestamp stayed intact. These checks describe Worker safeguards only.

The [reader comparison](../../packages/parity/test/web-button-visibility.test.ts) used two paragraphs around each set of callouts. Each visible card contained a bold word and an attributed link. The table identifies each card by the bold word.

| Web settings in document order | Guest | Free | Complimentary |
| --- | --- | --- | --- |
| Members only, guests only | Orchid | Saffron | Saffron |
| Free only, paid only | Neither | Saffron | Orchid |
| Guests and free, guests and paid | Saffron then Orchid | Saffron | Orchid |
| Nobody | Neither | Neither | Neither |

Both sites retained the saved document on publication. All 12 simulated draft bodies matched. Two readers began as free members. In the two rows with separate free and paid settings, granting complimentary access switched the first reader from Saffron to Orchid. Revocation restored Saffron. The members-only and hidden cases stayed unchanged. The second reader stayed free throughout. The raw HTML, DOM, bold text, link URLs and live Article, Open Graph and Twitter descriptions matched each permitted view.

Anonymous listings, articles, RSS, keyed slug and projected browse reads agreed, including repeated requests. Keyed reads with the changing reader's cookie kept the public projection. The first Ghost run corrected a fixture assumption about two adjacent hidden cards. Each gated block leaves its own two line breaks, making six between the paragraphs. A card with no web audience leaves no marker or extra space.

## Newsletter checks

The [fixture](../../packages/parity/newsletter-callouts.ts) combined four callouts with a paragraph and an email-only note. Both sites showed the following links in the [three previews](../../packages/parity/test/newsletter-preheaders.test.ts). The free and paid columns also describe the [two local submissions](../../packages/parity/test/newsletter-preheader-delivery.test.ts) to a free and a complimentary subscriber.

| Callout | Web | Email | Free | Paid | Unfiltered preview |
| --- | --- | --- | --- | --- | --- |
| Berth | Members | Free | Yes | No | No |
| Timetable | Nobody | Paid | No | Yes | No |
| Cabin | Paid | All | Yes | Yes | Yes |
| Deck | Free | Nobody | No | No | No |

The message body, plaintext and preheader followed the email selection. The unsubscribed member received nothing. All four local tracking links returned 302 with the expected attributed destinations. No real mail was sent.

## Review and limits

- **G06b and G12b.** The [Ghost search index](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index-public.js#L15-L39) included members-only callout text in public excerpts. The Worker omitted that text. Neither exposed the destinations in search. The [privacy decision](G03e-web-buttons.md#open-differences) now also covers callouts.
- **G06b.** Ghost included filtered sharing descriptions in UUID previews. The Worker omitted sharing metadata there. The existing preview decision remains open.
- **G05f.** Independent visual review matched all 28 pairs of desktop article crops under `packages/parity/test-results/web-callout-{members,segments,shared,hidden}/`. Seven viewer states per fixture agreed on visibility, labels, placement, green background, 720px card width and spacing. Worker lettering looked slightly heavier. The 1280px crops exclude mobile views, the rest of the page, focus and keyboard interaction.
- **G03e.** Independent code review confirmed that the web gate encloses the entire validated card and leaves newsletter selection independent. Unsupported and incomplete inputs, legacy callout settings, nested cards, insertion controls, gifts and hosted caches need separate comparisons. No exception was approved.

## Verification

Both targets caught all eight deliberate changes. The two edit cases put private text back into a projected excerpt. Each of the four reader cases appended a label to a browse excerpt. The newsletter cases added an ineligible link to the unfiltered preview and removed the paid subscriber's Timetable redirect destination. Only copies of the observations changed.

After restoration, all 77 shared cases in 20 files passed on both publications. The Worker also passed the delivery recovery case that skips Ghost. The two newsletter preview cases ran twice on Ghost in overlapping file groups and count once each.

The [audit assignments](../audit/remediation.mjs) and [regression checks](../audit/remediation.test.mjs) track three Koenig operations and ten Ghost operations in the [manifest](../manifest.json). The eight comparisons extend four existing test files. Both groups remain in progress. The release audit preserved all 37 original scenarios, 359 operations and 66 test files. Remediation now covers 378 operations and 65 additional test files.

All 25 [content audit](../audit/content.mjs) observations agreed, including the keyed HTTP methods and headers, listing caps, draft creates, uploaded theme archives and privacy readback. The reference pin, smoke check and shutdown, frozen install, build, typecheck, lint, formatting, 113 Worker tests, 178 D1 tests, 153 migration checks, inventory, manifest regeneration and verification and release audit passed. Vite warned about large chunks.

## Reproduce

Use the [workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and [isolated provider](../../packages/parity/README.md#compare-newsletter-delivery) from the repository root. Run the focused checks on Ghost first. The commands with `--mode changed` should fail all eight selected cases. Run the normal comparisons afterwards. The same files can run in smaller groups.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts -t callout --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts -t callout --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/mobiledoc-callouts.test.ts test/mobiledoc-callouts-editor.test.ts test/preview-dividers.test.ts test/newsletter-cards.test.ts test/restricted.test.ts test/rich-cards.test.ts test/newsletter-delivery.test.ts test/content-search-index.test.ts test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/page-relations.test.ts --testTimeout=420000 --reporter=verbose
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
