# Active theme in synthetic Admin responses

[Phase 8.5 · #254](https://github.com/lukonik/ghostflare/issues/254) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

The [Admin boot handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/boot.ts#L88) uses the [active theme fixture](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/fixtures/index.ts#L98-L110). Its [builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/builders/theme.ts#L41-L56) creates fresh defaults and [shallowly applies overrides](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/factory.ts#L18-L23). The [host cases](../../packages/parity/host/test/active-theme.test.ts) translate the [remaining active-theme case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/fixtures.test.ts#L68-L75) alongside the [earlier settings and config checks](G18c-admin-fixtures.md). The [envelope suite](G18c-envelopes.md) is separate.

## Reproduce

The four-file count below applies at [787696a](https://github.com/lukonik/ghostflare/commit/787696a5eef35c8a570a280b3db06c1d10288594). The later [tag builder comparison](G18c-tag-builder.md) adds five cases in a fifth file.

Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Before running the local comparison, use a separate Node 26.15.0 process with `stripTypeScriptTypes` and `vm.createContext({structuredClone})`. Under `packages/testing/test-data/src` in the pin, load `factory.ts`, `builders/theme.ts`, `fixtures/data/settings.ts`, `fixtures/data/labs.ts` and `fixtures/index.ts` in that order. Remove imports and export keywords from the text in memory. Evaluate each in the same context. Call only `activeThemeResponse` and `settingsResponse`. Apply the seven host cases and check references before serialization.

From the repository root, run each command separately. Each altered run must fail once.

```powershell
pnpm --filter @ghostflare/parity exec vitest list --config host/vitest.config.ts
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode changed-theme
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode cloned-diagnostics
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode changed-next
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode changed
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
```

## Expected and observed

- The pin and the [local builder](../../packages/parity/host/boot-fixture.ts) returned one active `casper` with empty templates, errors and warnings. Its package name, description, version 5.4.10 and Ghost Foundation author agreed. The selected default setting is `active_theme=casper`. Overriding the setting with `edition` leaves the separate response at `casper`.
- Mutating the first response’s author, templates, arrays and list left a sibling and a new response intact. Supplying either or both diagnostic arrays, including empty arrays, retained the caller’s objects. Changes to nested caller errors and returned warnings propagated both ways. The existing settings copy checks still passed.
- The copied name failed at `themes[0].name`. Cloning equal diagnostics failed at `themes[0].errors identity`. The separate title and next-link checks retained their own failures. Each run passed the other 30 tests. All 31 passed after restoration.
- The [discovery probe](G18c-admin-fixtures.md#reproduce) found only active-theme, boot, envelopes and workers at configured maxima 4, 2, 1 and 2. Publication discovery stayed serial.

Independent review confirmed default freshness, reference identity and the separate override. This covers the theme case in `fixtures.test.ts`. Other builders, additional fields and metadata, running the theme scanner, installation, activation, permissions and the actual Admin banner need their own evidence.
