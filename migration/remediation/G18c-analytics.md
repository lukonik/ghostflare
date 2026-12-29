# Analytics fixture rows and rate units

[Phase 8.5 · #262](https://github.com/lukonik/ghostflare/issues/262) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

The [host tests](../../packages/parity/host/test/analytics-builder.test.ts) translate the two [analytics cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L112-L234). They use synthetic inputs and no live services. The [local helper](../../packages/parity/host/analytics-fixture.ts) applies caller overrides after computing defaults.

## Expected and observed

| Input | Pinned Ghost and local builders |
| --- | --- |
| KPI by date, location, post growth, attribution and subscription | Required fields remain intact, incidental counts default to zero and lists keep input order. TypeScript checks all eleven input shapes, the KPI input type and the rejection of a count alone for many. |
| 400 opens and 60 clicks from 1,000 recipients | The newsletter rows use 0.4 and 0.06. The post rows use 40 and 6. With no denominator the rates become zero on newsletters and null on posts. |
| Missing click fields on the newsletter summary | Both stay absent until a count or rate is provided. A rate alone adds a zero count. |
| Missing opens on a post with recipients | The rate is null. Explicit zero opens yield zero. Missing clicks on a sent top post default to zero. |
| Free and paid counts | Both post totals sum the two. A supplied zero total or null rate overrides the derived result. |
| Subscriber values | The supplied array keeps its identity. Two default arrays are independent. |

## Reproduce

Verify the [pin](../../docs/reference.md) and [workspace](../../docs/workspace.md). For a direct comparison with Node 26.15.0, read the pinned [factory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts) and [analytics builders](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/analytics.ts) in that order. Remove import lines and export prefixes in memory. Use stripTypeScriptTypes and runInContext in a fresh Node vm context. Run the six runtime cases first with the pin. Compare the complete single rows and two-element lists from each builder with the local results using structuredClone on the cross-context output. Repeat with denominators 1,000, zero, three and omitted, two opens and one click. Check identity within each context before cloning.

~~~powershell
pnpm --filter @ghostflare/parity typecheck
try {
  $env:GHOST_TEST_MACHINE_SHARE = '0'
  $env:TEST_WORKERS_COUNT = '1'
  foreach ($mode in 'changed-analytics-rate','changed-analytics-override','changed-marker','changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
  }
  foreach ($count in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $count
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT, Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

Changing a copied newsletter click rate from 0.06 to 6 and an explicit member delta from 0 to 12 each failed one case on the pin and locally. Each prior control also produced exactly one failure. All 47 restored host checks passed at both limits. The [discovery probe](G18c-admin-fixtures.md#reproduce) found seven host files with worker limits 4, 2, 1 and 2. The publication suite remained separate and serial.

Independent review strengthened the negative type check to catch a numeric overload directly. Required input checks run at compile time. Other builders, dispatchers, subscriber data, dashboards, rendering and runtime input validation remain outside this comparison.
