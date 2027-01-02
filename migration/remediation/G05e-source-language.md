# German guest sign-in on Source

2 January 2027 · [#397](https://github.com/lukonik/ghostflare/issues/397) · [G05e](../gaps.md#g05) · Requires [#346](G05e-admin-locale.md) through #336

**A guest on built-in Source now sees Einloggen on a German publication.** The [earlier locale work](G05e-admin-locale.md) saved the choice, but the document and discussion sign-in control still used English.

The pinned [Source layout](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/utils/fixtures/themes/source/default.hbs) uses the [publication locale](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/settings-cache/public.js). The [comments helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/comments.js) passes it to the browser, where the [guest call to action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx) uses the [German catalog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/i18n/locales/de/comments.json).

The [database read](../../packages/database/src/staff.ts) tests for an exact `de` and returns only `de` or `en`. The [guest render](../../apps/worker/src/posts/public.ts) uses a new cache variant for the built-in layout to avoid older English entries. Publication updates already change the public revision. The [layout](../../apps/worker/src/source/index.ts) and [button](../../apps/worker/src/source/comments.js) receive no raw Admin record. Uploaded layouts retain their original source.

## Fresh and returning guests

The [comparison](../../packages/parity/test/discussion-locale.test.ts) opened the same article in a new browser context and in a returning context at every step. Every returning Worker request was a cache hit.

| Saved setting | Document language | Accessible button name |
| --- | --- | --- |
| Initial English | en | Sign in |
| German | de | Einloggen |
| Restored English | en | Sign in |

The article stayed readable, the empty discussion stayed public and the guest stayed signed out. Choosing the button opened a local sign-in form in each case. Ghost used the article overlay. The Worker opened its Portal page.

## Reproduce

Use the [local workspace](../../docs/workspace.md) and [pinned reference](../../reference/compose.yaml). Start fresh for each case. Use Chrome, synthetic data and loopback only. Run Ghost 6.85.0 on an internal network without a default route, using the local image and loopback forwarder. Keep mail local and all observations private. Leave `PARITY_TARGET` and `PARITY_WORKER` unset. Then run `pnpm build`, set `PARITY_WORKER=1` and repeat.

~~~sh
pnpm parity test/discussion-locale.test.ts --mode strict
pnpm parity test/discussion-locale.test.ts --mode changed
pnpm parity test/discussion-locale.test.ts --mode changed-language
pnpm parity test/discussion-locale.test.ts --mode changed-locale
pnpm parity test/discussion-locale.test.ts
pnpm parity test/publication-locale.test.ts test/settings-api.test.ts test/publication-timezone.test.ts
pnpm parity test/discussion-prompts.test.ts test/comment-access.test.ts
~~~

## Review and limits

Changing the copied label, document language and stored value separately produced exactly the three intended failures on each site. Strict and restored runs passed. The [Worker tests](../../apps/worker/test/source-locale.test.ts) include missing, malformed, padded, upper-case, regional and oversized values, unchanged public fields and an uploaded layout.

After independent review, the locale query moved into the database package. The reviewer checked the revised imports, cache key, public projection, reader bypass and exact fallback.

The first full Worker run stopped in one [image metadata test](../../apps/worker/test/local-feature-metadata.test.ts). Its database stub reads the revision only and could not bind the language query. Independent review confirmed that the fixture now supplies English alongside its existing publication settings and retains every image and cache assertion. The language test above uses migrated D1.

Independent visual review compared three pairs at 1280 × 720. On each site the restored English capture matched the initial image byte for byte. The next heading appeared lower on the Worker. In German the sign-in text matched, but the Worker still showed the discussion heading and count, invitation, signup button, date and sharing action in English.

Other translated labels, interpolation, missing keys, signed-in language, distributed cache races and the earlier translation file error remain open.
