# Submitting both signup fields empty

[Phase 8.5 · #296](https://github.com/lukonik/ghostflare/issues/296) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246, #256, #265, #274, #281 and #287.

[Batch 206](https://github.com/lukonik/ghostflare/blob/7550694160d0ea8748a81a6daaf5d4dd7a8868ba/migration/sessions/phase-8.5.md#resume) identified a case outside [Email validation with a valid Name](G16a-signup-email.md). Ghost [validates every field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/form.ts#L11-L39) on the [same submission](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L446-L516). Native email validation on the original Worker stopped the submit handler before it could check Name. It showed only the Email warning.

The [signup form](../../apps/worker/src/members/portal.tsx) now checks the raw Name in the invalid email handler. An absent input differs from an empty one. Spaces retain the [existing behavior](G16a-signup-spaces.md). The email input remains required. Sign-in still uses native validation.

## Expected and observed

At 1280 and 390 pixels, the [browser visit](../../packages/parity/test/source-signup-empty.test.ts) opens an unused first signup link after advancing the isolated publication by 25 hours. The publication permits free signup, shows Name and has one newsletter. Retrying focuses the blank Name field.

| Action | Visible warnings in order | Focus |
| --- | --- | --- |
| Click Sign up with both inputs empty | Enter your name, Enter your email address | Sign up |
| Type a valid email | Both warnings remain | Email |
| Click Sign up again | Enter your name | Sign up |
| Type a valid name | Enter your name | Name |
| Click Sign up with both inputs valid | None, confirmation with Close and no code entry | Document |

The packaged and source-built Ghost clients and corrected Worker agree. Each warning marks its input invalid with a red border. Worker alerts also identify the field through its description. Entered values remain editable. Before correction there is no new same-origin browser request, message, member record or reader session.

The [shared retry checks](../../packages/parity/source-signup-expiry.ts) require one integrity request and one replacement signup with the submitted name and email, the returned integrity value, Portal source and automatic return. Ghost includes URL history. The Worker omits it. The two reader links differ. The Owner inbox is checked separately. Only the replacement link establishes membership. The Owner retains staff access and the reader gains none. Exchange and reload return the same free identity with one newsletter, comment notifications on, null announcements preference and unsuppressed email.

## Reproduce

Follow the [frozen setup and both Portal builds](G16a-signup-spaces.md#reproduce) with ports 28151 and 28152 free. For the original six failures per width, run just the new test over a disposable build of [7550694](https://github.com/lukonik/ghostflare/commit/7550694160d0ea8748a81a6daaf5d4dd7a8868ba). Keep links, messages, captures and local sessions private.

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
    pnpm parity test/source-signup-empty.test.ts --mode changed
    pnpm parity test/source-signup-empty.test.ts
    pnpm parity test/source-signup-email.test.ts
  }
} finally {
  Remove-Item Env:PARITY_PORTAL_BUNDLE,Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Keep the [adjacent visits](G16a-signup-email.md#reproduce), including spaces, disabled and required Name, confirmation and Close, expiry, ordinary signup and independent code entry. Each changed visit caught 84 altered observations per width, including reordered warnings, focus, values and extra requests. The original Worker failed on the missing Name message, field state and linked alert both before and after typing Email. The corrected visits passed at both widths.

## Review and limits

Independent code review checked the field lookup, sign-in boundary and recovery assertions. Independent visual review covered all thirty private views. The same two warnings appeared in order and the same one cleared. The Worker shows a pink outer ring while editing each field. The input placeholder, button color and height, close icon and footer position differ. The desktop card ends about 22 pixels lower on the Worker. Its phone form starts around 13 pixels higher. Confirmation text and layout align closely. Static captures do not establish focus or request counts.

The Worker desktop backdrop lacks the blurred Source content. The first source-built desktop captures showed a right-edge strip and the dialog about 30 pixels to the left. Independent review of the five repeated desktop views found neither difference. All ten source-built Ghost views matched packaged Ghost byte for byte on the integrated run.

Attribution, Owner mail, other addresses, hidden phone, custom redirects, existing subscribers and surrounding layout remain separate.

## Submit by keyboard

The [pinned input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/input-field.jsx#L334-L345) forwards key events to the [signup handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L531-L536). Clicks do not establish where focus remains after Enter. Compare Enter in an empty Name field, a second Enter after typing a valid Name, then Enter after typing a valid email. At both widths check warning order, persistence, clearing, focus, no premature requests, exactly one replacement, confirmation, both inboxes and the durable profile. This keyboard sequence has no result yet.
