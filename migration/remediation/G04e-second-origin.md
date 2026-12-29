# A draft feature image from a second origin

[Phase 8.5 · #286](https://github.com/lukonik/ghostflare/issues/286) · 29 December 2026 · [G04e](../gaps.md#g04) · Stories 7, 8, 23 and 26 · Requires #20, #25 and #26.

An Owner can save another origin’s image URL in Ghost. The Worker requires an image uploaded to the publication. The [Admin handler](../../apps/worker/src/posts/admin.ts#L415-L416) applies its [local path check](../../apps/worker/src/media/path.ts#L8-L20) before writing. Compare the pinned [add and edit handlers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/posts.js#L185-L239), [post input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/utils/url.js#L22-L40) and [stored fields](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts#L155-L244).

## Expected and observed

The [comparison](../../packages/parity/test/remote-feature-image.test.ts) uploads a PNG and reads it back. Both sites return 201 then 200. The first second-origin URL changes just the port. A separate draft starts with the actual upload, so rejection at creation cannot prevent the edit checks.

| Owner action | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Create with second-origin image and Blue ferry alt | 201, new draft with both fields | 422, unchanged draft count |
| Create a different draft with the local image and Morning crossing | 201 | 201 |
| Change that local draft to the first second-origin image | 200, image and alt replaced | 422, unchanged local draft |
| Submit a sunset image with quoted alt text | 200, second replacement | 422 on the original local draft |
| Clear image and alt together | 200, both null after the replacement | 200, both null after the local image |

Each refusal is a ValidationError with “Select an image uploaded to this publication.” The count stays unchanged. On refused edits the complete fresh record matches the prior read, including the revision. Successful writes and subsequent reads preserve the draft ID, title, Lexical and HTML and return the expected fields and revision.

Each publication can reach its own loopback counter. On Ghost the counter runs inside the disposable container. On the Worker it runs on the host. A positive probe takes each count to one. It stays there through the last read. Later requests and browser rendering are outside the observation.

## Reproduce

Use the [verified reference](../../docs/reference.md) with its image already local, Docker Compose, the [frozen workspace](../../docs/workspace.md) and free ports 28495 and 28496. Use a clean development environment. Each invocation creates a disposable publication.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    if ($site -eq '1') { pnpm build }
    pnpm parity test/remote-feature-image.test.ts --mode changed
    pnpm parity test/remote-feature-image.test.ts --mode remote-feature
    pnpm parity test/remote-feature-image.test.ts test/feature-images.test.ts
    pnpm parity test/media-api.test.ts test/image-caption-rss.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The changed mode substitutes a different image on a copy of the local draft read. Both sites detect the change. The strict remote-feature mode passes on Ghost. On the Worker it reports the three status differences and three dependent results that cannot be demonstrated, namely remote creation, remote replacement on the edited draft and clearing a remote image. The standard Worker run verifies the refusals and local clearing.

## Review and decision

Independent review checked the separate draft, exact validation failure, counters and both representations of the post body. An earlier review added HTML checks alongside Lexical. The restored comparisons include the existing feature, media and feed checks. No runtime change.

Keep #286 open for a maintainer decision on accepting second-origin features. These observations cover only draft Admin writes and reads. Keep the picker, dimensions, captions, pages, Content API, imports, cards, signing, rendering, feeds and other origins separate.
