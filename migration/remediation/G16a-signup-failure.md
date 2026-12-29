# Retrying a failed replacement signup

[Phase 8.5 · #309](https://github.com/lukonik/ghostflare/issues/309) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246, #256, #265, #274, #281, #287, #296 and #302.

**A single manual retry recovered on every client.** Ghost let the reader dismiss an error notification first. The Worker kept the reader on the same editable form with a different alert and no dismissal action. These differences remain open.

## Comparison

The [pinned failure handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L300-L313) sets a persistent error. The [notification](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/popup-notification.jsx) can clear it. The [signup form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L653-L678) changes its button label. The [Worker](../../apps/worker/src/members/portal.tsx) renders the error inline.

The [browser visit](../../packages/parity/test/source-signup-failure.test.ts) starts on a fresh open publication with Name enabled and one active newsletter. Request an initial signup link, advance the local clock 25 hours and open the unused link. The refusal sets no session. Follow the retry link, fill both fields and click Sign up. A one-use browser route answers only the first replacement POST with HTTP 500 and an empty JSON object. The integrity request and subsequent POSTs still use the local publication.

| Observation | Packaged Ghost and source-built Portal | Original Worker |
| --- | --- | --- |
| Message | Failed to sign up, please try again | We couldn't send the link. Please try again. |
| Error control | Close notification | No dismissal button |
| Enabled action | Retry | Sign up |
| Focus and fields | Document body, both values retained and editable | Same |
| After dismissing the notification | Error gone, Sign up restored, same focus and values | Unreachable |
| One manual click | Confirmation with Close, no error and no code input | Same |

The [request checks](../../packages/parity/source-signup-expiry.ts) require an integrity GET, signup POST and expired exchange, then an integrity GET and failed POST, then an integrity GET, accepted POST and fresh exchange. The two replacement bodies must use their own integrity response and the same name, email, signup type, Portal source and automatic return. Only Ghost includes the `urlHistory` field. No unexpected integrity request, submission, link exchange or profile read follows failure or dismissal. Neither state adds a message, member cookie or subscriber. The Owner remains staff only. The reader cannot use the staff API.

There are two distinct signup links in the reader inbox. Only the fresh exchange creates the free identity. Ghost also sends setup and new-member mail to the Owner. The Worker sends neither. The welcome leads to Account, and reload preserves the member ID, UUID, name, email, one default newsletter, enabled comment notifications, null announcement preference and unsuppressed address. Ghost reads the reader profile three times as a guest and three times after signup. The Worker makes one guest read. Independent authenticated reads check the same saved member.

## Reproduce

Use the [frozen setup and Portal builds](G16a-signup-spaces.md#reproduce). Keep ports 28255 and 28256 free. Use fresh publications, local captured mail and separate Owner and reader contexts. Keep responses, messages, credentials and images private. Run the clients serially from the repository root.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','pin','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'pin') {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    if ($site -eq 'worker') {
      pnpm build
      pnpm parity test/source-signup-failure.test.ts --mode strict
    }
    pnpm parity test/source-signup-failure.test.ts --mode changed
    pnpm parity test/source-signup-failure.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER,Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
~~~

Strict mode keeps the real Worker path and compares the three error observations with Ghost at each width. Changed mode alters copied observations, including the message, button, dismissal, focus, fields, request order, inboxes and member state. Restore by running without the mode. Retain the [keyboard and click controls](G16a-signup-keyboard.md#reproduce), [direct expiry](G16a-source-expiry.md), [welcome](G16a-named-welcome.md), [support visibility](G16a-support-visibility.md) and [delivery recovery](G16a-restore-network.md).

## Review and limits

Independent review checked the one-use interception, manual request, identity boundaries and shared success path. The dismissal check now searches the entire Portal for the accessible button so a Worker control outside the notification would be detected.

Visual review covered 40 private views at 1280 × 800 and 390 × 844. All fourteen packaged and source-built pairs matched byte for byte. On the phone the Ghost error covers much of the heading and the dialog close button. Its own close icon remains visible. The Worker shows the red alert beneath Sign in. Its initial Name outline is stronger, its Email placeholder differs and its desktop form sits over gray instead of blurred Source. Confirmation has no lingering alert. Account remains available through reload. Stills cannot establish focus, network order or inbox effects.

This test covers one browser-intercepted 500. Keep actual delivery failure, other errors, sign-in codes, attribution, Owner mail, custom redirects, concurrent attempts and layout differences separate. No runtime change or exception.
