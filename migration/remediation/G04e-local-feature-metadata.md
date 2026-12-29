# Local feature images in sharing metadata

[Phase 8.5 · #292](https://github.com/lukonik/ghostflare/issues/292) · 29 December 2026 · [G04e](../gaps.md#g04) · Stories 7, 8, 16, 23 and 26 · Requires #20, #25, #26, #29 and #39.

The [pinned metadata builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/meta/get-meta.js#L40-L80) collects the cover and social URLs before [looking up their sizes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/meta/image-dimensions.js#L12-L90). The [social tags](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/meta/structured-data.js#L19-L48) and [schema image](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/meta/schema.js#L13-L29) can therefore differ. The [Worker image helper](../../apps/worker/src/source/metadata.ts#L49-L56) supplies dimensions only for the default publication cover.

## Expected and observed

The [comparison](../../packages/parity/test/local-feature-metadata.test.ts) uses a fresh publication with structured data enabled and no sharing overrides. The Owner uploads two local PNGs. An anonymous browser decodes the originals and checks their sizes. The post uses the large image first, then the small one. The page reuses the same large upload, hides the title and feature, then replaces the image and its alt while the header stays hidden.

Admin and Content retain the original upload URL and explicit alt after each edit. The title, including quotes, an ampersand and literal angle brackets, remains text. Visible headers use the correct alt, five responsive candidates and a successfully decoded image selected via the w1200 WebP URL. Hiding the page header removes the visible title and image while preserving structured metadata.

| Anonymous HTML on Ghost 6.85.0 | Open Graph and Twitter URL | JSON-LD image URL | Open Graph and JSON-LD sizes |
| --- | --- | --- | --- |
| First post read with the 1,800 × 700 upload | Original | Width 1,200 | 1,200 × 467 |
| Repeated post read and all four page reads with that upload | Width 1,200 | Width 1,200 | 1,200 × 467 |
| First and repeated reads of each smaller replacement | Original | Original | 288 × 112 |

An isolated run of the pinned helpers with a fresh size object for every lookup predicted the resized URL in all three fields on first use. The actual publication returned the original for the two social tags on that first read. A second helper probe used the pin’s [shared lookup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/image/image-size.js#L165-L175) and [size cache](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/image/cached-image-size-from-url.js#L46-L73) with local dimensions. On concurrent misses the three fields share a result. The cover calculation changes its width before the two social fields run. The cache retains a copy at the original size and gives each subsequent lookup a fresh copy. This reproduced the first and subsequent results. A first page read can reuse an upload that the post already referenced.

The Worker returned the current original URL in all three fields and omitted width and height in both places on all ten reads. Each first read after a write missed the Worker HTML cache. Each repeat hit. No previous upload persisted after replacement. The ordinary Worker comparison checks this behavior explicitly. The separate strict mode requires Ghost’s result and keeps criterion two open.

## Reproduce

The Worker results below describe [322d332](https://github.com/lukonik/ghostflare/commit/322d332f311bf6afb7121af1bcf3a8ac8b2fd413). The [#295 correction](G04e-local-png-size.md) now requires the same first and repeated results on both sites. Use the earlier revision to reproduce the original differences.

Use the [local reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) with isolated storage and mail, Playwright and free fixture ports starting at 28482. Build the Worker before its comparisons. Keep the PNG captures private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/local-feature-metadata.test.ts --mode changed
    pnpm parity test/local-feature-metadata.test.ts --mode strict
    pnpm parity test/local-feature-metadata.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Also run the existing feature-images.test.ts and source-metadata.test.ts controls on each target. The first reads the homepage and clears the feature. The second uses synthetic external sharing addresses. For Ghost, run the disposable publication and mail service on an internal Docker network with no default route. Resolve the example, default cover and avatar hosts to loopback. Forward only the local port pair for each visit (2385 and 2386 for features, 2486 and 2487 for metadata) through a separate relay, verify the route and aliases, then run the unchanged assertions and remove the disposable network. Browser request filtering alone cannot isolate a server-side size lookup. The Worker uses the supplied URLs as strings. When injecting the transport through Vitest, disable the transformed module cache or give each configuration its own cache. A first attempt to start the feature control reused the previous port configuration and stopped before launch. Both controls passed with fresh transforms and verified isolation.

## Review and limits

Both sites caught a copied width of 1,199 on the first post read. The strict comparison passed on Ghost and identified ten differences on the Worker. The ordinary comparisons and existing feature and metadata controls passed. Independent review strengthened the visible header checks and required distinct upload URLs.

Independent visual review checked five private pairs at 1280 × 720. Both hidden page states omit the image and title. The Worker body and footer rule sit about 64 pixels higher in both. The navigation edge differs by about three pixels across all pairs. No other major difference was visible in the three shown states. The screenshots cover the desktop viewport only. Raw HTML checks establish the metadata.

Keep the size lookup, URL selection and cache behavior open for implementation and a strict rerun. This comparison does not cover sharing overrides, external URLs, feeds, captions, the picker or legacy images. The [second-origin draft decision](G04e-second-origin.md) remains separate.
