# Email-only retry after an expired signup

[Phase 8.5 · #265](https://github.com/lukonik/ghostflare/issues/265) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246 and #256.

When the owner disables Name, a reader retrying a failed signup should be able to type an email straight away. The [original Worker](https://github.com/lukonik/ghostflare/commit/dfa5b2a603791457daa229bed096b419bd5d3384) focused the heading, omitted name and requestSrc and sent autoRedirect as false.

## Reproduce

Use the [required Name setup](G16a-signup-name.md#reproduce) and a fresh publication on each visit. Build Portal into the same local $portal checkout. Leave ports 28143 and 28144 available. Use only local mail capture. Keep signed links, requests, credentials, inboxes and screenshots private. To reproduce the original differences, put the new test and [shared visit](../../packages/parity/source-signup-expiry.ts) on a disposable export of the original revision and rebuild.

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
    pnpm parity test/source-signup-no-name.test.ts --mode changed
    pnpm parity test/source-signup-no-name.test.ts test/source-signup-name.test.ts test/source-signup-expiry.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

The [signup tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/signup-flow.test.jsx#L338-L384) and [form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L554-L597) cover a disabled Name setting. The [field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/input-field.jsx#L276-L278) gives the first input focus. Compare the [signup action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L231-L245) and [link request](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L477-L520).

At 1280 × 800 and 390 × 844 the [new visit](../../packages/parity/test/source-signup-no-name.test.ts) checked the following on packaged Ghost, source-built Portal and the rebuilt Worker.

| Step | Result |
| --- | --- |
| An independent owner disables Name | The setting reads back false. Signup remains open with one default newsletter. |
| Open the unused first link after 25 hours | Redirect to the expired signup warning on Source. No member cookie, subscriber or replacement mail. |
| Choose retry and fill Email | Only Email is visible, empty and focused on entry. No Name input or warning. Email stays valid, the address is retained and the button is enabled. |
| Submit | One integrity GET returns 200, then one signup POST returns 201. It includes the same token, the address, signup type, empty name, requestSrc portal and autoRedirect true. The reader receives a different link and remains a guest. |
| Follow the new link and dismiss welcome | The member GET redirects to the successful homepage. One free profile has null name and firstname, the default newsletter, comment notifications on, announcements unset, no paid subscription and no suppression. Identity and preferences survive reload. |

The [Worker form](../../apps/worker/src/members/portal.tsx) now focuses the first signup field. Signup sends the empty name explicitly. It suppresses the standalone form referrer so the automatic return lands on Source. The request source is present on the wire. Server-side attribution remains separate. Sign-in retains its own return and code behavior.

The owner remained signed in to Admin with no member identity. The reader’s staff request returned 403. Each reader inbox had exactly the first and replacement links. Only Ghost sent setup mail and a new-member alert to the owner, as in [the original comparison](G16a-source-signup.md#owner-mail).

## Review and limits

Each client caught 48 altered observations at each width, then passed both restored visits. Independent code review identified a hidden input worth recording separately. Ghost includes a hidden phone field and a single urlHistory entry matching the stored Source history. The Worker has neither. The comparison checks the exact input names and request keys for each client. It grants no exception for these differences.

Independent visual review covered all 36 private captures in test-results/source-signup-no-name. Compare ghost, pin and worker at retry, edited, sent, welcome, recovered and reload at both widths. All 12 Ghost pairs were byte-identical. The Worker shows a stronger pink focus ring, tighter phone spacing, different placeholders and shadows, and a plain desktop backdrop with minimal navigation where Ghost retains the blurred Source page. Welcome and the recovered homepage are close, with small mobile navigation offsets. Browser focus was checked separately. Speech, whitespace, custom return paths, other fields, existing subscribers and billing remain outside this comparison.

## Signup confirmation prompt

After submission Ghost shows a small pink envelope, “Now check your email!”, timing and spam guidance and a prominent Close button. The Worker shows a large black icon, the address and Use another email. See the [pinned description and Close action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/magic-link-page.jsx#L112-L198) and [choice of controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/magic-link-page.jsx#L325-L348).

After #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246, #256 and #265, compare that intermediate signup prompt at both widths on both Ghost clients first, then the Worker. Use the expired-link retry with Name enabled and disabled. Check the visible copy, icon, address exposure, focus, controls and keyboard activation of Close. Compare the return location, guest state, independent owner and both inboxes. Check for extra requests or mail on dismissal and prove the fresh link still completes signup and survives reload. Detect changed observations, restore and retain the ordinary, required and disabled visits plus separate sign-in code entry. Keep sign-in copy, custom redirects, owner mail, attribution and other layouts separate. This is a proposed comparison.
