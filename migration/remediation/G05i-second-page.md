# Page a tag query independently of the archive

2 January 2027 · [#356](https://github.com/lukonik/ghostflare/issues/356) · [G05i](../gaps.md#g05) · Requires #338, #52 and #29 through #28

**Both sites now show South entries 5 and 3 on North page one.** The [#338 comparison](G05i-query-page.md) passed on Ghost 6.85.0 first. Its sole strict failure on the unchanged Worker was 422 instead of 200 when uploading the second query.

The [pinned helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/get.js) passes the query options and current member to the listing. Under X01 the [Liquid compiler](../../apps/worker/src/themes/liquid.ts) accepts `{% get posts, tag: 'south', limit: 2, page: 2 %}` on an index. The page must be a literal 2 after the existing limit of 1–12. Omission keeps page one. The [renderer](../../apps/worker/src/posts/public.ts) uses the existing published listing and reader for the inner offset. Its separate route count still supplies the outer pagination.

## What both sites returned

The [comparison](../../packages/parity/test/theme-query-page.test.ts) publishes nine articles out of date order and retains a South draft. The plain North page showed 8 and 6. All three South pages showed 9 and 7, 5 and 3, then 1. The draft was absent. The first South query showed 9 and 7 within North. Uploading the second theme added one inactive name with status 200. The active name and first pair remained unchanged until activation.

After activation, the second South pair had the exact expected article links. North still reported page one of two, limit two, total four, no previous page and next page two. A guest, a complimentary member and the guest again saw the same order. Only the member received the corresponding paid text for 9 or 5 when present.

## Reproduce

Follow the [local parity setup](../../packages/parity/README.md). Leave PARITY_TARGET unset. Run on Ghost first with PARITY_WORKER unset, then after `pnpm build` with PARITY_WORKER=1. Use the earlier test at f3c3686 to reproduce the upload difference.

~~~sh
pnpm parity test/theme-query-page.test.ts --mode strict
pnpm parity test/theme-query-page.test.ts --mode changed-inner
pnpm parity test/theme-query-page.test.ts --mode changed-outer
pnpm parity test/theme-query-page.test.ts test/uploaded-archives.test.ts test/themes.test.ts
pnpm --filter @ghostflare/worker exec vitest run test/theme-archives.test.ts
~~~

Strict and restored checks passed. Substituting entry 1 for 5 failed the membership and links check on each site. Changing only North metadata failed pagination. Four Worker uploads without a tag, with a dynamic page, with a duplicate page or with page 3 returned 422 ThemeValidationError. Neither installed names nor active identity changed.

Independent review checked the page bounds, reader, outer total and separate loop budget. [Compilation checks](../../apps/worker/test/theme-archives.test.ts) also reject malformed and unsafe values, excess expansion and detail-page use. Other page values, unfiltered queries, additional helpers, private preview, settings and translation behavior remain outside this change.
