# Admin labs overrides on startup

[Phase 8.5 · #297](https://github.com/lukonik/ghostflare/issues/297) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17, #249 and #293.

The [Admin startup helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot-composition.ts#L8-L98) combines explicit labs flags with settings and configuration overrides. The [host translation](../../packages/parity/host/boot-composition.ts) runs before request dispatch and uses the existing [selected fields](G18c-boot-responses.md) and [fixture builders](../../packages/parity/host/boot-fixture.ts). This adds a G18 relationship to the Admin client for its acceptance utilities. The historical audit remains unchanged.

## Expected and observed

The [six pinned cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot-composition.test.ts#L27-L100) passed in memory. The [host suite](../../packages/parity/host/test/boot-composition.test.ts) translates those six cases and adds two probes.

| Input | Pinned and host result |
| --- | --- |
| Config response with a marker | The marker survives. The caller’s serialized object is unchanged. |
| An explicit flag conflicts with a response | The explicit value wins in both the configuration object and the serialized settings row. |
| Settings lack a labs row | One row with the default flags and override is appended. |
| Settings come from an asynchronous callback | Flags are applied to the resolved response. |
| Error envelope | The body retains object identity and the status remains 422. |
| Entries absent or null | Both responses use the appropriate defaults with the supplied flags. |

The additional checks distinguish an absent row from a present row containing malformed JSON, an array, null or a non-string. In the latter cases only the explicit flags survive. Every duplicate labs entry gets its own replacement. A valid row retains unrelated flags and metadata.

The callback stays idle until invoked. It receives the same Request object, retains status 203 and returns a fresh settings array. Modifying the returned labs row or dropping an entry leaves the caller and subsequent resolution intact. Other rows and response metadata retain their original references. This is selective copying.

## Reproduce

Use the [workspace](../../docs/workspace.md) and read-only [reference](../../docs/reference.md). Repeat the [fixture loading procedure](G18c-boot-responses.md#reproduce) with the pinned composition helper and its test file. Supply Request without a network transport. Register the six test functions and await them in order, checking identity, value equality and defined values. Repeat against the host builder and composition helper. Compare the five selected setting rows, settings group metadata, environment and labs fields. The native Admin application and its full acceptance suite are outside this run.

~~~powershell
try {
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    $env:GHOST_TEST_MACHINE_SHARE = '0'
    foreach ($mode in 'changed-boot-precedence','changed-boot-error') {
      pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
    }
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
  pnpm --filter @ghostflare/parity typecheck
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT,Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

## Review and limits

The copied flag precedence and equal-valued cloned error each failed their own assertion. Both restored host runs passed 105 cases across eighteen files. All twenty earlier changed modes still failed individually at both limits. Host discovery returned only the expected files with constrained and explicit counts. The serial publication runner discovered all 240 files, including nested fixtures.

Independent review found that a null configuration or settings entry threw before response composition. The correction treats either entry as absent, matching Ghost. A response explicitly set to null stays null. Review repeated the six examples and checked callback identity, malformed rows and selective copying. Keep additional config fields, HTTP dispatch, shared views, rendering and unprojected settings separate. No runtime or dependency change.
