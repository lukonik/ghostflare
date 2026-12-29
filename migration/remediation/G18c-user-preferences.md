# Saving user preferences in Admin startup fixtures

[Phase 8.5 · #308](https://github.com/lukonik/ghostflare/issues/308) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17, #249 and #293.

The pinned [Admin startup entry](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot.ts#L95-L105) echoes an edit because the client caches the returned user. The [selection rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot.ts#L121-L126) compares the method and tests the supplied API path. The [host helper](../../packages/parity/host/edit-user-preferences.ts) reuses the [synthetic current user](G18c-boot-responses.md#reproduce).

## Expected and observed

Ghost 6.85.0 and the host agreed in memory on all [twenty comparisons](../../packages/parity/host/test/edit-user-preferences.test.ts).

- Four PUT paths matched. The numeric ID, mixed word characters, and me matched, as did the suffix in /users/2/?include=rolesSuffix. The regular expression checks a prefix. Seven controls failed to match, covering POST, lowercase put, a hyphen, a preceding parameter, a different include value, a missing slash and a leading Admin prefix.
- Eight bodies returned one fresh owner. Only the first submitted user overlaid the defaults. The encoded dark preference, tour, null bio, false notification and nested extra field survived a conflicting second user. Replacement roles contained just the supplied Author. Empty roles remained empty. Missing, empty and null users and a null first user preserved the defaults. A null preference stayed null.
- Concurrent reads of the same request returned independent arrays, users and roles. Changing a role and a nested array and removing the first result left its sibling, a third read and a fresh owner intact. The original body stayed unused and its exact UTF-8 bytes, including indentation and a final newline, survived. After consumption the callback rejected with TypeError. Invalid JSON produced SyntaxError and left the original text readable.

## Reproduce

Use the [fixture loading procedure](G18c-boot-responses.md#reproduce) and replace only the six documented identity values. Evaluate the pinned editUserPreferences entry and matches function in that context. Apply the eleven method and path rows directly. For each body use a PUT Request with two-space JSON indentation and a trailing newline. Call response twice concurrently, edit one returned object and repeat. Consume the original bytes before calling again. Repeat with a single opening brace for invalid JSON. Compare JSON snapshots with the host in a separate context and check references and errors before crossing contexts. No request leaves the process.

From the [frozen workspace](../../docs/workspace.md), run the two controls and then restore at each limit.

~~~powershell
try {
  foreach ($limit in '1','2.9') {
    $env:TEST_WORKERS_COUNT = $limit
    $env:GHOST_TEST_MACHINE_SHARE = '0'
    foreach ($mode in 'changed-preferences-prefix','changed-preferences-accessibility') {
      pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode $mode
    }
    pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
  }
} finally {
  Remove-Item Env:TEST_WORKERS_COUNT,Env:GHOST_TEST_MACHINE_SHARE -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review matched 384 predicate combinations and nine valid payloads against the pin. Each altered result failed its own case. The suffix match changed to false and the dark preference reverted to null. Each of the 26 earlier modes, including both [saved view controls](G18c-shared-views.md#reproduce), also caused exactly one failure with 135 passing at each limit. Restored runs passed 136 tests in twenty host files.

Discovery found all twenty host files and no publication files. With sixteen cores, 32 GiB of memory and a 3 GiB constraint the [worker selector](../../packages/parity/host/test-workers.ts) chose four and two for full and half shares. Explicit limits 1 and 2.9 chose one and two even with a zero share. The publication runner remained serial and matched the separate publication test directory.

These supplemental comparisons do not increase the upstream example count. HTTP routing, other startup entries, persistence, real user changes, client caching and mounted Admin screens remain separate.
