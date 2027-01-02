# View site by staff role

2 January 2027 · [#394](https://github.com/lukonik/ghostflare/issues/394) · [G15a](../gaps.md#g15) · Requires [#323](G15a-site-preview.md)

**The Contributor had no internal View site link on either publication. Direct navigation to `#/site` still showed the local home preview on Ghost. The Worker retained that hash while showing Posts.** Neither result establishes what the access policy should be.

## Controls and direct navigation

The pinned [sidebar](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/layout/app-sidebar/nav-main.tsx) gives administrators two actions. The [layout](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/layout/admin-layout.tsx) gives a Contributor a floating [user menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/layout/app-sidebar/user-menu.tsx). The [Site test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/view-site/view-site.acceptance.test.tsx) and [frame](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/view-site/view-site.tsx) load the home page with its toolbar disabled. The [Worker navigation](../../apps/worker/src/admin/navigation.tsx) and [route selection](../../apps/worker/src/admin/admin.tsx) make separate decisions about which controls and content to display.

The [comparison](../../packages/parity/test/admin-site-role.test.ts) verified Owner, Administrator and Contributor identities with independent current-user reads. Each had a separate local session on a publication with a known public headline. The browser started at Posts at 1280 × 800 and 390 × 844.

| Observation | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Owner and Administrator | Internal link and separate new-tab link to `/?admin=1` | Same |
| Enter on the internal link or set the local hash directly | Local home with the published headline, `admin=1`, `admin_toolbar=0` and a numeric version. Back returned to Posts | Same |
| Phone drawer for those roles | Posts heading absent from the accessible query while open. Drawer closed on entry | Heading still available while open. Drawer closed on entry |
| Contributor external action | In the user menu, pointing to `/?admin=1` | In the sidebar or phone drawer, pointing to `/` |
| Contributor direct visit | Home frame with the public headline | Posts and its empty state. No frame or alert |
| Contributor focus during the visit and after Back | Open user menu after Escape | Document body on desktop and Toggle Sidebar on phone |

For both administrative roles, focus stayed on the internal link on desktop and returned to the document body on phone. Every visit stayed in one tab. External actions were inspected without following them.

## Reproduce

Use Chrome with disposable publications, local TLS and invitation capture. Reserve 28644–28645 for the role check, 28613–28614 for Owner history and 2496–2497 for the private preview. Run separate commands with `PARITY_TARGET` and `PARITY_WORKER` unset on sealed Ghost. Run `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/admin-site-role.test.ts --mode strict
pnpm parity test/admin-site-role.test.ts --mode changed-navigation
pnpm parity test/admin-site-role.test.ts --mode changed-visibility
pnpm parity test/admin-site-role.test.ts
pnpm parity test/admin-site-history.test.ts
pnpm parity test/private-preview.test.ts
pnpm parity test/editorial-permissions.test.ts
pnpm parity test/staff-invites.test.ts
pnpm parity test/admin-interactions.test.ts test/admin-editor.test.ts
~~~

## Review and limits

Changing the copied Administrator Back route and the Contributor internal link count failed at the intended checks at both widths. Restored visits passed. Strict mode retains selected differences in sidebar presence, frame, Posts, focus and phone background exposure. External destinations and the different ways to reach them have their own target-specific assertions.

Independent review checked the distinction between an offered link, a direct route, a fallback and an explicit refusal. A local HTTPS health check initially followed a redirect to a host-only port. Forwarding the same HTTPS indication as the loopback proxy let both fresh fixtures start and pass on Ghost.

Independent visual review covered 30 Ghost and 29 Worker captures. Of 28 matching filenames, the Contributor phone Posts views showed different states. The reviewer compared Ghost Posts with the separate closed Worker drawer and checked the two Ghost menu views separately. At both widths the direct Contributor visit showed the home on Ghost and Posts on the Worker. On desktop the Worker retained a sidebar for the Contributor and showed collapsed site navigation inside the administrative preview. Sidebar controls and spacing differed. Both administrative phone drawers dimmed the background. Accessibility and keyboard focus came from browser checks.

The local Worker emitted TLS certificate warnings during these visits. The checks reached the loopback frames and Back states. The comparison makes no claim about trust outside the test browser.

The [private preview](../../packages/parity/test/private-preview.test.ts) and [Owner history](../../packages/parity/test/admin-site-history.test.ts) remain separate controls. No runtime or permission change was made. Protected-content visibility, other roles and broader navigation differences remain open.
