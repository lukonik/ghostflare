# A PNG upload declared as JPEG

[Phase 8.5 · #263](https://github.com/lukonik/ghostflare/issues/263) · 29 December 2026 · [G04a](../gaps.md#g04) · Stories 8, 23 and 26 · Requires #12 and #25.

The [upload middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/middleware/upload.js#L233-L328) checks the declared type and the detected file separately. The [image endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/images.js#L29-L86) creates the pair. The [Worker](../../apps/worker/src/media/index.ts) checks the extension against the bytes and uses that format for storage and [transformation](../../apps/worker/src/media/transform.ts).

## Reproduce

Use the [workspace](../../docs/workspace.md) with local Ghost 6.85.0 and a fresh Worker build. Run sequentially with PARITY_TARGET unset.

~~~powershell
Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
try {
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    pnpm parity test/image-variants.test.ts test/image.test.ts test/image-exif.test.ts --testTimeout=240000 --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

In a disposable copy of [the comparison](../../packages/parity/test/image-variants.test.ts), flip the first byte of the downloaded buffer inside readImage only for paths ending in /Harbor_o.png. Both targets failed the exact original comparison. Restore before rerunning.

## Expected and observed

The Owner submitted a 288 × 112 PNG called Harbor.png. Only the multipart type changed to image/jpeg on a copy. Both sites returned 201, preserved the reference and used a same-origin /content/images/YYYY/MM/Harbor.png URL without a query. Anonymous requests for that path and the _o.png original returned 200 and image/png. The original matched all 1,987 bytes. Both optimized files had the PNG signature and measured 1,622 bytes. Both decoded at the expected dimensions and matched the control landmarks. The matching PNG control had identical lengths. Both sites retained the text/plain rejection.

Independent review ruled out an unnecessary fallback after the pin confirmed compression. All three restored checks passed per site, including [JPEG orientation](G04a-jpeg-orientation.md). No runtime change. Keep filename versus content disagreements, other codecs, input limits, SVG, decoder choices and hosted execution open.
