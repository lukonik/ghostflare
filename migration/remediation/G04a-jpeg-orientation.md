# A rotated JPEG at upload and on its first resize

[Phase 8.5 · #253](https://github.com/lukonik/ghostflare/issues/253) · 29 December 2026 · [G04a](../gaps.md#g04) · Stories 8, 23 and 26 · Requires #12 and #25.

Both Ghost 6.85.0 and the local Worker preserve the uploaded JPEG and display its landscape orientation. The optimized image and first 320-pixel variant have the rotation baked into the pixels. When a second JPEG is already smaller than either conversion, both sites keep its bytes and orientation tag.

## Reproduce

Verify the [reference](../../docs/reference.md), install the [workspace](../../docs/workspace.md) and build the Worker. Use Chrome and disposable publications with ports 28453 and 2410 available. Run from the repository root with no target override.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER -ErrorAction SilentlyContinue
try {
  pnpm parity test/image-exif.test.ts test/image-variants.test.ts --testTimeout=240000
  $env:PARITY_WORKER = '1'
  pnpm parity test/image-exif.test.ts test/image-variants.test.ts --testTimeout=240000
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

The [comparison](../../packages/parity/test/image-exif.test.ts) draws four colored quadrants in memory, then inserts a single little-endian EXIF Orientation 6 segment. It reads the encoded frame separately from Chrome's decoded dimensions. The four center samples must differ from the requested colors by less than 15 per RGB channel on the high-quality image.

## Expected and observed

| Input or response | Encoded, width × height | Displayed, width × height | Orientation and quadrant order from top left, row by row |
| --- | --- | --- | --- |
| Canvas control | 800 × 2400 | 800 × 2400 | Absent · red, green, blue, yellow |
| Tagged input and stored original | 800 × 2400 | 2400 × 800 | 6 · blue, red, yellow, green |
| Returned image | 2000 × 667 | 2000 × 667 | Absent · blue, red, yellow, green |
| First w320 read | 320 × 107 | 320 × 107 | Absent · blue, red, yellow, green |

On both publications the owner received 201, the supplied ref and the dated URL with the space replaced by a hyphen. Each direct read returned 200 and `image/jpeg`. The original retained all 1,112,538 bytes. The processed heights round up from two thirds of a pixel. The returned image and variant used 15,298 and 1,036 bytes on Ghost and 56,824 and 1,103 on the Worker in the initial run. The second w320 read reproduced the first bytes on each site. This alone cannot identify a cache hit.

The 192 × 576 noisy control retained all 7,618 bytes at all three URLs. Its tagged base and variant still displayed at 576 × 192. Low-quality compression had shifted one input channel by 37 in an exploratory probe. For this control the comparison checks exact input bytes and display size. The primary comparison retains its color threshold.

## Review and limits

The [Ghost transform](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/image-transform/src/index.ts#L158-L190) rotates automatically and keeps the original if an unformatted conversion saves no bytes. The [Worker transform](../../apps/worker/src/media/transform.ts) uses the Images binding. [Variant delivery](../../apps/worker/src/media/delivery.ts) follows the saved original reference on a miss.

In a disposable test copy, replace the first uploaded original's header input with a copy made by `Buffer.from(original)` and call `copy.writeUInt16LE(3, 30)` before inspection. Both targets reported 3 instead of 6. Independent review found the header reader could miss metadata after the frame marker. It now scans through the start of the first image scan. Inserting a copy of the fixture's APP1 segment with orientation 1 just before that marker in the optimized Ghost response failed the expected absence check. Both restored comparisons and the adjacent image checks passed.

Only this EXIF layout and orientation were exercised. Other metadata, corrupt inputs, SVG, unsupported codecs, resource limits, the decoder decision and hosted behavior remain open. No production change or exception was required.
