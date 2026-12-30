# View site stays in Admin

[Phase 8.5 · #323](https://github.com/lukonik/ghostflare/issues/323) · 30 December 2026 · [G15a](../gaps.md#g15) · Stories 6, 15 and 26 · Requires [#313](G15a-site-history.md) and [#47](G12j.md) through #9, #30 and #43.

The original Worker opened another tab from Posts. Back in Admin went to Tags and Forward returned to Posts. On the phone the drawer stayed open after the click. The [original comparison](https://github.com/lukonik/ghostflare/blob/8f25bb51f34f2ac8d480db4b687bff63a2bf47cd/packages/parity/test/admin-site-history.test.ts) in `site-history` mode passed on Ghost 6.85.0 and reproduced the difference at both widths on the original Worker.

## What changed

Ghost separates the [primary link](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/layout/app-sidebar/nav-main.tsx) from the external action. Its [Site frame](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/view-site/view-site.tsx#L16-L56) keeps a version for the visit. Ghost limits that primary pair to [Owners and Administrators](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/users.ts). The [Worker sidebar](../../apps/worker/src/admin/navigation.tsx) now uses the existing [Admin route and edit guards](../../apps/worker/src/admin/admin.tsx). The [preview](../../apps/worker/src/admin/site-preview.tsx) loads the local root with a numeric `v`, `admin=1` and `admin_toolbar=0`. It accepts no destination from the hash. The other link targets `/?admin=1` in a new tab with opener and referrer isolation.

## Expected and observed

The [Owner comparison](../../packages/parity/test/admin-site-history.test.ts) visited Tags then Posts with a published synthetic headline. Ghost and the corrected Worker agreed at 1280 × 800 and 390 × 844.

| Action | Original tab | Desktop focus | Phone focus |
| --- | --- | --- | --- |
| Follow View site | `#/site`, headline in Site preview | View site | Body |
| Back | `#/posts`, original post visible | View site | Body |
| Forward | `#/site`, headline in Site preview | View site | Body |

The phone drawer closed on navigation and stayed closed. The test observed one tab throughout and no page creation. Desktop marked View site current only on Site. The page and recorded scroll regions stayed at the top. In a separate desktop keyboard check the Owner entered an unsaved tag name and pressed Enter on View site. Choosing Stay on Ghost or dismissing the Worker confirmation kept the input and showed no frame.

The [private-site comparison](../../packages/parity/test/private-preview.test.ts) started from a private Admin load after a public visit. Phone and desktop opened the private headline inside Admin with one login. A separately opened page loaded the bare homepage. The Owner also saw the draft in preview. Uninvolved readers stayed gated. The Editor could read the private homepage but could neither change visibility nor rotate the code. Rotation revoked both grants. Blocking the next login left the draft behind the gate without automatic retries. Reloading with the new code restored access. A blank code produced no attempt.

## Reproduce

Use the [pinned reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Keep synthetic data, disposable certificates, mail, logs and captures private. Run with local OpenSSL on the path. For the original comparison use the revision linked above before switching to the correction.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') { pnpm build }
    $test = 'test/admin-site-history.test.ts'
    pnpm parity $test --mode site-history
    pnpm parity $test --mode changed-tabs
    pnpm parity $test --mode changed-history
    pnpm parity $test
    $env:PARITY_PRIVATE_SCREENSHOTS = '1'
    pnpm parity test/private-preview.test.ts --mode changed
    pnpm parity test/private-preview.test.ts
    pnpm parity test/admin-interactions.test.ts test/admin-editor.test.ts test/staff-invites.test.ts test/editorial-permissions.test.ts test/preview-readers.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PRIVATE_SCREENSHOTS -ErrorAction SilentlyContinue
}
~~~

On each site both widths caught the extra copied tab and the substituted Back route separately. The private comparison caught the altered current access code. Restored visits and adjacent controls passed.

## Review and limits

Independent review caught a change to the Editor link in the first patch. The correction limits the new pair to the existing administrator roles. The Worker now checks the Editor’s original external link and direct hash fallback separately from the bare homepage visit. This preserves the previous Worker behavior. It does not establish navigation parity for other roles.

Visual review covered ten paired history views and two private pairs. The matched states showed the expected headline, drawer, desktop destination and Posts list. The Worker preview fills its available space and its desktop header collapses to a menu. Ghost uses rounded insets and a full site header. The phone has three bottom actions on the Worker and four on Ghost. The sidebar controls differ and only Ghost shows a desktop private badge. Both covers were unavailable. The browser checks establish tab order, focus and private access independently of the stills.

The external action was checked for its URL and target. Its click, private deep links on first load, repeated clicks within Site, longer scrolled lists, other roles’ navigation, onboarding, design changes and deeper frame navigation remain separate. No exception.
