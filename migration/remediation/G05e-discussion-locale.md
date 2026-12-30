# G05e · Guest discussion after a locale change

30 December 2026 · [#336](https://github.com/lukonik/ghostflare/issues/336) · Requires #29 through #28 · [G05](../gaps.md#g05)

**The Worker omitted the locale even after a successful settings response.** This leaves German rendering with a saved German setting unverified.

## Comparison

The [Ghost comments helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/comments.js#L55-L58) passes the publication locale to the client. The [German comments catalog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/i18n/locales/de/comments.json) translates Sign in as Einloggen. The [Worker settings handler](../../apps/worker/src/auth/settings.ts) omits the locale, while [Source](../../apps/worker/src/source/default.liquid) and its [discussion action](../../apps/worker/src/source/comments.js) use English.

The [paired test](../../packages/parity/test/discussion-locale.test.ts) uses an Owner and three independent guest contexts. Only the locale was submitted, first German and then English. Each step included a separate settings read and a fresh visit to the same public article. The check reads the document language and verifies the visible sign-in button by its exact accessible name in the local Ghost comments frame or the Worker's native discussion.

| Step | Ghost 6.85.0 saved value, language and action | Worker saved value, language and action |
| --- | --- | --- |
| Initial | en, en, Sign in | Absent, en, Sign in |
| German | de, de, Einloggen | Absent, en, Sign in |
| Restored | en, en, Sign in | Absent, en, Sign in |

Both sites returned 200 for each write. Ghost echoed the new locale. The Worker omitted it in both write responses and all three reads. The two German display differences bring the strict total to seven. The article and empty public discussion returned 200. The guest stayed signed out with signup and sign-in actions available. Comments and open membership settings remained unchanged.

## Reproduction and review

Use the [frozen workspace](../../docs/workspace.md), [local reference](../../docs/reference.md), Chrome, captured mail and free ports 28236–28237, 2804–2805 and 28566–28567. Leave PARITY_TARGET and PARITY_WORKER unset for Ghost. Run the commands below, then run `pnpm build`, set PARITY_WORKER to 1 and repeat. Use disposable publications and keep raw output private.

~~~sh
pnpm parity test/discussion-locale.test.ts --mode strict
pnpm parity test/discussion-locale.test.ts --mode changed
pnpm parity test/discussion-locale.test.ts --mode changed-locale
pnpm parity test/discussion-locale.test.ts
pnpm parity test/discussion-prompts.test.ts test/settings-api.test.ts
~~~

Strict mode applies the Ghost expectations on both targets. Ordinary mode records the observed Worker omission and English UI. Independently changing the copied German-step label and saved locale failed only their respective checks on each site. Restoring both observations and running the adjacent controls passed.

Independent review checked the translation, accessible label, unchanged article and distinction between persistence and rendering. No runtime change. Other widgets, missing keys, interpolation and mail remain open.
