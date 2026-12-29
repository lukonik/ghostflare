# Email validation on an expired signup retry

[Phase 8.5 · #287](https://github.com/lukonik/ghostflare/issues/287) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246, #256, #265, #274 and #281.

The [pinned signup form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L446-L492) checks [required values before email syntax](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/form.ts#L11-L39). It recomputes warnings on submission. On the [original Worker](https://github.com/lukonik/ghostflare/commit/5c303dbfd0b73e8f47eb476fc0d842a9294779ef), the browser focused Email after both refusals. The native popup left no inline warning, invalid field marker or red border.

The [Worker form](../../apps/worker/src/members/portal.tsx) keeps the required email input. A signup-only invalid event handler suppresses the popup and displays the warning beside Email. The field describes its error using a linked alert. The [error style](../../apps/worker/src/members/portal.css) is shared with Name. Native validation still blocks submission. Sign-in retains its own behavior.

## Expected and observed

The [browser visit](../../packages/parity/test/source-signup-email.test.ts) opens a first signup link after 25 hours, follows the retry action and enters a valid name. The publication is open, with Name enabled and one newsletter. The comparison uses a fresh publication at each width and checks the initial focus on Name.

| Step | Warning | Focus |
| --- | --- | --- |
| Submit without an email | Enter your email address | Sign up |
| Type an address without an at sign | Enter your email address | Email |
| Submit the malformed address | Invalid email address | Sign up |
| Enter the valid local address | Invalid email address | Email |
| Submit the correction | None, confirmation with Close and no code field | Document |

Both Ghost clients and the corrected Worker retain both values. At each of the four pre-confirmation checks the warning and border are red, Email is marked invalid and both inputs remain editable. The visit stays on the same form. No same-origin browser request, new message, member or member cookie appears before the valid submission.

The valid submission makes one integrity request and one signup request. The [shared checks](../../packages/parity/source-signup-expiry.ts) compare the request fields with the [pinned client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/api.js#L477-L520), including the actual integrity value, Portal source and automatic return. Ghost also sends URL history. The Worker omits it. Keep that attribution difference open.

Only the replacement link establishes a reader session. The first and replacement inbox observations remain separate from the Owner’s messages. The Owner retains staff access and the reader has none. After exchange and reload there is one free member with the expected identity, default newsletter, comment notifications, null announcements preference and unsuppressed email.

## Reproduce

Use the [frozen setup and both Portal clients](G16a-signup-spaces.md#reproduce) and free ports 28149 and 28150. Keep the local mailbox, link, responses, captures and session material private. Build the Worker first. To reproduce the original failures apply only the parity file and its helper to the original revision in a disposable checkout.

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
    pnpm parity test/source-signup-email.test.ts --mode changed
    pnpm parity test/source-signup-email.test.ts
    pnpm parity test/source-signup-spaces.test.ts test/source-signup-name.test.ts test/source-signup-no-name.test.ts
    pnpm parity test/source-signup-confirmation.test.ts test/source-signup-expiry.test.ts
    pnpm parity test/source-signup.test.ts test/email-signout.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER,Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
~~~

## Review and limits

The first color sample caught the border transition on Ghost. The comparison now waits for the input’s active animations to finish before reading the computed color. The original Worker failed fourteen assertions per width, including four Worker-specific checks of the linked alert. Each client detected 80 altered observations per width. All six restored visits passed. Independent review of all thirty private images found identical packaged and source-built Ghost views in each of the ten pairs. On the Worker, the Email field has a pink outer focus ring while editing and a different placeholder when empty. At 390 pixels the Name field and submit button start about 14 and 11 pixels higher, with the sign-in row about five pixels lower. At 1280 pixels the card extends about 22 pixels lower. Type, button color and shadow also differ. Confirmation text and Close align closely. The underlying desktop pages differ, limiting comparison outside the form. The browser checks establish actual focus and URL, which the captures alone cannot show.

Independent code review identified a warning that remained when the same Portal address switched from signup to sign-in. A separate Worker regression submits a malformed address, changes the publication to invite-only as Owner and dispatches a focus event. Before the correction the alert, invalid marker and description persisted on sign-in, even after a native validation attempt. The form now shows them only while the active screen is signup. The corrected visit keeps the URL, native focus, email type mismatch and validation message. No signup or integrity request occurs. This Worker safeguard runs only in normal mode. It makes no claim about Ghost during live policy changes.

Keep other email formats, hidden phone, attribution, custom redirects, owner notifications, existing subscribers and surrounding layout separate.

## Both fields empty

The pinned form checks each required field on the same submission. Native email validation on the Worker can run before the form submission handler that checks Name. Compare both fields empty on a fresh expired retry. Enter only a valid Email, submit, then enter a valid Name and complete signup. Check the exact warnings on submission and during edits, focus, retained values, network and mailbox boundaries, confirmation and durable identity at both widths. This case has no result yet.
