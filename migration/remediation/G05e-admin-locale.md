# G05e · Save the publication locale in Admin

30 December 2026 · [#346](https://github.com/lukonik/ghostflare/issues/346) · Requires [#336](G05e-discussion-locale.md) and [#270](G07b-timezone-save.md) · [G05](../gaps.md#g05)

**The Owner can now save German, read it from a new session and restore English.** The two remaining strict failures are visible to visitors. After the German save, Ghost serves `de` with **Einloggen**. The Worker still serves `en` with **Sign in**. Both sites show English before and after the change.

## What persists

The [default setting](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json) belongs to the site group. Ghost’s [settings model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/settings.js) saves changed settings separately. The [Admin handler](../../apps/worker/src/auth/settings.ts) now validates the value and sends a partial update to the [Drizzle repository](../../packages/database/src/staff.ts). The public settings fields stay unchanged.

| Disposable SQLite and local D1 check | Expected and observed on both |
| --- | --- |
| New publication and group reads | One `en` in unfiltered, site and private,site. None in general. Group metadata matched. |
| Save, repeat, omit the value, restore | 200 with `/*` invalidation. A missing value retained German. The independent Owner login and Editor read saw German. |
| Guest and Editor writes | 403 before validation for valid and empty input. No invalidation or change. |
| Empty string or null | 422 for isEmpty. No invalidation. A valid title in the same request persisted separately. |
| Whitespace, padded tags and unknown tags | Stored verbatim. No locale catalog restriction. |
| Numbers, booleans and JSON | 42 and 0 became text. False and true became `0.0` and `1.0` as in the SQLite reference. Arrays and objects became JSON text. |
| 65,536 ASCII characters or variation sequences | 422 with the previous value intact. |

The [database tests](../../packages/database/test/publication.test.ts) cover independent timezone and locale updates, an unchanged public projection, a rejected multi-field write, preservation of a large prior value and revision, and stale permission after demotion, suspension or deletion. A failed repository write rolls back its batch. That differs from an API request with one independently valid setting and one rejected setting. The [populated migration](../../packages/database/test/comment-reports.test.ts) kept the custom timezone, support address, report and comments.

## Long values

Separate local probes compared changed ASCII lengths 250, 251 and 65,535. Both saved every value. For 250 both returned 200. At 251 and 65,535 Ghost returned 500 without invalidation after saving. The Worker returned 200 and invalidated. A repeat at 65,535 succeeded on both. The oversized edit at 65,536 left 65,535 intact. Ghost’s independent Admin and SQLite reads agreed.

The [translation loader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/theme-engine/i18n/i18n.js) opens a locale filename after the update. Adding `.json` to 251 ASCII characters exceeded the local filename limit. The Worker performs no such file read. Keep this response and invalidation difference open alongside German rendering, the existing empty group filter difference, fallback, interpolation, duplicate keys, other database configurations and mail.

## Reproduce

Use a [disposable local database](../../docs/workspace.md). Run `pnpm build` before applying [0036](../../packages/database/migrations/0036_publication_locale.sql) after 0035. Use the same private local persistence path for the migration and local development. For example, from the workspace root on a fresh test site run

~~~sh
pnpm --filter @ghostflare/worker exec wrangler d1 migrations apply DB --local --config dist/server/wrangler.json --persist-to .wrangler/locale-check
pnpm --filter @ghostflare/database test test/publication.test.ts test/comment-reports.test.ts test/comments.test.ts --maxWorkers=1
~~~

Use the [pinned reference](../../docs/reference.md), Chrome, isolated local mail and free ports 28590–28591, 28236–28237, 28566–28567, 28564–28565 and 2804–2805. Unset PARITY_TARGET and PARITY_WORKER. Run Ghost first, then rebuild and repeat with PARITY_WORKER set to 1.

~~~sh
pnpm parity test/publication-locale.test.ts
pnpm parity test/discussion-locale.test.ts --mode strict
pnpm parity test/discussion-locale.test.ts --mode changed
pnpm parity test/discussion-locale.test.ts --mode changed-locale
pnpm parity test/discussion-locale.test.ts
pnpm parity test/settings-api.test.ts test/publication-timezone.test.ts test/discussion-prompts.test.ts
~~~

The [original comparison](G05e-discussion-locale.md) produced seven strict Worker differences before the change. The [Admin comparison](../../packages/parity/test/publication-locale.test.ts) and all three saved reads and two write echoes in the [discussion comparison](../../packages/parity/test/discussion-locale.test.ts) now require the same locale on both sites in every mode. The label and saved-value changes each failed only the intended assertion. Ordinary mode checks the observed English display on the Worker. Independent review checked validation, permission guards, the populated upgrade, the two guest differences and the separate filesystem failure. No exception.
