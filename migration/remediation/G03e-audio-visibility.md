# G03e and G06b · Audio card audiences

25 December 2026 · [#99](https://github.com/lukonik/ghostflare/issues/99) · [Editing and conversion](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

A publisher can reserve the player on a public article for paid readers and send the recording to all subscribers. **The newsletter links directly to the recording.** A free subscriber following a link to the article would see only the surrounding paragraphs. A player that anyone can see still links back to the article.

The audience setting controls where the player appears. Anyone with the upload URL can still fetch the recording, after revocation.

## Scope and decision

[Stories 7, 8, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) require editable recordings, reader access and separate newsletter audiences. This comparison extends [public audio](G03b-audio.md) to top-level local Lexical cards with complete web and email settings.

- Ghost 6.85.0 declares [AudioNode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/audio/AudioNode.ts#L5-L20) with visibility and treats the source as a URL. [renderAudioNode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/audio/audio-renderer.ts#L22-L38) omits blank sources and applies the [audience rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L192-L253) to the entire player or email table.
- The [pinned tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/nodes/audio.test.ts#L215-L248) include paid access and a player hidden only from guests. In both cases [getEmailMediaHref](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L99-L117) chooses the recording for all five [email links](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/audio/audio-renderer.ts#L186-L222). The email segment selects who sees them.
- Ghost applies [reader access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L207) before the [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L127) derives public fields. The Worker [validates the audio and artwork](../../apps/worker/src/posts/media-cards.ts) before applying the [web gate](../../apps/worker/src/posts/lexical.ts). The [reader filter](../../packages/database/src/web-cards.ts) runs after post access.

## Post and page edits

The [Admin comparison](../../packages/parity/test/rich-card-api.test.ts) published a post and a page containing only the [three-second WAV and uploaded artwork](../../packages/parity/web-audio.ts). After repeated public and keyed reads, staff changed only the card's visibility.

```json
{
  "web": { "nonMember": false, "memberSegment": "status:-free" },
  "email": { "memberSegment": "status:free,status:-free" }
}
```

Ghost returned 200 for both edits and 201 for each of the three new drafts in the reader and newsletter checks. The [previous Worker](https://github.com/lukonik/ghostflare/blob/338359eaf8016c7c78871211d4f80239d43880d2/apps/worker/src/posts/lexical.ts#L217-L231) returned 422 on all five requests. Two [unit tests](../../apps/worker/test/newsletter.test.ts) failed on the guest flag and web segment. Audio now accepts the same current audience settings as files. This lets the existing renderer choose the destination and the reader filter select the player.

| Operation | Ghost and corrected Worker |
| --- | --- |
| Publish and read the unrestricted recording | The player included the original WAV, artwork, title, duration and controls. The text included the title followed by `0:00/31×` from the player. |
| Restrict and reopen | Both audience objects survived. The paid markers enclosed all the original player HTML, including each site's own SVGs. Plaintext and excerpt retained one newline on either side of the player text. |
| Revisit the same permalink, keyed slug and text projection | The article stayed public. The title of the clip, artwork, recording URL and markers were absent. The keyed response retained access and two line breaks in HTML and text. The text projection omitted HTML. Repeated Worker reads reported cache hits before and after the edit. |

The Worker rejected five follow-up edits on each resource with 422. Two supplied incomplete or unknown audience settings. Three hid the card from every web viewer and supplied an invalid recording URL, invalid artwork URL or negative duration. After each refusal, the revision, publication status, Lexical, HTML, plaintext and excerpt were unchanged. These are Worker safeguards. The unit tests also check the hidden card with valid media and invalid artwork on a blank source.

## Reader access and playback

The [reader comparison](../../packages/parity/test/web-button-visibility.test.ts) put the same player between public paragraphs. Only the paid draft simulation and the live reader with a complimentary grant could play it. Guest and free draft simulations, the guest on the live article, the second free member and the first reader before and after the grant saw only the paragraphs. A guest with the WAV URL could still retrieve the original bytes during and after the grant.

The [player check](../../packages/parity/web-audio.ts) verifies decoded artwork, the recording URL, a three-second duration, actual playback beyond 0.15 seconds and a pause before the end without a media error. Ghost and the live Worker article use [Source controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/js/audio.js#L93-L168). The [Worker draft](../../apps/worker/src/source/index.ts) keeps scripts disabled and exposes native controls, as in [#26](../sessions/phase-7.md#batch-9--downloadable-files-and-embedded-media). The first comparison waited for a hidden duration label to change from `3` to `0:03` in the draft. The corrected comparison checks which player is visible and uses Space on the focused native control or the visible Play and Pause buttons. One Ghost run exceeded the original one-second poll for playback. It passed with the same playback assertions and an eight-second allowance.

Both sites agreed on live Open Graph, Twitter and Article descriptions. The listing, RSS and keyed slug and browse reads omitted the recording and its details. Keyed article projections stayed anonymous with the changing member's cookie. The search index and draft metadata differ as described below.

## Newsletter links

The [newsletter fixture](../../packages/parity/newsletter-audio.ts) uploads five distinct WAV paths. The [preview comparison](../../packages/parity/test/newsletter-preheaders.test.ts) reads each draft audience. The [delivery comparison](../../packages/parity/test/newsletter-preheader-delivery.test.ts) publishes a separate edition to an isolated receiver with a free subscriber, a complimentary subscriber and an unsubscribed control.

| Recording | Web audience | Email audience | Free | Paid or complimentary | Unfiltered preview |
| --- | --- | --- | --- | --- | --- |
| Beacon | Paid | All members | Recording | Recording | Recording |
| Whistle | Members | Free | Recording | Hidden | Hidden |
| Bell | Free | Paid | Hidden | Recording | Hidden |
| Siren | Everyone | All members | Article | Article | Article |
| Chime | Paid | Nobody | Hidden | Hidden | Hidden |

These five cards omit artwork. Each has links on the thumbnail placeholder, overlay, title, play button and duration. Both sites returned 15 links in each segmented preview and ten in the unfiltered preview. Siren led to the draft preview before publication and the article after publication. Both local submissions contained 15 tracked links. All 30 redirects returned 302 with the expected destination, newsletter reference, post ID and attribution type. The preheader retained the first 500 characters of selected text with the original links. Delivered plaintext used the tracked links. Neither format included excluded recordings. The unsubscribed member received nothing.

## Review and limits

Independent code review checked 32 complete settings in memory by combining the guest flag with four web segments and four email segments. All 96 web projections and 96 email renders matched the pinned rules. In one additional document with all 32 cards, the guest, free and paid views each showed 16 players. Free, paid and unfiltered email showed 16, 16 and eight cards in order. The five links on each visible card used the expected destination. The paired live tests covered the smaller set above. Review corrected a comment that described every email link as an article link and clarified that the provider receives links.

Independent visual review compared seven pairs of published desktop article crops. Only the complimentary view showed the card. The visible crops were 1280 × 255, with aligned 80px artwork, title, controls and paragraphs. Playback was paused at 0:00 of 0:03 on both. The six other pairs were 1280 × 83. These captures exclude the full page, mobile layouts, navigation, focus and draft preview appearance.

- **G06b and G12b.** Ghost's [public search index](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index-public.js#L15-L39) included the restricted title and player text in the excerpt. Neither URL appeared. The [Worker](../../packages/database/src/index.ts) withheld the text. The [decision on restricted search text](G03e-web-buttons.md#open-differences) remains open.
- **G06b and G05f.** Ghost included draft sharing descriptions for all three audiences. The Worker omitted structured sharing metadata. The native draft controls differ from Ghost's player. Desktop article lettering is slightly heavier on the Worker and the speaker glyph differs. The Worker adds accessible labels to the seek and volume sliders. The markup check asserts those labels separately and omits the five SVG drawings from cross-site comparison.
- **G03e.** Legacy and incomplete settings, nested cards, insertion controls, other media, gifts and hosted caching remain separate. No exception was approved.

## Verification

Both sites detected deliberately altered observations. The post and page checks inserted player text in the projected excerpt. The reader check inserted the title in the browse excerpt. The free newsletter preview substituted the draft URL for Beacon's play link. The paid delivery check substituted the article URL for the two restricted duration redirects. All substitutions affected only the observed results.

Across 25 comparison files, Ghost and the Worker each passed all 98 shared cases. The Worker also passed the two cases for video paste cancellation and newsletter delivery recovery that Ghost skips. The mail tests used isolated receivers. No real mail was sent.

All 25 observations from the content probe agreed. Across 13 Content paths, GET and HEAD returned 200 except for the absent offer, which returned 404. OPTIONS returned 204 throughout and all three methods allowed a wildcard origin. The three requests with a limit of 101 returned 200. Both draft creates returned 201. The homepage, second page, tag archive and second author page returned 200 in the same post order. Page 999 returned 404 with no posts. Updating privacy returned 200 and rereading it returned true.

The reference smoke check, frozen install, build, typecheck, lint and formatting passed. Vite warned about large chunks. The Worker passed 118 tests, D1 passed 178 and all 159 migration checks passed. Inventory and manifest regeneration accounted for 10,202 paths in 69 groups. The release audit retained the original 37 scenarios, 359 operations, 66 comparison files and 95 proposals. The separate remediation checks cover 421 operations and 65 additional comparison files.

## Reproduce

Follow the [workspace instructions](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and [isolated newsletter setup](../../packages/parity/README.md#compare-newsletter-delivery). Run from the repository root. Expect the five changed cases to fail on each target. Normal runs use unmodified observations. Each group can also run one file at a time. Desktop article crops stay in the ignored `packages/parity/test-results/web-audio/` directory.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
node reference/smoke.mjs
docker compose -f reference/compose.yaml down
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts -t 'paid-only audio|audio newsletter' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-cards.test.ts test/newsletter-delivery.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-audio-editor.test.ts test/media-api.test.ts test/media-cards.test.ts test/rich-cards.test.ts test/restricted.test.ts test/preview-dividers.test.ts test/content-search-index.test.ts test/media-recovery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/page-relations.test.ts test/mobiledoc-files.test.ts test/mobiledoc-video.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```
