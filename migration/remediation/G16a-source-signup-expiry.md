# An expired first signup link on Source

[Phase 8.5 · #246](https://github.com/lukonik/ghostflare/issues/246) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #210, #211, #227, #240, #241, #242 and #245.

A new reader following an expired free signup link stays signed out. **Click here to retry** opens a blank signup form. Only a fresh request followed by its own link creates the member. An independent owner can check that the member list stays empty until then.

[Batch 200](https://github.com/lukonik/ghostflare/blob/cc1aa19960a8768893ba8156a0a64803129cc4df/migration/sessions/phase-8.5.md#resume) assigned this check after the [ordinary first return](G16a-source-signup.md). The [earlier expired code](G16a-source-expiry.md) belonged to an existing subscriber.

## Reproduce

1. Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Build the local Worker and use the [two Portal clients](../../packages/parity/README.md#confirm-an-email-change-after-editing-a-name). Keep the source build directory in `$portal`. Use disposable publications, open signup, Source, an independent owner and captured mail. Keep credentials, links, captures and logs private.
2. Run the [comparison](../../packages/parity/test/source-signup-expiry.test.ts) on ports 28139 and 28140. In each fresh publication, request signup from the homepage and advance only its [local clock](G16a-email-expiry.md) by 25 hours. The [fixture](../../packages/parity/source-signup-expiry.ts) follows the unused link once before any cleanup job can remove it.
3. To see the original failure, use a disposable export of [cc1aa19](https://github.com/lukonik/ghostflare/commit/cc1aa19960a8768893ba8156a0a64803129cc4df), apply only the parity files from this change, install frozen dependencies and rebuild. Run the restored Worker cases.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost', 'pin', 'worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'pin') {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/source-signup-expiry.test.ts --mode changed --reporter=verbose
    pnpm parity test/source-signup-expiry.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

## Expected and observed

The original Worker returned 302 to `/?errorCode=INVALID_TOKEN&success=false` and a 200 homepage with no warning at either width. It issued no cookie and created no member. Both Ghost 6.85.0 clients returned a specific signup error. The [Worker exchange](../../apps/worker/src/members/index.ts) now recognizes an expired, unused signup stored without a UUID. It checks the [retained challenge](../../packages/database/src/members.ts) after the ordinary exchange fails. The flags alone cannot create an identity.

| Step at 1280 × 800 and 390 × 844 | Packaged Ghost, source-built Portal and corrected Worker |
| --- | --- |
| Follow the first link | A 302 without Set-Cookie and a 200 homepage at `/?action=signup&errorCode=TOKEN_EXPIRED&success=false`. Both identity checks return 204 and Admin lists no member. |
| Wait four seconds | “Signup error: Invalid link” remains with a red warning and an underlined retry link. The notice is 74 pixels tall and 380 or 366 pixels wide, 12 pixels from the top and right. Close is 32 pixels square. |
| Close and reload | The address keeps only `?errorCode=TOKEN_EXPIRED`. No history entry or new navigation on Close. The reload is quiet and the guest still has no record or session. |
| Retry on a separate visit | The link points to `/#/portal/signup`. Both fields are empty and editable. The Worker opens its separate document at `/members/portal/#/portal/signup`. |
| Enter a name and the same address | One new request returns 201. Only the replacement link creates the free profile. The homepage confirms signup, Close clears the flags and Account survives reload. |

The reader receives one link on the Close path and two distinct links on retry. Only Ghost sends the previously recorded [owner messages](G16a-source-signup.md#owner-mail). Staff retain access without a member session. The reader gets 403 on the staff lookup. The saved member has the default newsletter, comment notifications on, announcements unset, no paid subscription and no suppression. The subscriber ID and UUID persist on reload.

[Ghost middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/middleware.js#L544-L565) returns the failure flags. [Portal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L99-L110) supplies the warning and action. [Source](../../apps/worker/src/source/source.js) limits signup recovery to an open publication with guest navigation. The existing sign-in action still leads to sign-in.

## Independent review

The code reviewer checked that only stored, unused signups without an assigned UUID qualify for the expired return. The reviewer noted that the four browser visits use real expired challenges. The [Worker control](../../apps/worker/test/member-email.test.ts) now also sends a missing challenge with the signup action and verifies an invalid token, no cookie, no user, no session and no mail.

The visual reviewer paired 54 local captures by viewer, viewport and step. The two Ghost builds matched byte for byte in all 18 pairs. The warning, Close, retry and recovered welcome agreed visually with Source. Static images cannot establish keyboard focus or spoken feedback.

The following differences remain open under G16a.

- The Worker retry form has a different email placeholder and different type and spacing. The phone labels and button sit higher. The desktop card is about 22 pixels taller and opens against a separate member page without Ghost’s blurred Source backdrop or branding badge.
- The intermediate email prompt has different wording and icon. Ghost offers a prominent Close button. The Worker offers **Use another email**. The new comparison verifies arrival at each prompt and the replacement link. It does not claim identical controls.
- The [known navigation differences](G16a-source-signup.md#review-and-limits) recur. The phone menu links and buttons sit about four to seven pixels lower. The desktop Subscribe and Account colors differ after Close. The footer shifts by about one pixel.

Keep exact boundary time, earlier cleanup, copied result flags, repeated opens, custom destinations, existing accounts, payment flows and real delivery separate. No exception approved.

## Name on the retry form

[Required Name on a signup retry](G16a-signup-name.md) records the subsequent comparison and correction in #256. The original diagnostic follows.

A desktop probe on packaged Ghost entered only the email address. No replacement request appeared within ten seconds. The [signup page](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L584-L594) validates Name, while the [Worker form](../../apps/worker/src/members/portal.tsx) treated it as optional. This is a source finding and a single diagnostic. The verified retry supplies a name on every client.

For a separate G16a comparison after #10, #31, #210, #211, #240, #241, #245 and #246, enable the name field on a fresh open-signup publication. At both widths on both Ghost builds first, start from the expired link’s retry form. Submit a valid email with an empty name. Compare validation, focus, network requests, member state and both inboxes before supplying a name and completing signup. Verify the independent owner and preserve the original expiry and ordinary signup comparisons. Keep whitespace, other field settings, alternate prompts and the intermediate email screen separate.
