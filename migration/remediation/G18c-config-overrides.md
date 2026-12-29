# Extra configuration fields at Admin startup

[Phase 8.5 · #301](https://github.com/lukonik/ghostflare/issues/301) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17, #249, #293 and #297.

[Admin startup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/render-admin-app.tsx#L55-L62) applies labs first. It passes an autosave delay to [composeConfigBootOverrides](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot-composition.ts) when the delay is defined, including zero. The [host helper](../../packages/parity/host/boot-composition.ts) uses the existing [projected responses](G18c-boot-responses.md) and leaves the [six labs examples](G18c-boot-composition.md) unchanged.

## Expected and observed

The pinned helper and the [host checks](../../packages/parity/host/test/boot-composition.test.ts) agreed in memory.

| Input | Result |
| --- | --- |
| Missing or null config entry, absent response or undefined response | Add the requested zero delay to the canned config. Preserve a supplied 202 status. |
| Explicit null body, malformed envelope or 422 error | Preserve the exact body and status, including when a callback supplies the body. |
| Override 3,000 with 1,000 after labs | Create a fresh entry, response and config. Keep the settings entry, merged labs, markers and nested host settings by reference. |
| Replace host settings without specifying a delay | Use the entire new nested object and preserve 3,000. The caller and preceding response remain unchanged. |
| Deferred 201 response | Forward each Request once when called. Mutating a resolved delay or labs flag leaves the next result and original input intact. Both wrappers preserve a rejected error by identity. |

## Reproduce

Load the pinned fixtures and composition module as in the [labs comparison](G18c-boot-composition.md#reproduce). Apply labs to a config with an existing delay and a disabled flag. Turn the flag on, then apply the fields in the table. Compare object identity as well as the projected values. Supply two distinct Request objects without sending them. Repeat with a function that rejects and with direct and deferred malformed responses. Repeat against the host implementation.

~~~powershell
try {
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    $env:GHOST_TEST_MACHINE_SHARE = '0'
    foreach ($mode in 'changed-config-autosave','cloned-config-marker') {
      pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
    }
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT,Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

## Review and limits

A first callback assertion expected the old flag. The corrected assertion requires the explicit labs result on the second call. Independent review checked both implementations, including concurrent requests and shared nested values. The copied 60,000 ms delay failed against 1,000. An equal-valued copy of host settings failed the identity check. Each of the 22 earlier controls still failed individually at both limits. Both restored runs passed 110 checks across eighteen files. Host discovery matched the expected set at both shares and explicit limits. Serial publication discovery matched all 240 test files, including the nested fixtures.

These are additional checks of the helper. The count of translated upstream examples is unchanged. HTTP dispatch, rendering, shared views, the full catalog and actual editor timing remain separate.
