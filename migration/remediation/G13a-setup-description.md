# First setup description and retry

[Phase 8.5 · #311](https://github.com/lukonik/ghostflare/issues/311) · 29 December 2026 · [G13a](../gaps.md#g13) · Stories 1, 2, 23 and 26 · Requires #43.

## Expected and observed

Ghost [trims before checking 200 characters](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/setup.ts) and saves the supplied description. The [pinned setup test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/setup.test.ts#L85-L104) checks validation. The [Worker setup handler](../../apps/worker/src/auth/owner.ts) takes the publication title and leaves the default description in place.

The [comparison](../../packages/parity/test/setup-description.test.ts) uses two empty publications per site. The first receives the oversized input and a retry. The second receives valid data first. Both start unconfigured with empty local inboxes. A separate capture process survives the publication restart.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Submit 201 ASCII letters | 422, `body.setup.0.description`, still unconfigured, original site and empty inbox | 201 with Owner and no validation property, configured with supplied title |
| Retry with 200 letters and a space | 201 with Owner and the trimmed description | 403, null property and no user |
| Same valid input on a new site | 201, exactly 200 letters persisted | 201, default description persisted |
| Try replacement setup on each configured site | 403, title and description preserved | 403, title and description preserved |
| Restart both sites | Saved title, 200 letters and one captured welcome per publication | Saved title, `Thoughts, stories and ideas.` and no captured messages |

The Ghost welcome had the subject `Your New Ghost Site` and the synthetic Owner as recipient. The test waits up to 30 intervals of 100 ms after every 201, including the Worker’s first oversized attempt. It checks again after repeat setup and restart. This observation window cannot exclude later delivery.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned Ghost 6.85.0 reference](../../docs/reference.md) with the image already local and free loopback ports 28286–28289. Keep all synthetic data, logs, captures and credentials private. Run the altered modes individually and check the failure labels before restoring.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
$test = 'test/setup-description.test.ts'
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') { pnpm build }
    pnpm parity $test --mode strict
    pnpm parity $test --mode changed-validation -t Reject
    pnpm parity $test --mode changed-persistence -t Trim
    pnpm parity $test
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review confirmed the bounded mailbox wait after every 201 and distinct altered observations. Later delivery remains unchecked. The Worker differs in nine strict observations. The first case differs on the oversized response, resulting state and retry response. Both cases differ after setup, after repeated setup and after restart. The two altered runs substitute the title property and a changed saved description. Each fails only its intended assertion. Retain the `installation` comparison for pre-setup and restart and the unconfigured Worker preview check. Theme, accent, seed content and other onboarding fields remain open.

This comparison changes no runtime behavior and approves no exception.
