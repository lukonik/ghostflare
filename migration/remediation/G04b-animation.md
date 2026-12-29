# Local GIF and WebP resizing

[Phase 8.5 · #269](https://github.com/lukonik/ghostflare/issues/269) · 29 December 2026 · [G04b](../gaps.md#g04) · Stories 8, 23 and 26 · Requires #12 and #25.

**Five local differences remain open.** The [strict comparison](../../packages/parity/test/image-animation.test.ts) requests each size without following redirects. Four Worker requests redirected to the base animation. A fifth returned the original dimensions. The ordinary Worker test checks those fallbacks separately.

## Reproduce

Follow the [reference setup](../../docs/reference.md), install the frozen workspace and build the Worker. Use Chrome with ImageDecoder and disposable publications. Leave 28469 and the standard image test ports free. No hosted Images binding is needed.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in '0','1') {
    $env:PARITY_WORKER = $target
    pnpm parity test/image-animation.test.ts --mode changed
    pnpm parity test/image-animation.test.ts --mode animation
    pnpm parity test/image-animation.test.ts test/image-variants.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The test contains two synthetic animations. To regenerate with Sharp 0.35.5, fill an 800 × 800 RGB buffer with opaque red above row 400 and blue below it. Set raw pageHeight to 400. Encode GIF and lossless WebP with two 250 ms delays. Sharp is unnecessary for the test run. Decode before uploading and after public reads, clearing the sampling canvas between frames.

## Expected and observed

Compare [upload](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/images.js#L20-L90), [size handling](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/web/middleware/handle-image-sizes.js#L30-L159) and [conversion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/image-transform/src/index.ts#L107-L190) with [Worker delivery](../../apps/worker/src/media/delivery.ts) and the [transform](../../apps/worker/src/media/transform.ts). Both Owner uploads returned 201, the supplied reference and a same-origin dated path. The base and original objects retained the exact bytes before and after conversions. Public reads repeated with the same status, type, location and successful body.

The table gives observed body sizes in bytes. Each resized image was 600 × 300. Original objects and redirects to the base retained 800 × 400. The comparison enforces exact input bytes where retained, a smaller implicit resize where applicable, and decoded output properties. Encoded sizes can vary.

| Request | Ghost GIF | Worker GIF | Ghost WebP | Worker WebP |
| --- | ---: | ---: | ---: | ---: |
| Base and original | 1,851 | 1,851 | 176 | 176 |
| w600 | 1,447 | 302 redirect | 176 original | 176 original |
| w600 PNG | 4,568 | 4,568 | 3,011 | 3,011 |
| w600 WebP | 982 | 302 redirect | 894 | 176 original |
| w600 GIF | 1,447 | 302 redirect | 1,349 | 302 redirect |

PNG retained the first red frame only. GIF and WebP showed red followed by blue. Center pixels were opaque with a tolerance below ten units per channel. The unconfigured w731 WebP request returned 302 on both sites. It preserved the query on the relative base path. Each redirect destination was fetched separately, byte-checked and decoded. Ghost supplied a short plain text redirect body. The Worker supplied no body or content type.

## Review and limits

Substituting the first public frame for the second on a copy failed at frame index one. The restored strict run passed on Ghost. On the built Worker it reported the four status errors and the explicit WebP size error. The ordinary fallback checks and adjacent image tests passed. The [PNG declaration](G04a-png-declaration.md) remains covered.

Independent review checked transparent sampling, distinct references, upload redirects, mutation of a downloaded copy and separation of the two sets of assertions. The Worker requests animation for GIF and WebP and guards against returning a flattened animation. The local binding cannot establish hosted behavior. Leave the five differences open pending separate runtime work and isolated hosted evidence. Keep timing, looping, custom themes, other decoders and redirect representations separate. No exception approved.
