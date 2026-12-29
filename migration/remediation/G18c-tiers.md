# Synthetic tiers and independent benefits

[Phase 8.5 · #279](https://github.com/lukonik/ghostflare/issues/279) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

## Reproduce

Use the [host setup](G18c-admin-fixtures.md#reproduce). Run the pinned [Silver Tier example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L100-L105) first. Use Node to strip TypeScript in memory from [the factory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts), [utilities](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/utils.ts) and [tier builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/tier.ts), omitting imports and export modifiers. Supply Date and Date.now at 2026-01-02T03:04:05.000Z and the synthetic generators from the [local test](../../packages/parity/host/test/tier-builder.test.ts). Reset the generators between the pinned and [local implementation](../../packages/parity/host/tier-fixture.ts). Compare standalone and overridden rows, ordered batches and a fresh row after mutations. Use the [member discovery procedure](G18c-members.md#reproduce) including both nested publication fixtures.

~~~powershell
try {
  $env:GHOST_TEST_MACHINE_SHARE = '0'
  pnpm --filter @ghostflare/parity typecheck
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    foreach ($mode in 'changed-tier','changed-member','changed-post','changed-comment','changed-analytics-rate','changed-analytics-override','changed-marker','changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
      pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
    }
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT, Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

| Case | Result |
| --- | --- |
| New tier | Fifteen fields. The first ID is 695735a50000000000000001. Both ISO timestamps equal the fixed clock. Amber Tier has slug amber-tier-abc123, null description and welcome page, active true, paid type, public visibility, no trial, usd currency, prices 500 and 5000 and empty benefits. |
| Shallow overrides | Silver Tier retains the generated slug. A monthly override of 701 leaves yearly at 5000. A yearly override of 8000 leaves monthly at 500. Free type alone retains the prices. Zero prices, false activity, replacement description, welcome page and supplied benefits are preserved. |
| Generation | Even when replacing both ID and slug, the generator requests 16 lowercase hex digits without a prefix and six suffix characters. Explicit replacements keep order and consume defaults. Numeric overrides receive indexes 0 and 1. |
| Isolation | Supplied benefits retain identity. Mutating default benefits on explicit, indexed and standalone rows leaves other and subsequent defaults empty. Empty batches call no generator or callback. |
| Altered copy | Only the copied yearly price changes to 701. The comparison fails and the source row retains 5000. |

## Review and limits

Independent review requested evidence that empty batches skip all generators. A second review requested a generator check when name, slug and ID are all supplied. The test now requires one adjective call as well. The empty checks include the clock, adjective, hex, suffix and callback, followed by a count-only batch. On the [assigned base](https://github.com/lukonik/ghostflare/commit/acd83cb0418d11e286b7c7059f4191674d14d7c7) eleven changed modes failed once apiece at each limit and both restored runs passed 64 tests. Discovery found ten host files and all 228 serial publication files. That base preceded the [member addition](G18c-members.md). No random-distribution, persistence, checkout, subscription, entitlement or payment behavior is inferred.

On the integrated tree the two direct comparisons matched and caught the changed copy. All twelve controls each failed one test with 68 passing at both limits. Restored runs passed 69 tests each. The eleven host files remained separate from all 230 publication files at [ee5acaa](https://github.com/lukonik/ghostflare/commit/ee5acaa8b40431f4466cbf879ea014633d7bc40c), including the two nested fixtures. Discovery matched every path, with host maxima 4, 2, 1 and 2 and one serial publication worker. Type checks, lint and format checks passed.
