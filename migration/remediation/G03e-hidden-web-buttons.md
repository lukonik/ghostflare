# G03e and G06b · Newsletter buttons hidden from every web reader

24 December 2026 · [#90](https://github.com/lukonik/ghostflare/issues/90) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**The Admin API now accepts a top-level newsletter button with no web audience.** The editable document retains the label, destination and both audience settings. The button adds no markup or extra line breaks between the surrounding paragraphs.

## Decision and source

[Stories 7, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require preserving the editable card, its separate audiences and the resulting API responses.

The [Koenig test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L178-L180) identifies `nonMember: false` and `memberSegment: ""` as hidden on the web. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) calls [renderWithVisibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L212-L256), which produces empty web output for this combination. The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823-L861) derives plaintext from that HTML. The [newsletter renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L617-L635) selects buttons by the email segment. With no saved web text and no custom excerpt, the [preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1257) uses the title followed by a space, an en dash and another space.

## Reproduction and fix

Make a public button the sole content of a post or page. Read it twice, then edit the same Lexical button to include this visibility object.

```json
{
  "web": { "nonMember": false, "memberSegment": "" },
  "email": { "memberSegment": "status:free,status:-free" }
}
```

Ghost 6.85.0 accepted the post edit with 200 and three separate draft creates with 201. The [Worker at d9bae66](https://github.com/lukonik/ghostflare/blob/d9bae66ee3253363e396f5022d7708f4a949c8f0/apps/worker/src/posts/lexical.ts#L65-L90) returned 422 on all four requests. The failed post edit stopped the original comparison before the page. The new [Worker test](../../apps/worker/test/newsletter.test.ts) failed when parsing the same web audience.

The [Worker renderer](../../apps/worker/src/posts/lexical.ts) now accepts the empty member segment with guest access disabled on top-level buttons with an explicit email segment. It validates both forms of the URL before omitting the web output. Newsletter rendering still uses the original Lexical node. Buttons available to some web readers retain the existing audience markers.

## Paired results

| Check | Ghost and Worker observations |
| --- | --- |
| [Edit a published post and page](../../packages/parity/test/rich-card-api.test.ts) | Each edit returned 200. Both the response and a new Admin read preserved the complete document. HTML and excerpt were null. The plaintext field was absent. The previously visible label and URL disappeared on repeated requests to the same public address. The second local Worker reported cache hits on the repeated reads before and after each edit. |
| Keyed post and page reads | Access remained true. HTML and excerpt were null and plaintext was absent. The text projection omitted HTML and plaintext. After saving a custom excerpt, both the excerpt-only projection and the projection including the custom field returned the saved summary. |
| [Publish a separate article with a button between paragraphs](../../packages/parity/test/web-button-visibility.test.ts) | The saved draft and published article retained the node. Web HTML contained two adjacent paragraphs with no marker. Exactly two line breaks separated them in staff text, excerpts and live descriptions. The anonymous, free and paid UUID preview bodies all showed both paragraphs without the button. |
| Grant and revoke complimentary access for one of two signed-in free readers | Neither member nor the guest saw the link at any point. Raw HTML, the DOM, live Open Graph and Article descriptions, RSS and repeated listing reads contained no label or destination. Keyed slug, browse and search reads agreed with and without the member cookie. |
| [Preview two buttons](../../packages/parity/test/newsletter-button-visibility.test.ts) | Only the opening paragraph contributed web text. The free preview showed **Reserve a berth**, the paid preview showed **Visit the quay** and the unfiltered preview showed neither. The email note remained in all three. The link, preheader and plaintext followed the preview audience. |
| Preview a button as the entire post | A combined email segment included the link in all three previews. An empty email segment omitted it from all three. All six preheaders used the title fallback, including when the link was visible in the message. |
| [Submit the two buttons to a local mail provider](../../packages/parity/test/newsletter-preheader-delivery.test.ts) | Exactly two submissions were accepted. The free subscriber received the berth link and the complimentary subscriber received the quay link. Neither message contained the other button. Each message used the same tracked URL in HTML and plaintext. One request per recipient returned 302 to the expected destination with the site hostname in `ref`. The unsubscribed control received nothing. No real mail was sent. |

The [two-button fixtures](../../packages/parity/newsletter-buttons.ts) use the same labels and destinations with different opening text and email notes for preview and delivery. The reader comparison uses a separate timetable button. The sole-button newsletter case covers previews only.

## Open differences

- **G03e.** Four Worker refusals, for a missing email object and an unknown web segment on both posts and pages, returned 422 and preserved the published revision, document and derived fields. The Worker unit test also requires validation of the decoded newsletter URL. These are Worker controls. Comparisons of [legacy flags](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L243-L314), partial settings, editor insertion, nested cards and other card types remain open.
- **G06b and G12b.** Both search indexes omitted the button when the saved web body had no marker. The [earlier disclosure](G03e-web-buttons.md#open-differences) concerns a label present inside a saved marker. That decision remains open. Ghost included sharing descriptions on UUID previews while the Worker omitted them. Gift access and hosted caches remain unverified.
- **G05f.** Independent visual review found matching paragraph placement, spacing and button omission in all seven pairs under `packages/parity/test-results/web-button-hidden/`. Worker lettering looked slightly heavier. These 1280 × 83 desktop article crops do not establish mobile or full-page layout, focus or navigation.

No exception was approved.

## Independent review and verification

Independent code review found no blocking issue in the rendering order, validation, projections or assignment of 13 operations to the two manifest groups. Evidence review clarified the Admin API scope and the number of redirect checks. Both groups remain in progress.

Each publication caught five deliberate changes. We added a plaintext field to a projected page, put the hidden label in a browse excerpt, added a link to the unfiltered preview, inserted the wrong subscriber’s label in a delivery preheader and replaced the title fallback with a link. The last check ran separately on both publications.

After restoration, all 46 shared comparisons across 20 files passed on both publications. The Worker also passed the [provider recovery test](../../packages/parity/test/newsletter-delivery.test.ts) that skips Ghost. The controls covered earlier button audiences, repeated dividers, access changes, withdrawal, metadata, search, pages, legacy links and an unchanged Content API client.

All 25 [content audit observations](../audit/content.mjs) agreed, including the absent offer, three listing caps, both draft writes, five archive reads and the private setting readback. The pin, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 103 Worker tests, 178 D1 tests and 141 migration tests passed. Vite warned about chunk size. The inventory, manifest regeneration and release audit retained all 95 proposals and the 37 original scenarios covering 359 operations across 66 files. Remediation adds 302 operations and 65 comparison files. This batch reused four of those files.

## Reproduce

Follow the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [local delivery](../../packages/parity/README.md#compare-newsletter-delivery) instructions. Run from the repository root. The changed runs intentionally alter copies of results. Rerun without that flag to restore the comparisons.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'hidden web' --mode changed --testTimeout=420000 --reporter=verbose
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
