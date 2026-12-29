# Combined and conditional ranges on a public file

[Phase 8.5 · #261](https://github.com/lukonik/ghostflare/issues/261) · 29 December 2026 · [G04c](../gaps.md#g04) · Stories 8, 23 and 26 · Requires #12 and #26.

The [local file adapter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/storage/LocalFilesStorage.ts) sets the download type. [LocalStorageBase](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/adapters/storage/LocalStorageBase.ts#L281-L312) delegates range handling to static middleware and forwards an unsatisfiable range to the [error handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/web/middleware/error-handler.js#L67-L68). The [pinned error test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/frontend/web/middleware/error-handler.test.js#L163-L173) checks the 416 message. The [Worker download](../../apps/worker/src/media/downloads.ts) evaluates the condition before slicing an R2 object.

## Reproduce

Follow the [file collision setup](G04c-file-collisions.md#reproduce) on isolated publications with ports 2440–2441 and 28400–28401 free. The [media comparison](../../packages/parity/test/media-api.test.ts) uploads Tide Chart.txt through the owner session and reads it publicly with identity encoding and redirects disabled.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
pnpm build
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/media-api.test.ts --mode changed-slice
    pnpm parity test/media-api.test.ts test/file-collisions.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

Both full reads returned 200, text/plain, 17 bytes including the final newline, support for byte ranges and no Content-Range. The ETag and Last-Modified come from each publication’s own first response. Check that they remain unchanged through every request. The older date is one day before Last-Modified.

| Requested bytes | If-Range | Status | Content-Range | GET result |
| --- | --- | --- | --- | --- |
| 0-2,3-5 | Absent | 206 | bytes 0-5/17 | Low ti |
| 5-7,0-2,2-4 | Absent | 206 | bytes 0-7/17 | Low tide |
| 1-4 | Current date or returned ETag | 206 | bytes 1-4/17 | ow t |
| 1-4 | Older date or different ETag | 200 | Absent | Full file |
| 17- | Current date | 416 | bytes */17 | Range not satisfiable for provided Range header. |
| 17- | Older date | 200 | Absent | Full file |

The same eight requests with HEAD match status, validators, range, type and length without a body. Only the 416 error adds a UTF-8 charset. The changed mode flips one bit in a copy of the overlapping GET result. Both sites rejected it. Both restored reads and the separate collision comparison passed.

## Review and limits

Independent review requested rechecking the final full response headers. The comparison now checks type, length and range support again, as well as the canonical form of the initial date. Changing the copied byte from 76 to 77 is detected without writing to the object.

The test accepts a syntactically valid weak or strong ETag and uses the exact value returned. It establishes neither cross-site equality of those values nor a general validator policy. Empty HEAD bodies were observed through Fetch. Wire-level behavior, other conditionals, multipart limits, thumbnail cleanup and hosted storage remain open. No production change or exception.
