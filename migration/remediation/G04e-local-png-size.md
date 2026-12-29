# Local PNG features on public Source posts and pages

[Phase 8.5 · #295](https://github.com/lukonik/ghostflare/issues/295) · 29 December 2026 · [G04e](../gaps.md#g04) · Stories 7, 8, 16, 23 and 26 · Requires #15, #16, #20, #25, #26, #28, #29, #32, #39, #53, #57 and #129. The native chain through #129 covers #32 and #39.

The [#292 diagnostic](G04e-local-feature-metadata.md) showed ten strict differences on the original Worker. It retained every original URL and omitted dimensions. The [extended comparison](../../packages/parity/test/local-feature-metadata.test.ts) now requires Ghost’s behavior on both sites. There is no target-specific fallback expectation for the metadata.

## Expected and observed

With structured data enabled, a public post or page has a local PNG feature and no separate Open Graph or Twitter image. The first anonymous read of a wide upload keeps the original URL in both social tags and uses the w1200 image for the JSON-LD cover. Later reads use w1200 for all three. Open Graph and JSON-LD both report the projected dimensions even on first use. An image at or below the threshold keeps its original URL throughout.

| Upload | Served base | Width and height in both metadata formats |
| --- | --- | --- |
| Wide panorama and a second URL with identical bytes | 1,800 × 700 | 1,200 × 467 |
| Small replacement | 288 × 112 | 288 × 112 |
| At the threshold | 1,200 × 600 | 1,200 × 600 |
| One pixel over | 1,201 × 600 | 1,200 × 600 |
| Processed on upload | 2,000 × 444 from 2,700 × 600 | 1,200 × 266 |

Using submitted dimensions for the last case would give a height of 267. The [pinned sizing logic](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/meta/image-dimensions.js) operates on the served image. The [shared lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/image/image-size.js#L165-L175) and [cached copies](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/image/cached-image-size-from-url.js#L46-L73) explain why the first social URLs differ.

The first ten HTML reads cover a post and a page, reuse of the same URL, hiding the page header and replacements on both. Ten more reverse the order with the second URL, then exercise all three boundary and processed sizes. The comparison checks the actual base dimensions, title escaping, visible alt and responsive images, hidden header, unchanged originals and alt in Admin and Content. The independent Worker reader reports MISS then HIT across each pair.

## Implementation and review

The [reader](../../apps/worker/src/posts/public.ts) limits this path to shareable built-in Source detail pages after determining access. The [local lookup](../../apps/worker/src/media/feature-size.ts) reads at most 64 bytes from the served base object. It requires a canonical local upload URL and does no HTTP lookup. The [metadata renderer](../../apps/worker/src/source/metadata.ts) can use separate social and schema URLs. The visible feature and stored values are unchanged.

For a first large image [the public cache](../../apps/worker/src/posts/cache.ts) sends the first HTML and stores the subsequent version rendered from the same snapshot. A versioned structured-data variant prevents a match with old HTML. A separate observation keyed by origin, image URL and object version lets a later page reuse the upload. Existing revision, bypass, response status, cookie and variation guards remain in effect. A failed size read leaves the response uncached for retry.

Independent review reproduced a damaged width in a PNG header with a stale checksum. The first implementation accepted 1,928 instead of 1,800 pixels and recorded a false size. The corrected header check validates the IHDR checksum, bit depth, color type and method fields within the same bounded read. A separate local Worker probe refused the altered header without writing to cache. Restoring the header at the same URL and version produced 1,200 × 467, original then resized social URLs and one observation. The probe used simulated storage. Header validation does not check the complete payload.

Independent visual review covered ten pairs at 1280 × 720. Shown titles, images and placements agreed closely, including the threshold and processed uploads. Both hidden pages omit the title and image. The Worker places the following body and footer about 64 pixels higher. Navigation edges differ by about three pixels. Keep the existing layout differences open. The raw HTML checks establish the metadata.

## Reproduce

For the original mismatch follow the [#292 instructions](G04e-local-feature-metadata.md#reproduce) at the linked diagnostic revision. For this revision, use the frozen workspace, the local reference, free fixture ports from 28482, a fresh Worker build and synthetic data.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/local-feature-metadata.test.ts --mode changed
    pnpm parity test/local-feature-metadata.test.ts --mode strict
    pnpm parity test/local-feature-metadata.test.ts
    pnpm parity test/image-variants.test.ts test/cache.test.ts test/withdrawal.test.ts
    pnpm parity test/restricted.test.ts test/preview-readers.test.ts test/themes.test.ts
    pnpm parity test/private-preview.test.ts test/private-reader.test.ts test/private-restricted.test.ts
    pnpm parity test/private-site.test.ts test/private-signup.test.ts
  }
  pnpm --filter @ghostflare/worker exec vitest run test/local-feature-metadata.test.ts --maxWorkers=1
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Both sites detected a copied width of 1,199 on the first wide post read. Run the earlier feature and metadata controls with the [isolated Ghost transport](G04e-local-feature-metadata.md#reproduce) and verify removal of each temporary network. The [unit tests](../../apps/worker/test/local-feature-metadata.test.ts) cover invalid inputs, isolated observations, bypasses and retries.

Keep other formats, social overrides, [the second-origin policy](G04e-second-origin.md), feeds, captions, simultaneous fills, restarts, multiple regions and hosted storage separate. No change to upload formats, API fields, themes or permissions.
