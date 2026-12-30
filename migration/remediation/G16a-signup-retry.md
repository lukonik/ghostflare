# Dismissing a signup failure and trying again

[Phase 8.5 · #322](https://github.com/lukonik/ghostflare/issues/322) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires [#309](G16a-signup-failure.md) and its chain through #302.

**The Worker now keeps the signup form open with a dismissible error and Retry.** Closing the notification restores Sign up and sends nothing. Both fields remain editable.

## What changed

The [Ghost action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L300-L313) sets a persistent error. The [popup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/popup-notification.jsx) clears the notice and the [form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L653-L678) chooses the action label. The [Worker form](../../apps/worker/src/members/portal.tsx) uses its existing alert and notification controls for a signup POST returning 500 without a supplied message. The accessible button uses the existing [close icon styles](../../apps/worker/src/members/email-notice.css). The newsletter picker has a separate action.

The [original comparison](G16a-signup-failure.md#comparison) reproduced three failures at each width on the original Worker. It displayed a different inline message, had no dismissal button and retained Sign up. The new [paired test](../../packages/parity/test/source-signup-failure.test.ts) requires the same behavior on packaged Ghost 6.85.0, the source-built Portal and the Worker in both strict and default modes.

| Step | Result on all three clients at 1280 × 800 and 390 × 844 |
| --- | --- |
| Open the expired first link, follow the retry link and fill both fields | No session. The first replacement POST alone receives a local 500 with an empty object. |
| Inspect the form | “Failed to sign up, please try again”, Close notification and Retry. Focus on the document body. Both values intact. |
| Dismiss the notification | Sign up returns. No alert, additional mail, automatic request or identity change. |
| Submit once | Confirmation with Close and no code challenge or lingering error. The second link differs from the first. |
| Open the fresh link, check the Account link and reload the homepage | Same free member, newsletter, notification preferences and unsuppressed address. The staff and member sessions remain independent. |

The [sequence checks](../../packages/parity/source-signup-expiry.ts) require each submission's integrity response, both replacement bodies and the expired and fresh exchanges. The Owner inbox retains the measured difference in setup and new-member mail. Attribution history and profile read counts also remain distinct.

## Reproduce

Use the [frozen workspace and pinned client builds](G16a-signup-spaces.md#reproduce) and local captured mail. Leave ports 28255 and 28256 free. For the original strict failure use the [pre-fix revision](https://github.com/lukonik/ghostflare/commit/f048f7a01f5d2530bbf5dfa5df0ef5af6b5c16d3) and its diagnostic test. Run the following on the corrected revision with the source-built Portal directory in `$portal`. Keep screenshots, credentials, links, codes and logs private.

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
    if ($site -eq 'worker') { pnpm build }
    pnpm parity test/source-signup-failure.test.ts --mode strict
    pnpm parity test/source-signup-failure.test.ts --mode changed
    pnpm parity test/source-signup-failure.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER,Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Each changed run caught 65 altered observations per width. All six restored visits passed. Independent review checked the interception, dismissal, request sequence, supplied messages, validation and identity checks. A supplemental Worker browser check showed that the warning persisted past 3.2 seconds. Clicking Retry without dismissing sent exactly one additional request. Supplied error text, an empty 403, an aborted request and a sign-in failure kept their prior behavior.

Independent visual review covered 42 private captures. The alert, action, dismissal, confirmation and Account link agreed. The Worker alert was about two pixels shorter. On the phone the warning covers part of the heading and the dialog close control while its own close icon remains visible. The desktop backdrop, dialog height, input placement, placeholder and focus styling still differ. Browser assertions establish focus and request behavior independently of those stills.

Keep actual delivery failures, other status codes, multiple simultaneous requests, Owner mail, attribution, surrounding layout and wider Portal behavior separate. No API, billing or delivery change and no exception.
