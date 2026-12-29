# Required Name on a signup retry

[Phase 8.5 · #256](https://github.com/lukonik/ghostflare/issues/256) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #210, #211, #227, #240, #241, #242, #245 and #246.

After an expired first signup link, a reader can try again from the warning on Source. With Name enabled, a valid email alone should leave the form open and send no replacement. The original Worker went straight to the email prompt and delivered another link to the local mailbox.

## Reproduce

Follow the [expired first signup setup](G16a-source-signup-expiry.md#reproduce) and [build Portal from the pin](../../packages/parity/README.md#confirm-an-email-change-after-editing-a-name). Use a new open publication, Name enabled, default newsletter, a separate owner and captured local mail on each visit. Leave ports 28139–28142 free. Run from the root with the source build in $portal. Keep all captured mail, links, responses, credentials and screenshots private.

~~~powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','pin','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'pin') {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/source-signup-name.test.ts --mode changed --reporter=verbose
    pnpm parity test/source-signup-name.test.ts test/source-signup-expiry.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
~~~

For the original behavior, use a disposable export of [4df9c3a](https://github.com/lukonik/ghostflare/commit/4df9c3a9bc28abc782175be195a46ee52876e8c4), add only the comparison and its parity helpers and rebuild. At 1280 × 800 and 390 × 844 the Worker initially focused the heading. Clicking Sign up with no name caused an integrity request and a new signup request before the form disappeared. No session or member existed yet.

## Expected and observed

The [signup page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L554-L597) puts Name first when enabled. The [validator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/form.ts#L11-L28) checks the raw value before signup. The [input field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/input-field.jsx#L290-L305) exposes the error. The [new visit](../../packages/parity/test/source-signup-name.test.ts) adds refusal and correction to the [successful signup flow](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/signup-flow.test.jsx#L233-L282).

| Reader action | Packaged Ghost, source-built Portal and corrected Worker |
| --- | --- |
| Follow the unused first link after 25 hours and choose retry | Guest on a blank form with focus on Name. Both fields are editable. |
| Fill Email only and click Sign up | Focus stays on the button. “Enter your name” appears above the right edge of Name. Its text and the invalid field border are red. Email stays valid and retains the address. |
| Type a name | Focus returns to Name. The validation message and invalid state persist. No page change, same-origin browser request, new mail, member or member session during either step. |
| Submit again | A single integrity request and signup request return 200 and 201. The reader receives a different link. The profile still does not exist. |
| Follow the new link and dismiss the welcome | One free member with the entered name, default newsletter, comment notifications on, announcements unset, no paid subscription and no suppression. Account survives a quiet homepage reload. |

The [Worker form](../../apps/worker/src/members/portal.tsx) checks the visible required field before advancing. It links the live message to Name and keeps the focus outline visible during edits. No API validation or token behavior changed. The [shared visit](../../packages/parity/source-signup-expiry.ts) checks the owner independently and denies the reader’s staff request with 403. Both inboxes retain the [owner notification difference](G16a-source-signup.md#owner-mail).

## Independent review and limits

The focused comparison caught 55 altered observations at each width on each client and passed both restored visits per client. The ordinary [expiry and retry](G16a-source-signup-expiry.md) still submits a valid name immediately. Independent code review checked that the shared helper preserved those assertions. The guard applies to the shared signup form before newsletter selection. The Worker adds an alert role, an accessible description and a visible outline. Spoken output was not tested.

Independent visual review found all 42 private captures in test-results/source-signup-name. Compare ghost, pin and worker with suffixes retry, empty, edited, sent, welcome, recovered and reload at each width. All 14 pairs of Ghost captures were identical. The tests verified the active element within each client document separately. The Worker shows a stronger focus ring on retry and edit. The phone fields start about 14 pixels higher. The desktop card ends about 22 pixels lower. Email placeholders, typography, shadows, account controls and small navigation offsets differ. The Worker opens a standalone form over a plain backdrop where Ghost retains the Source page. Surrounding desktop page layouts are not equivalent.

On sent, Ghost shows a pink envelope, spam and timing guidance and a prominent Close button. The Worker shows the address, a different icon and Use another email. That intermediate screen remains open separately from #256. Keep owner mail, whitespace, other field configurations, returning subscribers, timing and billing separate. No exception approved.

## Retry with Name disabled

On the [pinned signup page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L554-L597), the first visible field receives focus even when Name is disabled. The Worker currently looks for Name before falling back to the heading. [Subscription controls](../../packages/parity/test/subscription-controls-api.test.ts) exercises the setting, leaving the expired-link retry and the resulting profile to compare.

After #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246 and #256, set portal_name to false as the owner on fresh open publications with one default newsletter. Use both Ghost clients first and then the Worker at both widths. Follow the expired first signup link and retry with only the email field. Compare field visibility, focus, absence of a Name warning, exact request sequence and whether the name is omitted or sent. Complete the fresh link. Check the reader and independent owner, saved name, membership, notifications, newsletter, both inboxes and reload. Detect altered observations and retain the enabled and ordinary visits. Keep whitespace, other fields and the intermediate email prompt separate. This is a proposal based on source, with no result claimed.
