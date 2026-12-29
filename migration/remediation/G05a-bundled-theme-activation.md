# Bundled Casper activation before uploads

[Phase 8.5 · #317](https://github.com/lukonik/ghostflare/issues/317) · 29 December 2026 · [G05a](../gaps.md#g05) · Stories 4, 15, 23 and 26 · Requires #13 and #29.

## Expected and observed

The pinned tree records Casper at `a3f491463f08d3be5315c516097831b6e9a4724d` and Source at `3755d8b7f1d62d952f880867b8088cd7a4c584f7`. These are gitlink objects. The separate [Casper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/utils/fixtures/themes/casper/package.json) and [Source](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/utils/fixtures/themes/source/package.json) test fixtures identify themselves as 5.7.0 and 1.0.2. Neither identifies the packages observed through Admin.

The [comparison](../../packages/parity/test/bundled-theme-activation.test.ts) checks [Ghost theme activation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/themes.js) and the [Worker theme handler](../../apps/worker/src/themes/index.ts) on untouched theme stores. No replacement theme is uploaded.

| Step | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Browse and read active | Source 1.7.7 active, Casper 5.12.5 inactive | Source 1.7.7 active, no Casper |
| Guest activation | 403, unchanged | 403, unchanged |
| Owner activates Casper | 200 with active Casper | 422 ValidationError |
| Two subsequent reads | Casper active, Source inactive | Source still the only entry |
| Public page | Source navigation gives way to the Casper header | Source navigation remains |

The Worker reports `casper cannot be activated because it was not found in the theme directory.` Both homepages returned 200 and showed the site title and public headline. Ghost’s local `/assets/built/screen.css` contained the appropriate logo selector before and after switching. Worker Source inlines its CSS. Its local preload returned a WOFF2 font with the expected signature. The asset request checks the origin and excludes embedded credentials and redirects. Worker Casper rendering and its stylesheet remain unreachable.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned Ghost 6.85.0 reference](../../docs/reference.md) with the image already local and free loopback ports 28617–28618. Keep all synthetic data, logs, captures and credentials private. Run the altered modes individually and check the failure labels before restoring.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
$test = 'test/bundled-theme-activation.test.ts'
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') { pnpm build }
    pnpm parity $test --mode strict
    pnpm parity $test --mode changed
    pnpm parity $test --mode changed-activation
    pnpm parity $test
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review distinguished the two gitlinks, fixture versions and packaged versions. No Worker Casper page or complete asset comparison was possible. Strict mode exposes the Worker’s initial theme list and asset, activation response and subsequent theme state in three comparisons. The altered runs change one copied manifest version and the copied activation status to 409. Retain the `themes` and `archive-pages` upload controls. No gitlink update, imported theme tree or retirement decision. Full asset equivalence, gated rendering and the Liquid counterpart remain open.

This comparison changes no runtime behavior and approves no exception.
