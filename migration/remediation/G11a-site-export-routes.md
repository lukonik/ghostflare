# Routes-only Admin exports

**Update, 2 January 2027.** The [active routing export](G11a-active-routes.md) now passes all seven remaining strict checks on both sites, including a repeat after replacing the redirect rules. The following observations describe earlier revisions.

**Update, 30 December 2026.** The [redirects attachment](G12e-temporary-redirects.md) now matches before and after the export requests. Seven strict Worker differences remain across the routes file and export requests. The original nine observations follow.

[Phase 8.5 · #314](https://github.com/lukonik/ghostflare/issues/314) · 29 December 2026 · [G11a](../gaps.md#g11) · Stories 2, 3, 23 and 26 · Requires #40 and #43.

**Ghost returned the same two routing files whether the Owner selected routes once or twice.** The Worker denied the guest but returned 404 on every authenticated export request. Neither active YAML download was available there.

## Source and observations

The [Admin endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/exports.js) checks export permission and rejects an explicitly empty selection. The [exporter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/exporter/site-exporter.ts#L199-L202) supplies both YAML files for routes. The [comparison](../../packages/parity/test/site-export-routes.test.ts) adapts the pinned [selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/exports.test.js) and [download](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/exports-download.test.js) tests. The [Worker dispatcher](../../apps/worker/src/worker.ts) checks [Admin access](../../apps/worker/src/auth/index.ts) but lacks these handlers.

Use a new local publication with default settings, a saved draft, an Owner, a verified Editor and an independent guest. Request `exports/download/?components=routes` without following redirects. For the repeated selection append `&components=routes`.

| Observation | Ghost 6.85.0 | Original Worker |
| --- | --- | --- |
| Owner downloads routes and redirects before and after | Four 200 responses | Four 404 responses |
| Owner sends an empty components value | 422 ValidationError | 404 |
| Guest asks for routes | 403 NoPermissionError | 403 NoPermissionError |
| Editor asks for routes | 403 NoPermissionError | 404 |
| Owner cancels the response body before reading | 200 | 404 |
| Owner reads single and repeated selections fully | Two 200 ZIP attachments | Two 404 responses |
| Saved draft after the requests | Identical | Identical |

The 403 and 422 responses contained JSON without a ZIP or attachment. Every fully read 404 had an empty body without a media type or attachment. Both Ghost archives had an application/zip media type and a dated Ghost export filename. Each central directory listed two files. The uncompressed sizes and CRC32 checksums matched the extracted files. The bytes of `routes.yaml` and `redirects.yaml` matched the respective Admin downloads, and neither download changed after the export.

## Reproduce

Use the [local reference](../../docs/reference.md) and [frozen workspace](../../docs/workspace.md). Keep ports 28176, 28177, 2372, 2373, 28566 and 28567 free. Use disposable storage and local mail only. Keep all responses and credentials private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    $test = 'test/site-export-routes.test.ts'
    if ($site -eq 'worker') {
      pnpm build
      pnpm parity $test --mode strict
    }
    pnpm parity $test --mode changed-archive
    pnpm parity $test --mode changed-denial
    pnpm parity $test
    pnpm parity test/editorial-permissions.test.ts test/settings-api.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Strict Worker mode reports nine differences. Changed-archive replaces a copy of the first routes entry on Ghost and changes a copied 404 to 410 on the Worker. Changed-denial substitutes 200 for the Editor status. Each alteration must fail its own assertion and the restored observations must pass. Independent review also checked the reader against synthetic changes in the CRC, size, entry count and file set.

Cancelling a tiny response may happen after buffering. This checks a repeat request only. The Worker has no archive or active YAML to substantiate content, routing preservation or successful retry. Keep the full exporter, custom settings, CSV, themes, nested files and interruption of a large stream open. No runtime change or exception.
