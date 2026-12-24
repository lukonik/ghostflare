# G03e and G06b · File card audiences

25 December 2026 · [#98](https://github.com/lukonik/ghostflare/issues/98) · [Card visibility](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

A publisher can put a download on a public article for paid readers and send it to free newsletter subscribers. **The free newsletter links directly to the file.** A link back to the article would take free readers to a page without the download. If the card is public on the web, its newsletter links still lead to the article.

The web setting governs where the card appears. A reader who already has the upload URL can fetch the bytes even after losing access to the card.

## Scope and decision

[Stories 7, 8, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) require editable cards, reader access, separate newsletter audiences and Source presentation. This extends the [public file comparison](G03b-files.md) to top-level Lexical files with both audience objects present.

- Ghost 6.85.0 retains [file visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/file/FileNode.ts#L6-L36). The [file renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/file/file-renderer.ts#L19-L82) omits a blank source and applies visibility to the entire download or email table. The [file tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/nodes/file.test.ts#L260-L334) cover both link choices and the surrounding web markers.
- [getEmailMediaHref](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L99-L117) selects the file if the web setting excludes guests or any member segment. The [email segment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L192-L248) determines which recipients see it. [EmailRenderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259) uses the filtered email for the preheader in this fixture.
- [Reader access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L207) applies the guest flag or the member segment. The [post serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L121) derives public text after filtering.

## Post and page edits

The [Admin comparison](../../packages/parity/test/rich-card-api.test.ts) first published a post and a page containing only a [24-byte local timetable](../../packages/parity/web-files.ts). Repeated public and keyed reads showed the full file. The edit changed only its visibility.

```json
{
  "web": { "nonMember": false, "memberSegment": "status:-free" },
  "email": { "memberSegment": "status:free" }
}
```

Ghost accepted the two edits with 200 and three separate draft creates with 201. The [previous Worker](https://github.com/lukonik/ghostflare/blob/725a4506d24b2f69bf71cfee0d5b282e0a762c5b/apps/worker/src/posts/lexical.ts#L212-L223) returned 422 on all five. The [unit check](../../apps/worker/test/newsletter.test.ts) failed on the web flag and segment. The [Lexical renderer](../../apps/worker/src/posts/lexical.ts) now accepts complete restricted settings for files, chooses the email destination and applies the web gate after [asset validation](../../apps/worker/src/posts/media-cards.ts). A blank source leaves no marker. The original Lexical remains editable.

| Operation | Ghost and corrected Worker |
| --- | --- |
| Read the published revision after the edit | Both audience objects survive. The original HTML, including the entire icon and link, sits between the paid markers. Plaintext and excerpt retain the title, caption, filename, size and icon title with one newline on either side. |
| Repeat the article, keyed slug and text-only projection | The article remains public. No file details, URL or markers appear. Keyed access stays true. HTML, plaintext and excerpt retain two line breaks. The text-only response omits HTML. Repeated Worker reads reported cache hits before and after the edit. |
| Compare web icons | The SVG drawing commands differ. The comparison checks the accessible title and surrounding markup on each site, then requires each original SVG to survive its own edit. |

On the Worker four invalid edits per resource returned 422 and a validation error. The cases omitted the required email setting, used an unknown web segment, or hid a card with an invalid file URL or a negative size from all web readers. After each refusal the timestamp, published status, document, HTML, plaintext and excerpt remained unchanged. These refusals are Worker safeguards.

## Reader access

The [reader comparison](../../packages/parity/test/web-button-visibility.test.ts) placed the timetable between two public paragraphs. The paid draft simulation showed the whole file. The guest and free simulations omitted it. On the published article, only the first reader saw the download, and only while holding a complimentary grant. The second free member and the guest never saw it. Both the paid simulation and the complimentary reader downloaded the original name and bytes. A guest with the known URL could fetch the same bytes during and after the grant.

Both publications agreed on file visibility in the raw article and rendered DOM, visible file details, live Open Graph, Twitter and Article descriptions, listing, RSS and keyed slug and browse responses. The [web filter](../../packages/database/src/web-cards.ts) runs after post access. Keyed article reads remained anonymous with the changing member’s cookie. Search and draft sharing metadata are separate below.

## Download icon

Independent visual review found a darker tile on the Worker after a complimentary reader clicked the download. The [pinned file styles](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/css/file.css#L10-L31) transition the link as well as the [background behind the icon](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/css/file.css#L94-L110). The [computed styles](../../packages/parity/web-files.ts) exposed two separate differences in the paid draft and the complimentary reader view.

- The tile changed immediately on the Worker. Ghost fades the background from 6% to 8% of `#222` over 350 ms with `ease-in-out`.
- Matching the tile alone still left the card darker. Ghost’s link faded from full opacity to 80%. The Worker forced the link to stay opaque and transitioned only its border. The [file style](../../apps/worker/src/source/media.css) now allows the [Source hover rule](../../apps/worker/src/source/screen.css) to apply and matches the transition on both layers.

The browser rounded the tile color to the expected value while the link was still at 83.398% or 80.8168% opacity in two runs. The check now waits for both layers to finish before downloading and taking the article capture.

## Newsletter selection and links

The [newsletter fixture](../../packages/parity/newsletter-files.ts) uses four uploads. The [preview comparison](../../packages/parity/test/newsletter-preheaders.test.ts) checks free, paid and unfiltered views. The [delivery comparison](../../packages/parity/test/newsletter-preheader-delivery.test.ts) uses a free subscriber, a complimentary subscriber and an unsubscribed control on an isolated local provider.

| File | Web | Newsletter | Free | Paid or complimentary | Unfiltered preview |
| --- | --- | --- | --- | --- | --- |
| Bay | Paid | Free | File | Hidden | Hidden |
| Cape | Free | Paid | Hidden | File | Hidden |
| Pier | Everyone | Everyone | Article | Article | Article |
| Cove | Paid | Nobody | Hidden | Hidden | Hidden |

Each visible file has four links on the title, caption, metadata and icon. Both sites returned eight links in each segmented preview and four in the unfiltered preview. Pier led to the draft preview before publication and the published article in delivered mail. All 16 delivery redirects returned 302 with the expected destination, newsletter reference, post ID and attribution type. Each preheader used the original links and the first 500 characters of the selected text. Delivered plaintext used the tracking links. No excluded file details appeared in either format. The unsubscribed member received nothing.

## Review and limits

Independent code review checked a public article with one file in memory. The probe combined both guest flags with four segments on each channel (nobody, free, paid or all members). For each of the 32 settings it projected the article for a guest, free member and paid member, then rendered free, paid and unfiltered email previews. The 96 web projections and 96 email renders matched the pinned segment rules and the four links followed `getEmailMediaHref`. Live comparisons used the smaller set above. Additional unit assertions isolate guest exclusion and member segment exclusion. Either restriction changes the newsletter destination.

Independent visual review covered seven pairs of desktop article crops at 1280px. The complimentary view showed the card and the other six views omitted it. The crops were 254px and 83px high respectively. Placement and paragraph spacing matched. The hovered tile previously measured RGB (241, 241, 241) on Ghost and (237, 237, 237) on the Worker at (910, 90). After both corrections the samples matched there and at (950, 100). Slightly heavier article lettering remains under G05f. The crops do not cover the full page, mobile layouts, keyboard focus or navigation.

- **G06b and G12b.** Ghost’s [public search index](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index-public.js#L15-L39) returned the restricted title, caption, filename, size and icon name in the excerpt, without the download path. The [Worker](../../packages/database/src/index.ts) omitted those details. The test checks both outcomes with and without the changing reader’s cookie. Matching Ghost would expose paid file details in public search. The [existing decision](G03e-web-buttons.md#open-differences) remains open.
- **G06b.** The draft simulations on Ghost carried descriptions for each viewer. The Worker omitted the structured sharing metadata. The live descriptions matched. No exception was approved.
- **G03e.** Other card families, legacy and incomplete settings, nested cards, insertion controls, gift access and hosted caching remain separate.

## Verification

Both targets detected deliberately changed observations in all five new comparisons. The post and page checks caught restricted text in the projected excerpt. The reader check caught the filename added to the browse excerpt and a zero-duration tile fade. The newsletter checks caught the draft URL substituted for the first free preview link and the article URL substituted for all four free download redirect destinations. These changes affected only the values checked by the tests.

With the original observations restored, 93 shared cases in 25 files passed on both targets. The Worker also passed its delivery recovery case. The Ghost tier divider scenario reported a failed sign-in during the grouped run and passed unchanged in isolation. After correcting the timing check the paid file scenario passed on both targets and all 16 Worker reader cases passed together.

All 25 [audit observations](../audit/content.mjs) agreed. The 13 Content paths matched for GET, HEAD and OPTIONS, including wildcard origins and the missing offer. All three limit checks returned 200. Both drafts returned 201. The five archive responses matched in status and order. The privacy update returned 200 and the subsequent read returned true.

## Reproduce

From the repository root, follow the [workspace setup](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and [local delivery instructions](../../packages/parity/README.md#compare-newsletter-delivery). Expect five failing comparisons on each publication with `--mode changed`. Use normal responses for the rest. The groups may also run one file at a time.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
node reference/smoke.mjs
docker compose -f reference/compose.yaml down
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts -t 'paid-only file|file newsletter' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-cards.test.ts test/newsletter-delivery.test.ts test/mobiledoc-files.test.ts test/mobiledoc-files-editor.test.ts test/media-api.test.ts test/file-card-layout.test.ts test/media-cards.test.ts test/rich-cards.test.ts test/restricted.test.ts test/preview-dividers.test.ts test/content-search-index.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/page-relations.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-video.test.ts --testTimeout=420000 --reporter=verbose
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
