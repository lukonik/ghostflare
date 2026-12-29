# Site, current user and settings groups on Admin startup

[Phase 8.5 · #293](https://github.com/lukonik/ghostflare/issues/293) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

The pinned [test-data fixtures](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/fixtures/index.ts#L66-L96) provide the responses used by the [Admin startup helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot.ts#L46-L68). The [site override](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/sentry.ts#L35-L39), [billing example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/billing/billing.acceptance.test.tsx#L130-L138) and [alert example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/alerts/alerts.acceptance.test.tsx#L105-L106) illustrate edits to these responses. Those consumers were read only.

## Expected and observed

Five [host checks](../../packages/parity/host/test/boot-responses.test.ts) supplement the existing example comparisons. The [local fixtures](../../packages/parity/host/boot-fixture.ts) match the pin in memory after the identity substitutions below.

| Response | Observed on both sides |
| --- | --- |
| Site | Eight keys including null logo and icon. Changing the title and adding two fields affects only that instance. |
| Current user | One active user with 28 keys and a single five-key Owner role. Nulls, times, flags and value types agree. Editing a nested role, replacing roles and setting a stringified nightShift preference leave other instances unchanged. |
| Settings metadata | All seventeen [groups in the original order](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/fixtures/data/settings.ts#L113-L118). Changing a nested filter preserves siblings and new calls under defaults, settings overrides, labs overrides and both together. |

The fixed current user is separate from the generated profiles in #284. The five selected setting rows, two configuration fields and #254 active theme controls remain intact. Only the group string in the response is verified. Its interpretation in Admin, the remaining catalogs and response composition stay open.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and the [read-only reference](../../docs/reference.md). In Node, load data/settings, data/labs, data/config, data/site, data/current-user and index from the pinned fixtures directory. Remove local imports and export prefixes, strip TypeScript types and evaluate in a fresh VM context. Call siteResponse, currentUserResponse and settingsResponse. Keep only meta from the settings response. Load the host file separately with structuredClone available. Take JSON snapshots to compare across contexts.

Use the reserved site URL and synthetic user ID, name, slug, email, profile URL and role ID from the host literals on both sides. Compare every key and value, then repeat after the edits in the table. No endpoint or real identity is needed.

~~~powershell
try {
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    $env:GHOST_TEST_MACHINE_SHARE = '0'
    foreach ($mode in 'changed-boot-role','changed-boot-group') {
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

Independent review repeated the in-memory comparison and verified the exact fields, role isolation, four override combinations and consumer references. Changing Owner to Editor and swapping the first two groups each failed the intended case. These are supplemental host checks. No native acceptance suite, browser, staff action, telemetry, billing or HTTP behavior was exercised.
