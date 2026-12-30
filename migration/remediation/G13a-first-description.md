# Saving the first publication description

[Phase 8.5 · #329](https://github.com/lukonik/ghostflare/issues/329) · 30 December 2026 · [G13a](../gaps.md#g13) · Stories 1, 2, 23 and 26 · Requires [#311](G13a-setup-description.md) through #43.

**First setup now refuses an oversized description before creating the Owner.** A valid retry with the same credentials saves the trimmed text. The Worker still sends no welcome message to the local inbox.

## Why the first request matters

The [original comparison](G13a-setup-description.md) passed on Ghost 6.85.0. The original Worker accepted 201 letters, configured the site with the default description and refused the valid retry. The first three differences were the invalid response, resulting state and retry response. Six more concerned the saved site and inbox across two publications at three checkpoints.

Ghost’s [setup schema and settings write](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/setup.ts) trim the optional description before counting characters. The [pinned setup tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/setup.test.ts#L85-L116) check the validation boundary. The [Worker handler](../../apps/worker/src/auth/owner.ts) uses the same length check before hashing the password. It supplies the text or uses the existing default in the database batch that inserts the publication, Owner and account. The configured-site guard still runs first.

## Expected and observed

The [paired comparison](../../packages/parity/test/setup-description.test.ts) starts seven empty publications on each target. All seven agreed on the response, setup availability, title and description.

| Input or step | Both sites |
| --- | --- |
| 201 letters | 422 with property `body.setup.0.description`, no returned user, original site, setup still open and inbox empty |
| Retry with 200 letters and a trailing space | 201 with Owner and exactly 200 letters saved |
| Same valid input on a fresh site | 201 and the same trimmed text |
| 199 letters and a supplementary character, or 199 letters and a heart with variation selector | An additional letter gave 422. Each retry without that letter succeeded and retained the full sequence. |
| Omitted, null or spaces only | 201 with `Thoughts, stories and ideas.` including the final period |
| Repeat setup with replacement values | 403 with the original title and description |
| Reopen the same storage | Setup stayed complete with both fields intact |

The inbox stays separate from the site snapshot. After every 201 the test waits up to 30 intervals of 100 ms for a message. It checks the inbox after setup, after the denied repeat and after restart. Ghost had one matching welcome per publication throughout. The Worker inbox stayed empty. The strict Worker run exposed exactly 21 welcome differences across the seven cases. The result says nothing about delivery after that window.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md), isolated local inboxes and free loopback ports 28286–28289. Leave the Worker unconfigured for its preview test. For the original nine differences run strict mode on both sites at [the previous handoff](https://github.com/lukonik/ghostflare/commit/ea869f633616a0f01acfcb86c7e4f7cc3fb29faf). Run the altered modes separately and check the failures before restoring.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
$test = 'test/setup-description.test.ts'
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') {
      pnpm build
      pnpm parity $test --mode strict
    }
    pnpm parity $test --mode changed-validation -t Reject
    pnpm parity $test --mode changed-persistence -t Trim
    pnpm parity $test
    pnpm parity test/installation.test.ts test/staff-session.test.ts test/staff-guards.test.ts test/private-signup.test.ts
  }
  pnpm --filter @ghostflare/worker exec vitest run test/worker.test.ts
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

The copied title property failed only the oversized input assertion. Replacing the copied saved description failed only the post-restart check. Both restored runs passed. The installation, staff session, API guards and private signup controls passed on each target. Chrome lost a Ghost response body during sign-in navigation in the concurrent run. The unchanged staff session test passed on a focused retry. The unconfigured Worker still served the smoke page and returned 503 for Admin setup.

## Review and limits

Independent review verified validation before writes, the atomic insert, default handling, both multibyte boundaries, the repeat guard and the separate bounded inbox checks. Concurrent first requests, combined invalid fields, theme, accent, seed content and other onboarding settings remain open. This correction changes no mail, schema, signup or account policy and approves no exception.
