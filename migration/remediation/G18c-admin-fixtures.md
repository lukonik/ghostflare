# Admin boot fixtures and host test limits

[Phase 8.5 · #249](https://github.com/lukonik/ghostflare/issues/249) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7 and #17.

At [1e4fb25](https://github.com/lukonik/ghostflare/commit/1e4fb25335eb21e8f1b18cefb614878c824bb54a), the [host project](../../packages/parity/host/vitest.config.ts) discovered exactly two files. The [browse fixtures](G18c-envelopes.md) add a third and six more cases. Use the original revision for the 18-test count below. It exercises synthetic Admin settings, config and test concurrency on the host. The [publication project](../../packages/parity/vitest.config.ts) keeps file parallelism disabled and its existing discovery pattern.

## Reproduce

Use Node 26.15.0, the [verified Ghost checkout](../../docs/reference.md) and the [frozen workspace install](../../docs/workspace.md). From the repository root in a fresh shell, run the commands below. The changed run should fail once at `settings.title`. The restored run should pass 18 tests.

```powershell
try {
  $env:TEST_WORKERS_COUNT = '1'
  pnpm --filter @ghostflare/parity exec vitest list --config host/vitest.config.ts
  pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode changed
  $env:TEST_WORKERS_COUNT = '2.9'
  pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT -ErrorAction SilentlyContinue
}
```

To reproduce the pinned observations, load the [fixture functions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/fixtures/index.ts) in an isolated Node process. The probe stripped TypeScript types and imports in memory, supplying the original data from `data/settings.ts`, `data/config.ts` and `data/labs.ts` in the same VM context. Only settings and config were called. Apply the cases in [boot.test.ts](../../packages/parity/host/test/boot.test.ts) to the corresponding keys. Change the copied title to “Changed title” and check that the original remains “My Site”.

For worker limits, evaluate the [pin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/tools/configs/test-workers/index.ts) with the core, memory and environment values from [workers.test.ts](../../packages/parity/host/test/workers.test.ts). To check actual discovery, start a fresh Node process in `packages/parity`. Override `os.availableParallelism`, `os.totalmem` and `process.constrainedMemory` there only, call `syncBuiltinESMExports()` and create Vitest with `config: "host/vitest.config.ts"` and `watch: false`. Check `globTestSpecifications()` and `config.maxWorkers`, then close the instance. The mock provides 16 cores, 32 GiB of host memory and a 3 GiB limit.

## Expected and observed

The pinned [fixture tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/fixtures.test.ts#L13-L66) and the local [builder](../../packages/parity/host/boot-fixture.ts) agree on the selected fields. A title override leaves the description unchanged. The labs option wins over the settings map. Both surfaces report the same five defaults and the same overridden flag, serialized in settings and as an object in config. Clearing a response leaves a sibling and the next build intact. Mutating blocked domains in one response or the caller's array does not affect the other copy.

| Machine share | Explicit count | Pin and local helper | Resolved host project maximum |
| --- | --- | --- | --- |
| 1 | unset | 4 | 4 |
| 0.5 | unset | 2 | 2 |
| 0 | 1 | 1 | 1 |
| 0 | 2.9 | 2 | 2 |

[Admin’s settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/vitest.acceptance.config.ts) use half a GiB per worker and computed bounds of two and eight. A positive whole count after flooring bypasses share validation and bounds. Smaller or invalid overrides fall back to calculation. Invalid shares then throw. The [host helper](../../packages/parity/host/test-workers.ts) also checks CPU and memory bottlenecks separately. The table measures configured maxima. Only two test files were available.

## Review and limits

Independent review caught an isolation check that cleared only a clone. A builder returning a shared default array passed it. Clearing the actual response now detects that defect. The copied title failed at the intended field with the other 17 tests passing. All 18 passed after restoration. Integration review also found that local code consulted host memory before honoring an explicit count. It now defers host probes and falls back to total memory when the constraint probe is unavailable. With that probe removed in a separate process, the pin and local code both returned one worker with the override and eight without it. The integrated discovery check found only `boot.test.ts` and `workers.test.ts` for all four rows. Vite warned about a future native config loader and the extensionless helper import. The current workspace loader passed.

This partially translates `fixtures.test.ts`. The active-theme case, remaining boot fields and metadata, `builders.test.ts` and `envelopes.test.ts` were open at this revision. These measurements do not establish browser capacity or runtime application parity. Keep the [publishing comparison](../sessions/phase-4.md) and [pilot](../sessions/phase-6.md) separate.
