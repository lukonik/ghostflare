# Dispatching analytics fixture rows

[Phase 8.5 · #288](https://github.com/lukonik/ghostflare/issues/288) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17, #249, #262 and #284.

The [pinned factory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts#L18-L52) supports optional inputs and builders with required keys. The [analytics dispatcher](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/analytics.ts#L404-L444) maps each pipe to its builder. The [Admin test helpers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/tinybird.ts#L83-L103) use that dispatcher. The [statistics helpers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/stats.ts#L88-L156) use four further builders directly.

## Expected and observed

The [host implementation](../../packages/parity/host/analytics-fixture.ts) adds thirteen builders. Together with [KPI and location](G18c-analytics.md), these cover eleven pipes and four separate rows. The [six host checks](../../packages/parity/host/test/analytics-pipes.test.ts) compare complete literals and input types. The type case runs only on the host. The five runtime cases add checks for active visitors, ordered pipe dispatch, gift counts, dated member counts and revenue, and content and referrer rows.

| Fixture group | Pinned and local result |
| --- | --- |
| KPI and location | Keep dates and locations with the existing #262 defaults and overrides. |
| Active visitors | With no context the count is zero. Numeric batches can use an index starting at zero. |
| Source, device and the five UTM dimensions | Keep each required key, start visits at zero and preserve supplied counts. The UTM keys distinguish source, medium, campaign, content and term. |
| Gift link | Visits and views default to numeric zero. Supplied numbers and strings retain their types, including the leading zero in “07”. |
| Member status and recurring revenue | Keep the date. Six status counts start at zero. Revenue starts at zero in lowercase usd. |
| Top content and post referrer | Default to Analytics post with zero visits, or three zero growth counts respectively. Omit optional metadata until supplied. |

The required builders take lists for batches. Empty lists stay empty. Input order survives dispatch. Mutating a returned row changes neither the supplied data nor a subsequent result. Type checks reject an unsupported pipe and a device key passed as a source. Several visit rows have identical runtime defaults, so the typed key checks matter.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned checkout](../../docs/reference.md). For a direct check, load the complete pinned factory and analytics files together, including the KPI builder at lines 202–207, in memory after removing the local import statements and stripping TypeScript types. Call buildTinybirdPipeRows for each key with an empty list and then two rows, a minimal context followed by an override. Repeat on the host helper using its fixture builder. For the gift pipe also include a third row with numeric overrides. Use the same dated inputs for member status and MRR, a pathname for top content and a source for the referrer. Compare the full rows before and after mutating a second result. No endpoint is needed.

~~~powershell
try {
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    $env:GHOST_TEST_MACHINE_SHARE = '0'
    foreach ($mode in 'changed-gift-visits','changed-mrr-currency') {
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

Independent review verified the typed mapping, defaults and isolation. It identified a missing KPI declaration in the original reproduction notes. The direct comparison was repeated with the complete pinned builder file and passed for all fifteen builders. Each of eighteen changed modes failed in its intended test at each worker limit. The gift string became a number and the currency became uppercase in the two new controls. Both restored runs passed all 92 tests across sixteen files. Discovery selected 4, 2, 1 and 2 host workers for the two memory shares and two explicit limits. Publication discovery stayed serial and matched all tracked and new test paths including nested files.

The pinned test-data [builder examples](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L112-L234) remain classified under #262. The new checks exercise the referenced helpers directly. No Admin acceptance suite, HTTP envelope, live provider, financial calculation or application behavior is verified by these synthetic rows.
