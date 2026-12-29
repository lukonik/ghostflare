# Automation list rows and independent statistics

[Phase 8.5 · #280](https://github.com/lukonik/ghostflare/issues/280) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

## Reproduce

Use the [host setup](G18c-admin-fixtures.md#reproduce). Run the [pinned example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/builders.test.ts#L107-L110) first. Strip TypeScript in memory with Node from the [factory](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts), [utilities](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/utils.ts) and [automation builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/automation.ts), omitting imports and export modifiers. Supply Date.now for 2026-01-02T03:04:05.000Z. Use the [test inputs](../../packages/parity/host/test/automation-builder.test.ts) for the adjective, noun, sentence, hexadecimal digits and suffix. Reset between runs. Compare the pin and [local builder](../../packages/parity/host/automation-fixture.ts) twice, mutating the statistics before building a fresh row. Use the [discovery checks](G18c-members.md#reproduce) with both nested serial fixtures.

~~~powershell
try {
  $env:GHOST_TEST_MACHINE_SHARE = '0'
  pnpm --filter @ghostflare/parity typecheck
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    foreach ($mode in 'changed-automation','changed-tier','changed-member','changed-post','changed-comment','changed-analytics-rate','changed-analytics-override','changed-marker','changed-tag','changed-theme','cloned-diagnostics','changed-next','changed') {
      pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
    }
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT,Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

Both direct comparisons agreed. The six fields were id, name, description, slug, status and stats. The ID combined the clock in seconds with sixteen lowercase hexadecimal digits without a prefix. The name kept the exclamation mark and two spaces between Blue and Sky. The generated slug was bright-blue-sky-flow-abc123. The description was Example. The inactive row had no outer timestamps. Its optional statistics were present with a null last run and zero total and in-progress counts.

The active and archived overrides held. A replacement name retained the generated slug. Supplying a statistics object preserved its identity. Generators ran even for overridden fields. Explicit lists preserved order, callbacks received indexes zero and one and empty inputs consumed no values. Changing a default total left siblings, count-only lists and later calls independent. Changing the copied total to one failed while the original stayed zero.

## Review and limits

Independent review checked the defaults, reference identity, ordered overrides and the changed copy. On the [assigned base](https://github.com/lukonik/ghostflare/commit/acd83cb0418d11e286b7c7059f4191674d14d7c7) both limits passed 61 tests with eleven altered controls failing once per limit. Discovery found ten host and 228 serial publication files. This preceded the member and tier additions. No native upstream suite, random distribution, automation execution, scheduling, persistence or sending was tested.

On the integrated tree all thirteen changed modes failed exactly once each at both limits, with 72 other tests passing. Each restored run passed 73 tests. With a simulated 16 CPUs, 32 GiB total and 3 GiB constrained, full and half shares selected four and two workers. Explicit counts 1 and 2.9 at zero share selected one and two. Discovery matched the exact twelve host files and all 231 serial publication files, including both nested fixtures, with one publication worker. The existing Vite warning for the extensionless test-workers import did not change discovery. Types, lint and formatting passed.
