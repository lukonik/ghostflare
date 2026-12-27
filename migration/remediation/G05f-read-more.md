# G05f · Where Read more begins

27 December 2026 · [#130](https://github.com/lukonik/ghostflare/issues/130) · [Shared comparison](../../packages/parity/test/source-read-more.test.ts) · [Open layout work](../gaps.md#g05)

**Source leaves 120 pixels before Read more. A full article with commenting enabled adds 48 pixels above the discussion, even when its script cannot load.** The Worker now preserves that space on a script-free preview and uses 48 pixels above the published discussion at both widths. The height and availability of the discussion controls still differ.

## Paired measurements

The [earlier preview pairs](G06b-preview-readers.md#review-and-limits) showed a 48-pixel difference. On [87da172](https://github.com/lukonik/ghostflare/commit/87da172eb9ba040a4e700b231d907c3619733f5d) the first geometry comparison failed in 12 full draft views and six published desktop views. The Worker removed the article’s bottom padding whenever related reading followed it. Its live discussion had a responsive margin that reached 80 pixels on desktop.

Both sites then passed **54 views each** in Chrome at 1280 × 800 and 390 × 844. The test measures CSS pixels from the bottom of the last paragraph or subscription prompt to the top of the Read more heading. Where discussion controls appear, it measures the two gaps separately and records the intervening height.

| Article and saved policy | Ghost 6.85.0 | Initial Worker | Revised Worker |
| --- | --- | --- | --- |
| Restricted draft or tiered post, any policy | 120 | 120 | 120 |
| Full draft or article, commenting off | 120 | 120 | 120 |
| Full draft, all or paid, external script blocked | 168 | 120 | 168 |
| Full published article with discussion, 1280 | 48 above and 120 below | 80 above and 120 below | 48 above and 120 below |
| Full published article with discussion, 390 | 48 above and 120 below | 48 above and 120 below | 48 above and 120 below |

A guest and a complimentary Harbor Pass member opened paid and free previews of the same tiered draft. Both could read the second paragraph in the paid preview. The free preview hid it from both. The guest saw Subscribe now and Sign in. The member saw Upgrade your account. The test checked no-store, the saved draft body and revision and a 404 at the guest permalink before publication. The [reader comparison](G06b-preview-readers.md) also checked the keyed slug, link destinations, grant changes and a second member.

The Owner published the draft for Harbor Pass and later made the article public. Only the subscriber could read the full tiered post. Both readers could read the public post. Each comparison used the publication’s own identifiers and verified the saved setting after changing it. The fixture used SQLite on Ghost, local D1 and R2 on the Worker, local mail and the [complimentary tier substitute](../../packages/parity/ghost-complimentary-tiers.cjs).

## Discussion and assets

Both sites had the same four other posts in descending date order. The starter post was removed. The browser decoded the uploaded ferry thumbnail. Both readers saw the public excerpt. The guest saw three locks. The subscriber saw the members and paid excerpts and a lock on the tier-specific card. The check inspected the response text, visible excerpts and lock icons on every visit.

The first 24 draft views per site blocked external scripts as in #129. Four more full previews with commenting set to All members supplied [Ghost’s local comments app](../../packages/parity/comment-fixture.ts). The next 24 visits covered the tiered and public article under all three policies. Two final public guest visits blocked external scripts as in the [#103 browser](../../packages/parity/test/editor-draft-slugs.test.ts).

| Full view with All members | Ghost at 1280 / 390 | Worker at 1280 / 390 |
| --- | --- | --- |
| Draft with local app | Signup or composer | No controls |
| Published guest with local app, discussion height | 342 / 332 | 314.47 / 339.27 |
| Published subscriber with local app, discussion height | 246 / 243 | 260.80 / 260.80 |
| Published guest with external scripts blocked, total distance to Read more | 168 / 168 | 482.47 / 507.27 |

**Why different sections appeared in [#103](G12d-title-edits.md#review-and-limits).** Blocking external scripts left Ghost’s discussion empty. The Worker still displayed its bundled controls. Both sites showed all four cards below that area. Supplying the local app made the discussion visible on both published articles. This reproduces the effect with matched assets. It does not establish the cause of the original broken starter thumbnail.

## Source and scope

[Stories 10, 15, 18, 19 and 21](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) apply. The assignment follows #22, #25, #26, #27, #28, #29, #32, #36, #103 and #129.

- Ghost’s [comments helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/comments.js#L5-L25) checks the comment ID, policy and article access. See the [helper tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/frontend/helpers/comments.test.js) and [preview route tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-frontend/preview-routes.test.js).
- The [Source fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/utils/fixtures/themes/source/post.hbs#L47-L75) places comments before the four-post query. The [reference image](../../reference/compose.yaml) supplied Source 1.7.7 for the actual comparison. Its active post template also checks the related articles setting. Its built stylesheet gives discussion a 48-pixel top margin.
- The Worker [post template](../../apps/worker/src/source/post.liquid) marks a preview only when the article has access and commenting is enabled. [Source styles](../../apps/worker/src/source/screen.css) keep the article padding in that case. [Live discussion](../../apps/worker/src/source/comments.css) has its own margin. [Preview access](../../apps/worker/src/posts/public.ts), the sandbox and comment permissions are unchanged. [Installed Source checks](../../apps/worker/test/source-signup-access.test.ts) cover the previous complete template set and reject a modified copy.

## Reproduce

Follow the [reference](../../docs/reference.md), [workspace](../../docs/workspace.md) and [paired commands](../../packages/parity/README.md#compare-read-more-placement). Ghost passed first. Both sites reported 120 instead of 168 at **full-all-guest-1280 Read more spacing** when changed mode subtracted 48 from a copied measurement. Both passed after restoration.

Run these adjacent checks from the repository root with the Worker built and `PARITY_TARGET` unset.

```powershell
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/preview-readers.test.ts test/related-posts.test.ts test/tier-access.test.ts test/comment-access.test.ts test/comment-post.test.ts test/comments-api.test.ts test/comments-browser.test.ts test/source-settings.test.ts test/source-api.test.ts test/source-layouts.test.ts test/source-design.test.ts test/source-metadata.test.ts test/themes.test.ts test/pages-source.test.ts test/feature-images.test.ts test/restricted.test.ts test/preview-dividers.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Each site passed 18 adjacent cases across 16 files. Ghost skipped the seventeenth file, which checks the Worker’s Source design screen. That case passed on the Worker. Including the focused comparison, 19 shared cases passed per site.

The pin, reference startup, smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests and 25 content observations passed. Vite warned about large chunks. Four migration tests initially failed because the test fixture omitted G05f from its set of original proposals. All 215 passed after the correction. Inventory and manifest checks covered 10,202 paths across 69 groups. Regeneration preserved all prior records. The release audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 618 operations and 87 files, including three operations and one file for #130.

### Worker preview startup

The unconfigured [preview smoke test](../../apps/worker/test/worker.test.ts) exceeded five seconds in two serial runs. The other 127 tests passed both times. During [ADR 0014 escalation](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff) the isolated test passed in 5.82 and 5.98 seconds with a diagnostic allowance. Several default retries still timed out. Vite startup and the first request accounted for most of the time. Both [unconfigured routes](../../apps/worker/src/worker.ts) bypass Source rendering.

With offline settings and a warm Node compile cache, the default check passed in isolation in 4.58 seconds. **All 128 Worker tests passed at the default timeout** in the final serial run. The smoke check took 4.91 seconds, served the homepage with 200 and returned 503 for unconfigured Admin setup. Startup timing remains variable. No timeout or assertion changed in the repository. To repeat with a fresh cache, use a separate PowerShell session.

```powershell
$env:CLOUDFLARE_CF_FETCH_ENABLED = "false"
$env:WRANGLER_SEND_METRICS = "false"
$env:npm_config_offline = "true"
$env:NODE_COMPILE_CACHE = Join-Path $env:TEMP ("ghostflare-" + [guid]::NewGuid())
pnpm --filter @ghostflare/worker exec vitest run test/worker.test.ts --maxWorkers=1 --testTimeout=20000
pnpm --filter @ghostflare/worker exec vitest run test/worker.test.ts --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose
```

## Review and limits

An independent reviewer verified the control failure, restored comparisons, previous template fingerprint, policy checks and manifest assignments. Independent evidence review checked the prerequisites, view counts, audit totals and adjacent tests. Independent visual review sampled 14 of 38 pairs under the ignored `packages/parity/test-results/read-more/` directory. Compare `full-all` with `local-all` and `public-all-guest` with `blocked-all-guest` at both widths. The spacing checks use browser geometry. The images show the available controls, thumbnail, prompts and locks.

[Open under G15d](../gaps.md#g15) are the signup layout, avatar, editor, button states and keyboard behavior. Ghost shows a subscriber avatar and an inactive Comment button inside the empty composer. The Worker shows a labelled text area and a pink Post comment button. The comparison did not try to submit an empty comment. [G05f](../gaps.md#g05) retains the missing draft controls, other layouts and typography. No draft comment was submitted. Focus, hosted cache behavior and billing were outside this comparison. No exception, real mail, payment, deployment, tag or release. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.
