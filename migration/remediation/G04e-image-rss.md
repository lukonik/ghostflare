# Feature images and linked captions in RSS

[Phase 8.5 · #272](https://github.com/lukonik/ghostflare/issues/272) · 29 December 2026 · [G04e](../gaps.md#g04) · Stories 7, 8, 11, 15, 16 and 26 · Requires #20, #25, #26, #74 and #97.

The [comparison](../../packages/parity/test/image-caption-rss.test.ts) adds and clears a local feature on a post that already has a linked image and a separate caption link. An RSS reader should receive the feature in the media namespace and in the encoded article while the feature is set. On the Worker both are missing.

The [#278 correction](G04e-feature-rss.md) supersedes the public image failure below. The comparison is now mandatory on both sites. The original instructions and observations apply to [acd83cb](https://github.com/lukonik/ghostflare/commit/acd83cb0418d11e286b7c7059f4191674d14d7c7).

## Reproduce

Verify the [reference](../../docs/reference.md), install the frozen workspace and build the Worker. Run from the root with port 28472 available. The sites use separate local storage. Leave PARITY_TARGET unset. The altered Ghost visit and strict Worker visit should fail for different reasons.

~~~powershell
try {
  $env:PARITY_WORKER = '0'
  pnpm parity test/image-caption-rss.test.ts --mode changed
  pnpm parity test/image-caption-rss.test.ts test/feature-images.test.ts
  $env:PARITY_WORKER = '1'
  pnpm parity test/image-caption-rss.test.ts --mode image-rss
  pnpm parity test/image-caption-rss.test.ts test/feature-images.test.ts
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

[Ghost’s feed generator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/rss/generate-feed.js#L77-L101) adds a media element, inserts the feature before the first paragraph and gives **every** image the post title as alt text. See the [RSS tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/frontend/services/rss/generate-feed.test.js#L92-L186) and [image renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/image/image-renderer.ts#L207-L219). The [Worker renderer](../../apps/worker/src/posts/rss.ts) adapts audio and video for feeds but leaves this image card alone.

An Owner uploads two synthetic PNGs, 900 × 350 for the body and 800 × 350 for the feature. A separate anonymous reader requests the feed twice per state. The test parses XML, matches a single item by link and GUID and inspects its encoded HTML in an inert template. All images and links are local.

| State | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Draft | No matching item | Same |
| Published without feature | No media entry. One linked image between the paragraphs with alt Ferry at sunrise | Same |
| Feature added | One media entry with the absolute feature URL and medium image. An unlinked feature precedes paragraph one. Both alts equal the title | No media entry or prepended feature. The body alt remains Ferry at sunrise |
| Feature and alt cleared | Original single image and alt restored, no media entry | Same |

The cold and warm results agreed within each site. The Worker returned MISS then HIT in every state. Each fresh Admin and keyed Content read preserved both paragraphs, the body alt, the /boarding/ image link and the bold Ferry times caption linking to /times/. The feature alt on both APIs was Harbor entrance while set and null otherwise. The Admin image node retained its original caption.

## Review and limits

Changing only the copied caption destination to /boarding/ failed the cold featured Ghost check. Both restored Ghost cases passed. The strict Worker run failed the two featured reads. The ordinary Worker run passed the adjacent feature control and skipped this diagnostic. Keep the failed comparison open and make it mandatory on the Worker when corrected.

Independent review tightened the checks for one caption anchor, bold text within that link, top-level image positions and cache state. Both draft reads were checked. This is a test-only change. Other feed fields, remote selection, the picker, mobile and legacy editing, items without paragraphs and image delivery remain outside the comparison.
