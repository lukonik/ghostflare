# Spaces in the signup name

[Phase 8.5 · #281](https://github.com/lukonik/ghostflare/issues/281) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246, #256, #265 and #274.

The [pinned signup form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L454-L492) passes the raw required field to [validation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/form.ts#L10-L39). The [signup action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L231-L245) trims the value before requesting a link. See the [outer whitespace test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/test/actions.test.ts#L437-L458). The difference matters because three spaces can pass required-field validation even though the request sends an empty string.

## Reproduce

Use the [local setup](G16a-signup-name.md#reproduce), verified Portal build in $portal and free ports 28147 and 28148. Use a new open publication with Name enabled and one newsletter for each visit at 1280 and 390 pixels. Use the controlled member clock only for expiry. Keep local mail, signed links, profile data and captures private.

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
    pnpm parity test/source-signup-spaces.test.ts --mode changed
    pnpm parity test/source-signup-spaces.test.ts
    pnpm parity test/source-signup-name.test.ts test/source-signup-no-name.test.ts test/source-signup-confirmation.test.ts
    pnpm parity test/source-signup-expiry.test.ts test/source-signup.test.ts test/email-signout.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER,Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

The [visit](../../packages/parity/test/source-signup-spaces.test.ts) opens the first unused link after 25 hours and retries from Source. Name has initial focus. Submitting only the email leaves focus on the submit button and shows Enter your name. When the reader fills Name, focus moves there. The warning and invalid state persist while editing. The form retains both fields. Neither step produces a same-origin browser request, another email, a new subscriber or a member cookie.

| Name input | Submitted name | Saved name | First name |
| --- | --- | --- | --- |
| Three spaces | Empty string | null | null |
| Two spaces, River, three spaces, Stone, two spaces | River and Stone separated by three spaces | Same three spaces | River |

Submitting the edited value makes one integrity request and one signup request. The confirmation has Close, no warning or code input and focus on the document. The [shared checks](../../packages/parity/source-signup-expiry.ts) keep both inboxes distinct. A reader remains a guest until using the new link. Only then is there one free member. The independent Owner retains staff access and the reader has none. The saved name, first name, member identity, default newsletter, comment notifications, null announcements preference and unsuppressed email persist through reload. Admin reports subscribed true and the reader profile reports subscribed false with the same newsletter.

## Review and limits

Independent code review checked raw, submitted and stored values, focus, request counts, both inboxes and the unchanged required and disabled Name defaults. The checks distinguish reader mail from [owner setup and alerts](G16a-source-signup.md#owner-mail). Keep attribution, hidden phone input, custom returns, other signup inputs and existing subscribers separate.

Each client detected 59 altered observations per visit and passed all four restored visits. The shared helper now accepts explicit expected submitted and saved names. Type checking required an explicit type for the default values. No runtime change was needed.

Independent visual review covered the empty, edited and confirmation states in twelve sets of three private captures. Nine pairs of Ghost views were byte-identical. The three padded desktop views placed the panel at x=400 on packaged Ghost and x=370 on the source build. The latter left a strip on the right. The Worker uses a standalone document, so the surrounding page is different. Its desktop form was about 22 pixels taller. On the phone its button sat about 11 pixels higher. Spacing, text contrast, button color and close glyph differed. The Worker showed a stronger outline on the edited Name field. Focus was verified in the browser on all clients. The confirmation content was closely aligned. Keep those layout differences open.

On the integrated run, all twelve packaged Ghost images, all twelve Worker images and the six phone images with the source-built client matched the earlier captures byte for byte. Independent review of the six changed source-built desktop pairs found the same 480-pixel panel centered at x=400 instead of x=370. The right strip disappeared and the badge was fully visible. Text, warnings and confirmation stayed the same. Nine of the twelve pairs between Ghost clients again matched, this time with a placement difference on the three desktop visits using only spaces. The cause of the shift remains open.

### Mobile recovery after sign-out

The [packaged Ghost timeout](G16a-restore-refresh.md#mobile-expiry-recovery) recurred on the separate [expiry visit](../../packages/parity/test/email-signout.test.ts#L346-L386) at 390 pixels. After the successful redirect, the profile returned 200. Before the single Menu click, immediately after it and at timeout, the document was complete and the Account link existed but was invisible. Navigation was closed in all three samples. The notification frame was over the center of Menu only in the middle sample. The visit stopped before the final identity, inbox and request assertions.

Independent diagnosis and architecture review found that the [fixed notification frame](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/notification.jsx#L14-L27) can arrive after page load and [hide automatically](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/notifications.ts#L45-L63). The samples establish overlap. They cannot establish pointer delivery or a brief menu state change. Keep the cause open. A separate diagnostic could record only whether trusted pointer and click events reached the menu and whether its navigation class changed, preserving one click and the ten-second timeout.

The unchanged packaged visit passed in isolation. The four code and expiry visits then passed together at both widths. All eleven sign-out cases passed with source-built Portal. Reproduce the first retry on the packaged client with client overrides unset using the [existing instructions](G16a-restore-retry.md#mobile-expiry-recovery). The successful retries leave the initial failure on record.

## Email validation on retry

The [form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L446-L492) and [Worker fields](../../apps/worker/src/members/portal.tsx) suggest a separate comparison. On the same fresh expired retry with a valid Name, submit an empty Email, then a malformed address and finally a valid local address. Compare warning text and persistence, focus, retained fields, requests and side effects before correction. Check the replacement request, prompt, both inboxes, owner and guest boundaries and saved identity and preferences after reload at both widths with both Ghost clients. No result claimed here.
