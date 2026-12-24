# G03e and G06b · Legacy buttons with no email flag

24 December 2026 · [#93](https://github.com/lukonik/ghostflare/issues/93) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**A paid segment alone does not restrict this button to paid subscribers.** When a legacy Lexical button has `showOnWeb` but neither `showOnEmail` nor `emailOnly`, Ghost includes it for everyone receiving the newsletter. The newsletter's own recipient selection still applies. To select Ghost's paid audience, set `showOnEmail: true` with `segment: "status:paid"`. Ghost [includes complimentary and gift access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L140-L146) in that audience. This comparison verified complimentary access. Gift access remains unverified. To exclude the button from email, set `showOnEmail: false`.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the original editable document and the same audience behavior. This resolves the [missing email flag question](G03e-legacy-hidden-buttons.md#review-and-limits) for top-level buttons with a boolean web flag and a recognized or absent segment. [#91](G03e-legacy-hidden-buttons.md) and [#92](G03e-legacy-public-buttons.md) cover explicit controls.

At Ghost 6.85.0, [Koenig imports older fields](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250) before [rendering a button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L45). The [conversion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L185) applies the newsletter default before interpreting a segment. The [upstream tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L238-L327) distinguish this default from an explicit flag. Ghost [filters the email HTML](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L617-L635) before [choosing the preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1257).

## Reproduction

Through the Admin API, edit the only button on a published post and page. Save each of the following `visibility` values with the current revision. Reopen each document and repeat the public reads. Use the four buttons together in a newsletter with explicit audience controls.

| Button | Saved visibility | Website | Newsletter |
| --- | --- | --- | --- |
| Bay | `{"showOnWeb":false,"segment":"status:paid"}` | Hidden | All recipients |
| Dock | `{"showOnWeb":true,"segment":"status:paid"}` | Public | All recipients |
| Cove | `{"showOnWeb":false}` | Hidden | All recipients |
| Port | `{"showOnWeb":true}` | Public | All recipients |

Ghost returned 200 on all eight edits. The [previous Worker](https://github.com/lukonik/ghostflare/blob/9bf4b67389ab719c46c760bd896354bfa19a6179/apps/worker/src/posts/lexical.ts#L92-L116) returned 422 on all four post edits, before the tests reached pages. Five draft creates returned 422 instead of 201. Both new [unit cases](../../apps/worker/test/newsletter.test.ts) failed in validation.

The [Worker schema](../../apps/worker/src/posts/lexical.ts) now accepts the omission in the strict `showOnWeb` form. The existing email conversion supplies the default. Only the rendering copy receives the converted audiences. Stored Lexical, recipient selection and link validation use the same paths as before.

## Newsletter checks

The [24 previews](../../packages/parity/test/newsletter-button-visibility.test.ts) cover three distinct preheader rules. Each fixture uses free, paid and unfiltered previews.

- **Mixed buttons, three previews.** All four links above appear in every preview. Free readers also get **Reserve a berth**, paid readers get **Visit the quay** and the unfiltered preview has neither extra button. **Check the tide** stays out of the email. The preheader includes the email note and the selected links in order.
- **Public button, six previews.** With a paid segment or no segment, a single public button follows a paragraph and an email note. Every email body includes the link. The free preheader uses the email text with the note and URL. Paid and unfiltered previews use the saved web text with the button label alone after the paragraph.
- **Hidden button, fifteen previews.** A sole button has no saved web body. The preheader uses the title followed by a spaced dash. Each preview contains the link even with a blank segment, `status:free`, `status:-free`, `status:-free+status:-paid` or `status:free,status:-free`. The explicit exclusion in [#91](G03e-legacy-hidden-buttons.md) still applies when the email flag is present.

The [local delivery comparison](../../packages/parity/test/newsletter-preheader-delivery.test.ts) sends the mixed fixture to a loopback provider. It checks two submissions, one for a free subscriber and one for a complimentary subscriber. The unsubscribed control receives nothing. Each recipient gets the four shared links and their own fifth link. The tests compare HTML, text, preheaders and ten tracked redirects to the original attributed destinations. No real mail is sent.

## Web checks

- **[Edits and fresh reads](../../packages/parity/test/rich-card-api.test.ts).** Each saved post and page retains the original Lexical fields. On the hidden variants both Admin and keyed reads return null HTML and excerpt and omit plaintext. Public variants retain the new label and destination. Keyed HTML adds publication attribution. Text projections omit HTML. Both custom excerpt projections return the saved custom value. Repeated visits lose the old link, with local Worker cache hits before and after each edit.
- **[Draft and live article](../../packages/parity/test/web-button-visibility.test.ts).** Place two buttons with the same paid segment between paragraphs. Show **Turquoise timetable** on the web and hide **Coral invitation**. Check the guest, free and paid draft bodies and live requests by a guest and two free members. Grant and revoke complimentary access for one member. The second remains free. Only the timetable appears in the raw body and DOM throughout.
- **Public output.** Live Article, Open Graph and Twitter descriptions retain the timetable label and paragraph breaks. The listing, search and projected browse show its label without either URL. RSS and the keyed slug include its attributed link. Repeated public requests and keyed post reads with the changing member's cookie agree.
- **Refused edits.** After each of the eight edits, the Worker refuses a missing email object on a restricted current setting, an unknown web segment, an unknown legacy segment and string values for each of the two boolean flags. The 40 responses return 422 and preserve the saved document, revision, publication status, HTML and derived text. These are Worker safeguards. The unit tests also cover malformed and mixed settings and check the decoded link even on a hidden button.

## Review and limits

Independent code review confirmed the narrow schema change and the scope of the newsletter default. The tests cover top-level Admin API writes. They do not establish behavior for buttons missing the web flag, unknown or mixed formats, editor insertion, nested cards, gift access or hosted caches.

Independent visual review covered all seven pairs of 1280 × 192 article crops in `packages/parity/test-results/web-button-omitted-email/`. Placement, spacing and legibility matched. The Worker lettering looked slightly heavier, consistent with G05f. The crops exclude mobile, the surrounding page, focus and navigation.

Ghost includes sharing metadata in the three UUID previews. The Worker omits it. The [earlier search disclosure](G03e-web-buttons.md#open-differences) concerns labels inside audience markers. Hidden buttons here leave no web marker. G06b and G12b retain the earlier differences. No exception was approved.

## Verification

On each target all nine new comparisons detected deliberate changes to disposable results. Four cases restored the old label in a projected page response. The article case duplicated a label in the browse excerpt. The preview cases changed the paid preheader of an unrestricted post, removed a shared link from the unfiltered view and replaced a title preheader. The delivery case removed a shared link from the free preheader and added the free-only label to the complimentary preheader.

The [content audit](../audit/content.mjs) matched on all 25 rows, including the existing and missing offers, listing limits, paragraph and heading drafts, archive pages and private setting readback. The [audit assignments](../audit/remediation.mjs) add three Koenig and ten Ghost operations to the [manifest](../manifest.json). Both groups remain in progress. The release audit retains 37 original scenarios with 359 operations in 66 files. Remediation covers 339 operations and 65 additional comparison files.

After restoration, Ghost and the Worker both passed the same 67 tests in 20 files. The [provider recovery test](../../packages/parity/test/newsletter-delivery.test.ts) also passed on the Worker and skipped Ghost. The reference pin, smoke check and shutdown, frozen install, build, typecheck, lint, formatting, 109 Worker tests, 178 D1 tests, 147 migration tests, inventory and manifest regeneration and verification passed. Vite warned about bundle sizes.

## Reproduce

Use the [pinned reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [isolated mail provider](../../packages/parity/README.md#compare-newsletter-delivery). Run from the repository root. The first comparison selects the nine new cases. The changed run should fail those nine tests on each target. Continue with the unmodified fixtures. The files can also run in separate invocations.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'omitted email' --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'omitted email' --mode changed --testTimeout=420000 --reporter=verbose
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
