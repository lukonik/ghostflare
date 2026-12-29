# Pressing Enter on an expired signup retry

[Phase 8.5 · #302](https://github.com/lukonik/ghostflare/issues/302) · 29 December 2026 · [G16a](../gaps.md#g16) · Stories 15, 17, 20 and 26 · Requires #10, #31, #110, #210, #211, #227, #240, #241, #242, #245, #246, #256, #265, #274, #281, #287 and #296.

The [click comparison](G16a-signup-empty.md) submits by button. For keyboard input, Ghost [passes the key event](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/common/input-field.jsx#L334-L345) to the [signup handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L531-L536). The [keyboard visit](../../packages/parity/test/source-signup-keyboard.test.ts) sends each Enter to the current focus. The [Worker form](../../apps/worker/src/members/portal.tsx) already handles these inputs. Only tests changed.

## Expected and observed

On a fresh open publication with Name enabled and one newsletter, request a first signup link. Advance the publication clock 25 hours, open the unused link and choose the retry link. Both fields are blank and Name has focus. Packaged Ghost, the source-built Portal and the original Worker agreed at 1280 and 390 pixels.

| Action | Visible warnings in order | Focus |
| --- | --- | --- |
| Enter in empty Name | Enter your name, Enter your email address | Name |
| Type a valid name | Both remain | Name |
| Enter in Name | Enter your email address | Name |
| Type a valid email | Enter your email address | Email |
| Enter in Email | None. Confirmation shows Close and no code input. | Document body |

The [shared checks](../../packages/parity/source-signup-expiry.ts) verify each input’s text, invalid state and red border. Worker alerts remain associated with the right inputs. Until the last Enter, the form stays editable and there are no new same-origin requests, messages, member records or reader sessions.

The final Enter requests integrity once and submits one replacement using the returned value, both inputs, signup type, Portal source and automatic return. Ghost includes visit history. The Worker leaves it out. The two reader links differ. The test checks the Owner inbox separately. Only the replacement establishes the free identity. Staff privileges remain with the Owner. Reload retains the name, address, single newsletter, comment notifications, null announcements preference and unsuppressed email.

## Reproduce

Follow the [frozen setup and Portal builds](G16a-signup-spaces.md#reproduce). Use free ports 28153 and 28154 for the keyboard comparison and 28151 and 28152 for clicks. Keep the synthetic messages, links and captures private.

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
    pnpm parity test/source-signup-keyboard.test.ts --mode changed
    pnpm parity test/source-signup-keyboard.test.ts
    pnpm parity test/source-signup-empty.test.ts --mode changed
    pnpm parity test/source-signup-empty.test.ts
  }
} finally {
  Remove-Item Env:PARITY_PORTAL_BUNDLE,Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

Retain the [adjacent controls](G16a-signup-empty.md#reproduce) and the separate sign-in code flow.

## Review and limits

Independent review confirmed that Enter uses the active field and that the shared helper retains the click assertions. The changed visits caught reordered warnings, altered focus, changed values and extra requests. Restored visits passed on all three clients.

The visual reviewer checked thirty views. All ten source-built captures matched packaged Ghost byte for byte. Both warnings appear in order and only the Email warning remains after the second Enter. The Worker adds a pink outline on the focused input and shows a darker, different Email placeholder. The phone form starts about 14 pixels higher. The desktop dialog ends about 22 pixels lower and casts a stronger shadow. Confirmation content and position agree closely. Desktop backgrounds differ, so this comparison does not establish navigation or background layout parity. Focus comes from browser assertions.

Attribution, Tab order, hidden phone behavior, other addresses, custom redirects, Owner mail differences and surrounding layout remain open.

## Failed replacement request

Ghost’s [failed signup action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/actions.js#L300-L313) creates a persistent dismissible notification. The [signup button](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/signup-page.jsx#L653-L678) can say Retry. Compare one intercepted 500 on the replacement POST after expiry. Check the message, dismissal, retained inputs, action label, focus and absence of effects. Restore the route and retry manually once. Check request counts, confirmation, both inboxes, guest and Owner isolation, identity and preferences after reload. This branch has no paired result yet.
