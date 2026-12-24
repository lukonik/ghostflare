# G03b · Local video on direct Admin writes

24 December 2026 · [#79](https://github.com/lukonik/ghostflare/issues/79) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

An integration can submit a Mobiledoc video to a new publication. Staff must be able to edit the caption, reopen the draft and publish a playable clip. Free newsletter readers need the poster and a link to the article. [Stories 7–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require these outcomes. This comparison covers new unrestricted local video writes.

## How the card reaches each view

- Ghost's [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L774-L853) converts changed Mobiledoc. The [converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L435) copies the card payload. The [URL map](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/video/VideoNode.ts#L6-L19) covers the clip, both thumbnails and links inside the caption. The Worker [checks the revision](../../apps/worker/src/posts/admin.ts), [converts the sections](../../apps/worker/src/posts/lexical.ts) and [expands the URLs](../../apps/worker/src/posts/card-html.ts) for storage and rendering.
- The [web renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/video/video-renderer.ts#L38-L91) and [renderer tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/video-renderer.test.ts#L88-L125) distinguish the transparent poster from the background artwork. Both views prefer custom artwork. The [Worker](../../apps/worker/src/posts/media-cards.ts) validates both local posters and the caption even when a blank source omits the player. Defaults affect the rendering view. The saved JSON retains nulls and omitted fields.
- The [caption editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/VideoNode.tsx#L48-L104), [Koenig tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/video-card.chrome.test.ts#L574-L629) and [Source controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/js/video.js#L41-L159) inform the [desktop comparison](../../packages/parity/test/mobiledoc-video-editor.test.ts). Staff edit text in the nested editor. Readers play and pause the published video.
- Ghost selects the [article destination](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L99-L117), [renders the email poster](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/video/video-renderer.ts#L139-L187) and [styles the play button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/email-rendering/partials/card-styles.hbs#L160-L198). The [renderer tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/video-renderer.test.ts#L149-L225) cover the spacer and link. The Worker [filters the audience](../../apps/worker/src/posts/lexical.ts), [resolves remaining links after the preheader](../../apps/worker/src/posts/email.ts) and [reads the final poster and caption destinations](../../apps/worker/src/posts/plaintext.ts) for message text.

## Paired results

On the [original Worker](https://github.com/lukonik/ghostflare/tree/474e42e35a3bdc78e249e180b6aa9147131ad6d0), the [API comparison](../../packages/parity/test/mobiledoc-video.test.ts) found compacted player text, a single Watch video link without the poster and a refused integration replacement. The desktop draft returned 422 before the editor could open. Three [focused checks](../../apps/worker/test/newsletter.test.ts) failed on text spacing, a blank source and dimension handling.

| Action | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Staff create a post and page with 0.3.1 Mobiledoc, rename each and read again | 201 then 200. Mobiledoc cleared, three-second video and original thumbnail retained. Web player metadata says 400 × 300. The controls contribute line breaks to plaintext and excerpt | Same document, HTML preservation and text on both resources |
| Integration replaces each draft with 0.3.2 sections using the Admin client | The first blank source stays in Lexical and produces no card. The next clip, both posters and the caption link become absolute. The wide looping video uses the custom poster, 160 × 90 ratio, muted autoplay, hidden controls and a 1:03 label | Same edit responses, staff readbacks, caption emphasis and link |
| Submit a stale body and a section referencing a missing card | 409 with changed Lexical and server revision, then 422 with invalid Mobiledoc context | Same errors. Fresh reads after each preserve the winning revision, title, document, HTML, status and text |
| Visit the UUID and both public slugs before publication. Publish and read again | UUID preview 200. Anonymous Source and keyed Content slugs 404, then 200. Content excludes editable fields. Clip and both uploaded posters return their original bytes and media types | Same results for posts and pages. Media URLs themselves are public |
| Preview the default free newsletter on the draft and published post | The original thumbnail uses a 150 × 450 spacer. The replacement uses the custom thumbnail and a 150 × 338 spacer. Play links open the draft preview or public post. The caption retains its own link | Same destinations, caption, spacer, play control, preheader and article text. Neither message exposes the clip URL |
| Write Lexical directly with a null source followed by a local clip with repeated slashes and null metadata | One player, a normalized source, regular width, a 16:9 fallback, zero duration and an email preview without artwork | Same saved nodes and views |
| Owner edits the italic caption in Koenig, saves, reopens and publishes | Caption emphasis, upload, poster and adjacent paragraphs survive. The reader starts the 160 × 90 clip, time advances and Pause stops it | Same saved fields, reader caption and playback |

## Independent review

The reviewer checked 37 exploratory draft pairs, including omitted and null metadata, repeated slashes, blank sources, poster precedence, caption links, paragraphs, adjacent videos, long durations, zero, negative and fractional dimensions. Ghost accepted all 37 and the original Worker rejected 15. After correction all 37 matched on status, saved children, web player attributes, duration, caption, plaintext, excerpt, free preview status, decoded preheader and poster link attributes. The comparison accounted for the publication origin and generated UUID, HTML entities, indentation between tags and equivalent syntax for empty attributes. The exploratory drafts used synthetic paths. The committed comparisons exercise actual uploads. The two poster URLs in the API test use the same PNG.

The web player uses 16:9 when a dimension is nonpositive. The email template uses any nonzero pair. With width −10 and height 10 both systems produce a negative spacer height in the URL. That reference behavior has a regression check. Neither comparison requests the external spacer. The Worker tests also cover invalid local assets and captions, audience filtering and separate tracked links in the poster and caption. The tracking check uses an already expanded caption URL, as saved by Admin.

Independent visual review compared two pairs at 1280 × 800. The reopened editor card sits about one pixel higher on the Worker. The poster, overlay, emphasis and paragraph positions align closely. Ghost shows Add feature image and Draft - Saved. The Worker shows Draft. The published 720 × 405 video, crop, controls, caption and spacing agree closely before playback. A discussion section in the Worker capture shifts the subscription area and footer. The reviewer could not attribute that difference to a specific setting or load state.

Newsletter header and footer spacing and some inline fallback attributes differ. Mobile editing, focused controls, visual review of custom artwork and loop mode, custom newsletters, paid preheaders, tracked delivery, Outlook and actual inbox rendering remain unchecked. Existing legacy rows, remote sources, hosted storage, restricted web cards and other families remain open. This work grants no exception or whole-group completion.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) instructions. The HTTP comparison disables scripts and blocks external loads while inspecting markup. Changed mode substitutes the original poster for the saved custom poster on both resources, a direct clip URL for the published newsletter destination and a relative poster path in the browser observation. Both sites detected all four changes and passed both restored comparisons. Desktop captures stay in `packages/parity/test-results/mobiledoc-video-editor/`.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-video.test.ts test/mobiledoc-video-editor.test.ts --testTimeout=420000 --reporter=verbose --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-video.test.ts test/mobiledoc-video-editor.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-files.test.ts test/mobiledoc-files-editor.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-audio-editor.test.ts test/mobiledoc-buttons.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-images.test.ts test/mobiledoc-cards.test.ts test/media-api.test.ts test/media-cards.test.ts test/media-selection.test.ts test/media-recovery.test.ts test/media-cancellation.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/rich-card-api.test.ts test/pages.test.ts test/stored-rendering.test.ts test/unchanged-draft.test.ts test/admin-client-input.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/publication-webhooks.test.ts -t 'Signed webhook deliveries' --testTimeout=420000 --reporter=verbose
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

## Verification

The pinned reference passed checkout, smoke and shutdown checks. Frozen installation, build, typecheck, lint and formatting passed with the existing Vite chunk size warning. Inventory and manifest regeneration and verification passed. All 114 migration tests and the release index passed. The original 37 scenarios cover 359 operations in 66 files. Remediation adds 196 operations in 54 files.

All 86 Worker and 172 D1 tests passed. All 25 observations in the [content audit](../audit/content.mjs) agreed, including both draft types, privacy, archive pagination, listing caps and the Content API protocols. The existing [signed webhook comparison](../../packages/parity/test/publication-webhooks.test.ts) passed on both sites with a local receiver. It checks the shared publication and text path with its original fixture. It does not assert a separate video webhook. The other three webhook cases were outside that filtered run.

All 23 earlier shared cases passed on Ghost and the Worker. The Worker also passed the [pasted video cancellation control](../../packages/parity/test/media-recovery.test.ts) that Ghost skips. The first exploratory setup omitted Owner sign-in and both sites refused the writes with 403. The draft comparisons above use authenticated Owners. The first tracking unit fixture passed an unresolved site path straight to the renderer. It now uses the saved absolute path, which the paired API comparison verifies.
