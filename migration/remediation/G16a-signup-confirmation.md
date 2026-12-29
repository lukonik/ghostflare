# Closing the signup confirmation on Source

[Phase 8.5 · #274](https://github.com/lukonik/ghostflare/issues/274) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246, #256 and #265.

A reader who retries an expired signup can dismiss the confirmation before using the new link. The [pinned prompt](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/magic-link-page.jsx#L112-L198), [Close action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/magic-link-page.jsx#L393-L395), [dismissal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L70-L95) and [test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/unit/components/pages/magic-link-page.test.jsx#L48-L68) distinguish signup from entering a sign-in code.

## Reproduce

Use the [Name comparison setup](G16a-signup-name.md#reproduce), a local Portal build in $portal and free ports 28145 and 28146. Use only disposable publications with local capture. Keep captures, inboxes, credentials, tokens and signed links private. To reproduce the first failure, apply just the [new visit](../../packages/parity/test/source-signup-confirmation.test.ts) and [shared helper](../../packages/parity/source-signup-expiry.ts) to an isolated copy of the [original revision](https://github.com/lukonik/ghostflare/commit/ebacab2a571996a4f831f8b4828cf695e159c328) and rebuild.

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
    pnpm parity test/source-signup-confirmation.test.ts --mode changed
    pnpm parity test/source-signup-confirmation.test.ts
    pnpm parity test/source-signup-name.test.ts test/source-signup-no-name.test.ts test/source-signup-expiry.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

Use 1280 × 800 and 390 × 844 with Name enabled and disabled. On each open publication with a single newsletter, request the first signup link, advance the member clock by 25 hours, use the refused link and choose retry on Source. The test tracks both a guest and an independent owner.

| Step | Packaged Ghost, source-built Portal and corrected Worker |
| --- | --- |
| Submit | One integrity read and one signup request. A second signup message arrives. No new subscriber, member cookie or staff access. |
| Read the prompt | An accent envelope occupies 44 × 24 pixels. The heading says “Now check your email!” and the guidance explains the link and checking spam after three minutes. The address, code input and links are absent. |
| Use the keyboard | The document starts focused. Tab reaches Close popup, then Close, both with visible outlines. The enabled accent action measures 416 × 42 on desktop and 334 × 42 on mobile. |
| Press Enter | The prompt and warning disappear. The browser adds one history entry at the publication root. Sign in and Subscribe are available. Both inboxes and the empty member list are unchanged. |
| Use the new link and reload | The link differs from the first. One free member persists with the submitted name and first name or null for both, the single newsletter, comment notifications on, updates unset, no suppression and no paid subscription. The owner stays signed in separately. |

The original Worker failed all four visits. It exposed the address, used a dark 40-pixel icon, omitted the timing and spam guidance and did not support the observed keyboard dismissal. The first correction still skipped the corner button after Sign up disappeared. The [Portal change](../../apps/worker/src/members/portal.tsx) remounts that button with the new prompt. The [styles](../../apps/worker/src/members/portal.css) restrict the new layout to signup. Sign-in code entry stays separate.

The changed mode detected 56 altered observations per visit with Name enabled and 60 with it disabled. Each client failed all four changed visits and passed all four restored visits, including separate checks on the original and replacement messages.

## Independent review and limits

The two Ghost clients produced twelve byte-identical pairs. Independent review of all 36 private views found matching phone prompts and focus outlines. In the first desktop captures the 480-pixel panel started at x=370 on Ghost and x=400 on the Worker, both at y=32. The reviewer inspected the changed views on the integrated run. Both Ghost clients placed the panel at x=400 and the earlier 30-pixel clear strip disappeared. All twelve rebuilt Worker images matched the reviewed ones byte for byte. Ghost overlays the page while the Worker uses a separate document. The closed phone navigation sits about 6–7 pixels lower on the Worker and the desktop email field appears darker.

Ghost dismisses in place. On the Worker, Close validates the home referrer and loads the homepage and a font. Neither client issues another membership request during dismissal. The request assertion covers same-origin traffic only. Code review flagged that without a referrer the standalone page can clear its fragment without returning home. That case was not exercised. Custom returns, the hidden phone field, attribution, different profile read counts, [owner setup mail and alerts](G16a-source-signup.md#owner-mail), other inputs, existing subscribers, billing and surrounding layouts remain open.

## Spaces in the signup name

The [validation helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/form.ts#L10-L39) checks the raw field and the [signup action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L231-L245) trims before sending. Compare three spaces alone and a name with outer and internal spaces on the same retry with Name enabled. Check warnings, focus, request count and submitted name, both inboxes, prompt, owner and guest states and exact stored name, first name and preferences after signup and reload. Keep both widths and clients. This is a proposed comparison, with no result claimed here.
