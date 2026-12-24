# G03e and G06b · Video card audiences

25 December 2026 · [#100](https://github.com/lukonik/ghostflare/issues/100) · [Editing and conversion](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

A publisher can show a video only to guests or only to readers with paid access on the site and still send it to every subscriber. **A newsletter's play button links directly to the video when any web audience is excluded.** The caption keeps its own link. For a video everyone can see on the site, the play button opens the draft preview or published article.

The restriction controls the card on the page. Anyone who already has the upload URL can retrieve the video, even after a membership grant ends.

## Scope and decision

[Stories 7, 8, 10, 12, 13, 15, 16, 18, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) require editable cards, accurate previews and separate audience choices. This work extends [public video](G03b-video.md) to complete current settings on top-level local Lexical video cards.

- Ghost 6.85.0 stores [VideoNode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/video/VideoNode.ts#L6-L54) with visibility, the clip, two poster fields and an HTML caption. The [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/video/video-renderer.ts#L46-L93) applies the audience to the entire figure.
- The [pinned tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/nodes/video.test.ts#L325-L365) cover both public and guest-only video links. [getEmailMediaHref](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L99-L117) chooses the destination for the [linked poster](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/video/video-renderer.ts#L137-L187). The [visibility rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L192-L253) select the newsletter audience separately.
- Ghost [checks reader access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/content-gating.js#L180-L207) before [recomputing public text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L82-L127). The Worker [validates the video and posters](../../apps/worker/src/posts/media-cards.ts) before [wrapping or omitting the figure](../../apps/worker/src/posts/lexical.ts). The [reader filter](../../packages/database/src/web-cards.ts) runs after post access.

## Edits and readback

In a first paired check, staff uploaded the local MP4 with a poster and created a public video draft, then two more drafts with these settings.

```json
[
  {
    "web": { "nonMember": true, "memberSegment": "" },
    "email": { "memberSegment": "status:free,status:-free" }
  },
  {
    "web": { "nonMember": false, "memberSegment": "status:-free" },
    "email": { "memberSegment": "status:free,status:-free" }
  }
]
```

Both publications returned 201 for the public draft. Ghost returned 201 for each restricted draft and linked to the clip in free, paid and unfiltered previews. The [original Worker](https://github.com/lukonik/ghostflare/blob/714aadb2ff1e06b67bac665f0e0cf3ba6e47b2fb/apps/worker/src/posts/lexical.ts#L217-L231) refused both with 422. It also returned 422 for the two edits and three draft creates in the five permanent comparisons. Two [unit tests](../../apps/worker/test/newsletter.test.ts) failed on the guest flag or member segment. Video now accepts the same complete web audiences as audio and files.

The [Admin comparison](../../packages/parity/test/rich-card-api.test.ts) used an unrestricted video as the entire body of a published post and page, then changed only its visibility to the second setting above.

| Action | Ghost and corrected Worker |
| --- | --- |
| Publish and revisit | Both 201 responses, permalinks and keyed article reads included the web player, original clip, poster paths and emphasized caption. Text included player labels and omitted the caption. |
| Restrict and reopen | Both edits returned 200. Lexical retained the settings and media fields. The paid markers enclosed the original figure. Staff reads preserved the revision, status, HTML, plaintext and excerpt. |
| Revisit the same URLs and text projection | The article remained public. The player, caption, URLs and audience markers disappeared. The keyed article retained access and two line breaks in HTML and text. The projected response omitted HTML. Repeated Worker requests reported cache hits before and after the edits. |

The Worker rejected six edits on each resource with 422. Two supplied an incomplete setting or unknown web segment. Four hid the card on the web and supplied an invalid source, original poster, custom poster or caption link. A fresh read after each refusal matched the last saved revision and content. These are Worker safeguards. A unit test also verifies invalid custom artwork and caption on a blank source.

## Player text

The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L830-L862) saves text derived from the rendered HTML. After the schema change, a restricted video between paragraphs already matched, but a standalone player began with 26 line breaks on the Worker and 24 on Ghost. Two adjacent restricted players had 43 breaks between them on the Worker and 41 on Ghost. Independent review reproduced the extra paragraph separator. The [text renderer](../../apps/worker/src/posts/plaintext.ts) now processes a web video in the same run as its marker newlines and neighboring cards. Newsletter text still comes from the linked poster and caption.

A disposable Admin probe used a three-second video, a paid-only copy, a paid button labeled Quay and a paragraph containing “Pier.” It compared the saved plaintext for 15 arrangements, including the video alone, at either end, between paragraphs, beside another player and next to the button in each order. Two matched after only the schema change. All 15 matched after the text fix. The [regression test](../../apps/worker/test/newsletter.test.ts) failed before the text correction and now checks those boundaries with a longer duration.

The reviewer flagged a change to public cards too. A second probe compared 35 more arrangements with distinct draft titles, including a public button, callout, audio or file on either side of a public or restricted player, an image or divider between two players, and mixed runs with paragraphs. All 35 matched. These probes used a local MP4 and synthetic paths for companion assets. They measured text, without requesting those assets.

## Reader access

The [reader comparison](../../packages/parity/test/web-button-visibility.test.ts) places a paid-only video between two public paragraphs. The guest and free draft simulations saw the paragraphs. The paid simulation also saw the player. On the live article both members started free. Only the first member gained the player after a complimentary grant. The second remained free throughout. Revocation hid the player again. Anonymous reads stayed restricted, while the known URL returned the original bytes during and after the grant.

The [playback check](../../packages/parity/web-video.ts) verifies the caption and emphasis, two distinct poster URLs, custom CSS background, clip source, 160 × 90 dimensions, playback beyond 0.15 seconds and pause before the end without a media error. The posters use the same PNG. Ghost and the live Worker article expose [Source controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/js/video.js#L41-L159). The [Worker draft](../../apps/worker/src/source/index.ts) uses native controls with scripts disabled.

Live Open Graph, Twitter and Article descriptions matched each reader's text. The homepage, RSS and keyed article responses omitted the restricted player, clip, posters and caption. Keyed article and browse projections remained anonymous even with the changing member's cookie.

## Newsletter links

The [six-video fixture](../../packages/parity/newsletter-video.ts) gives each clip its own URL, thumbnail and linked caption. The [preview comparison](../../packages/parity/test/newsletter-preheaders.test.ts) uses a draft. The [delivery comparison](../../packages/parity/test/newsletter-preheader-delivery.test.ts) publishes a separate edition to a local receiver. The guest article included Channel and Ferry, with both posters and caption links. The other four videos were absent.

| Video | Web audience | Email audience | Free | Paid or complimentary | Unfiltered preview |
| --- | --- | --- | --- | --- | --- |
| Channel | Guests | All members | Clip | Clip | Clip |
| Crossing | Paid | All members | Clip | Clip | Clip |
| Quay | Paid | Free | Clip | Hidden | Hidden |
| Island | Free | Paid | Hidden | Clip | Hidden |
| Ferry | Everyone | All members | Article | Article | Article |
| Jetty | Paid | Nobody | Hidden | Hidden | Hidden |

Each segmented preview and delivery contained four videos. The unfiltered preview contained three. Ferry opened the draft before publication and the article after publication. Each submitted message contained four tracked play links and four tracked caption links. All 16 returned 302 with the expected destination, newsletter reference, post ID and attribution type. Each preheader used the first 500 characters of selected text with the original links. Delivered plaintext used the tracked links. Excluded cards stayed out of both formats. The unsubscribed member received nothing.

## Review and limits

Independent code review exercised the guest flag, four web segments and four email segments in all 32 combinations, separately and together. Across 99 web projections, 99 email previews and 66 tracked renders, selection and destinations matched the pinned rules. With all 32 cards together, each web viewer saw 16 players. Free, paid and unfiltered previews contained 16, 16 and eight respectively. The in-memory checks included both HTML and VML preview links. Outlook and real inbox rendering remain untested.

Independent visual review compared seven paired desktop article crops after the playback check. Only the complimentary member saw the player. Both 1280 × 591 crops showed the paused player at 0:00 of 0:02 with similar frame, ferry image, controls, italic caption and paragraph placement. The ferry appears slightly farther along in one frame. The six other pairs measured 1280 × 83 and were identical within each site. The saved card duration is three seconds. The live controls show the whole seconds reported by the browser.

- **G06b and G12b.** The [Ghost search index](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/search-index-public.js#L15-L39) included hidden player text and duration with and without the changing reader's cookie. The Worker omitted them. Neither site included the video URL, poster URLs or caption there. Keep the [restricted search decision](G03e-web-buttons.md#open-differences) open.
- **G06b and G05f.** Ghost shared filtered descriptions for all three draft audiences. Worker drafts omitted structured metadata. Native preview controls differ from Ghost. Worker article and control lettering appeared slightly heavier. The comparison checks the Worker's slider labels separately and ignores five SVG drawings and template indentation inside the figure. The first Ghost run exposed that indentation. The corrected assertion preserves the outer line breaks. The screenshots exclude mobile, focus, navigation, full pages and draft presentation.
- **G03e.** Legacy and incomplete settings, nesting and editor insertion controls remain separate. Gift access and hosted cache invalidation also remain open. No exception was approved.

## Repeated draft titles

The second spacing probe initially reused one title. The Worker refused the 33rd draft, while Ghost continued. Using distinct titles isolated the video layouts. A separate [G12d](../audit/follow-ups.md#g12--api-and-routing) control sent 33 sequential Admin post creates as the owner on each site, each with title `Boarding time`, a single paragraph and no slug. Both returned 201 for suffixes 31 and 32. [Ghost](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/base/plugins/generate-slug.js#L28-L72) returned 201 with `boarding-time-33`. The [Worker](https://github.com/lukonik/ghostflare/blob/714aadb2ff1e06b67bac665f0e0cf3ba6e47b2fb/apps/worker/src/posts/admin.ts#L460-L467) returned 422 with “Choose another slug.” This limit also affects ordinary drafts. The slug logic is unchanged and remains a separate [Admin obligation](../gaps.md#g12).

## Verification

Both targets caught all five deliberate differences. The post and page comparisons inserted player text into the restricted projection. The reader comparison added the caption to a browse excerpt. The free preview substituted the draft URL for Channel's play link. The complimentary message substituted the article URL for Crossing's tracked destination. Only observed results changed.

Across 27 files both targets passed all 105 shared cases. The Worker also passed the two cases that Ghost skips for delivery recovery and video paste cancellation. The Ghost post file picker timed out once during concurrent runs and passed unchanged in isolation.

All 25 content observations agreed. Across 13 Content API paths GET and HEAD returned 200 except for the missing offer, which returned 404. OPTIONS returned 204 on all paths. All three methods allowed wildcard origins. All three limit-101 requests returned 200, both new drafts returned 201 and the uploaded home, second page, tag and second author page returned the same article order. Page 999 returned 404 and no posts. The privacy update returned 200 and rereading it returned true.

Pin, smoke, frozen install, build, typecheck, lint and formatting passed. Vite warned about large chunks. All 121 Worker, 178 D1 and 161 migration tests passed. Inventory and manifest checks accounted for 10,202 paths across 69 groups. The release audit preserved 37 original scenarios, 359 operations, 66 files and 95 proposals. The separate remediation index covers 435 operations and 65 additional comparison files.

## Reproduce

Follow the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [local delivery](../../packages/parity/README.md#compare-newsletter-delivery) instructions. Run from the repository root. The changed runs should fail all five selected cases. Repeat normally to restore the observations. The desktop captures remain in the ignored `packages/parity/test-results/web-video/` directory.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
node reference/smoke.mjs
docker compose -f reference/compose.yaml down
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts -t 'paid-only video|video newsletter' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-cards.test.ts test/newsletter-delivery.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-audio-editor.test.ts test/media-api.test.ts test/media-cards.test.ts test/rich-cards.test.ts test/restricted.test.ts test/preview-dividers.test.ts test/content-search-index.test.ts test/media-recovery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/content-client.test.ts test/pages-api.test.ts test/pages-source.test.ts test/related-posts.test.ts test/tier-access.test.ts test/cache.test.ts test/source-metadata.test.ts test/page-relations.test.ts test/mobiledoc-files.test.ts test/mobiledoc-video.test.ts test/mobiledoc-video-editor.test.ts test/media-selection.test.ts --testTimeout=420000 --reporter=verbose
done
# Isolated retry of the Ghost file picker
PARITY_WORKER=0 pnpm parity test/media-selection.test.ts --testTimeout=420000 --reporter=verbose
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
