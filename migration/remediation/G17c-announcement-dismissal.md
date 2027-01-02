# Dismiss a free member’s announcement

The observations below describe #382. [Admin storage in #391](G17c-announcement-settings.md) supersedes the missing settings results. The current test requires the same saves, independent reads and reset on both sites. The Worker dismissal control now changes a copy of the observed banner count. The viewer endpoint and client remain missing.

2 January 2027 · [#382](https://github.com/lukonik/ghostflare/issues/382) · [G17c](../gaps.md#g17) · Requires #18, #19 and #31

**On Ghost, dismissal survived a reload in the same tab. Changing only the text made the notice appear again.** The Worker returned 200 for the settings edits but omitted the fields. It had no announcement endpoint or browser client. A blank page area there establishes neither successful dismissal nor audience enforcement.

## What each viewer saw

The [paired test](../../packages/parity/test/free-announcement-dismissal.test.ts) starts with the [default settings](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json) and follows the [Admin acceptance case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/site/announcement-bar.acceptance.test.tsx). The Owner read the settings after each write. The page and the direct requests used separate guest and verified free reader sessions. The free member’s signed identity stayed the same.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Initial read | Dark background, null body and an empty audience | All three fields absent |
| Save light background, first paragraph and free audience | All three values in the reply and fresh read | Empty projection in both |
| Guest, before and after replacement | 200 with one empty object in the announcement array. Script present, no banner | Empty 404, no script or banner |
| Free reader | 200 with the light notice and the first paragraph. Banner visible | Empty 404, no script or banner |
| Close and reload the same tab | Banner removed and still absent despite another authorized read | Unreachable |
| Replace only the content | New paragraph appeared, unchanged audience and background | Both settings reads still missing the fields. No client or banner |
| Cleanup | Initial values restored and read back | Initial empty projection confirmed |

The [page helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/ghost_head.js) supplies the script and endpoint. The [members endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/announcements.js) selects the audience. The [client](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/announcement-bar/src/components/announcement-bar.tsx) checks the stored content and visibility in session storage. The [client tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/announcement-bar/test/acceptance/app.test.tsx) and [API cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/announcement.test.js) cover these separate decisions. Ghost’s direct and automatic reads were private and no-store. The Worker’s [settings handler](../../apps/worker/src/auth/settings.ts) and [members routes](../../apps/worker/src/members/index.ts) lack these operations.

## Build the reference client

Use Node 26, the [frozen workspace](../../docs/workspace.md) and the [verified checkout](../../docs/reference.md). In a fresh private directory outside both checkouts, copy `upstream/ghost/clients/announcement-bar/src` to `src` and `upstream/ghost/tools/configs/vite-public-app/index.mjs` to `config.mjs`. The pinned client is 1.1.28. Leave the checkout untouched.

Install only Preact 10.29.8 in this directory. Use `npm install --offline --ignore-scripts --no-audit --no-fund --save-exact preact@10.29.8` with the package cached. Verify the Preact integrity in the generated lock against `preact@10.29.8` in the pin’s `pnpm-lock.yaml`. Link `node_modules/vite` and `node_modules/vitest` here to the corresponding directories in the Worker checkout’s `packages/parity/node_modules`. These use Vite 8.4.4 and Vitest 5.1.2. Use directory junctions on Windows.

Save this as `build.mjs` in the private directory. It uses the [production configuration](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/announcement-bar/vite.config.mjs) without its test overrides.

~~~js
import { build } from "vite";
import { publicAppViteConfig } from "./config.mjs";

const config = await publicAppViteConfig({
  packageRoot: import.meta.dirname,
  packageName: "@tryghost/announcement-bar",
  entry: "src/index.tsx",
  framework: "preact",
  svgr: false,
  sourcemap: false,
})({ mode: "production" });
await build({ ...config, configFile: false, root: import.meta.dirname });
~~~

Run `node build.mjs` there. Set `PARITY_ANNOUNCEMENT_BUNDLE` to the absolute path of `umd/announcement-bar.min.js`. The independent build reproduced SHA-256 `c06f817afd25812104fdab399622bc63be8b1c8e46be63416401288d6718d901`. Stop on a mismatch. Playwright serves those bytes locally at Ghost’s emitted script URL and blocks other off-site requests. Keep the build and captures private.

## Reproduce

Set `PARITY_ANNOUNCEMENT_CAPTURES` to a private folder. Use installed Chrome, disposable local publications, isolated Ghost networking and a loopback mailbox. Reserve 28666–28667, 28566–28567 and 2372–2373. From the repository root unset `PARITY_TARGET` and `PARITY_WORKER` for Ghost. Afterward run `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/free-announcement-dismissal.test.ts --mode strict
pnpm parity test/free-announcement-dismissal.test.ts --mode changed-dismissal
pnpm parity test/free-announcement-dismissal.test.ts --mode changed-guest
pnpm parity test/free-announcement-dismissal.test.ts
pnpm parity test/settings-api.test.ts
pnpm parity test/member.test.ts
~~~

Independent review led to the build instructions, explicit checks of all three defaults and cache assertions on automatic reads. Strict Worker mode reports the initial settings, first save and read, two viewer responses and missing guest bootstrap. Ordinary mode continues through replacement. Changing a copy of the reload observation on Ghost or the missing saved field on the Worker failed independently of the altered guest response. Restored runs and the settings and member controls passed.

The first visual review found sample content on Ghost and an empty listing on the Worker. The final comparison used `singlePostFixture` to remove the sample on the disposable site. Independent review confirmed empty listings on both sites. Neither guest saw a notice. The free reader saw the initial and replacement text and a close control on Ghost. The Worker had no banner, leaving its header and footer about 48 pixels higher. Only Ghost could supply the closed and reloaded states. Minor navigation and footer offsets remain.

The comparison leaves Worker implementation, paid audiences, preview, signup, other tabs and other clients open. No exception.
