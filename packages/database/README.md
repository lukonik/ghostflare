# D1 posts, pages and tags

Run from the workspace root after installing dependencies.

```sh
pnpm --filter @ghostflare/database typecheck
pnpm --filter @ghostflare/database test --reporter verbose
```

Each [post](test/posts.test.ts) and [page](test/pages.test.ts) test starts a fresh Miniflare with a local workerd D1 binding, applies the relevant migrations in batches and disposes the runtime. Vitest runs the [Drizzle repository](src/index.ts) in Node through the binding proxy. No publication, account, secrets, deployed Worker or reference checkout are required.

## Contract and atomicity

Apply migrations through [0009_tags.sql](migrations/0009_tags.sql) before using this repository. Existing rows default to posts with `showTitleAndFeatureImage` enabled. Use `createPostRepository(env.DB)` for posts and `createPostRepository(env.DB, "page")` for standalone pages. The type scopes every operation except `slugOwner`. Drafts and published documents reserve their slugs across both types. Pages publish to the web only.

The caller authenticates staff, checks permissions, resolves the author and newsletter, validates fields and passes both Lexical and its rendered HTML. `findById`, `findBySlug` and `findByUuid` return the private document. By default `findPublicById`, `findPublicBySlug` and `listPublic` select only published public documents. An explicit `anonymous` or `member` reader also sees published members-only titles. SQL selects an empty body for anonymous readers before deriving excerpts. Only pass `member` after verifying the session. Public queries omit Lexical and the preview UUID. The listing returns rows and the filtered total from the same database snapshot.

For pages, `listAdmin` follows `Post.orderDefaultRaw` for the supported statuses. Drafts come first by last edit, then published pages by publication date, with the most recent first. A withdrawn draft's previous publication date does not affect its order. Page rows include Lexical by default. The optional `formats` argument selects Lexical, HTML or both. Post listings omit both bodies.

The [public revision migration](migrations/0005_public_cache.sql) changes the Cache API namespace in the same transaction as any change to published posts or pages. A late fill still writes to the previous namespace. The [two-Worker test](../parity/test/cache.test.ts) uses all migrations on a shared local binding. After a visibility change it verifies new responses even when the old public HTML and JSON were warm.

`edit` matches the ID and exact ISO `updatedAt` in the write itself. Each success advances the timestamp by at least one millisecond. A null result means no row matched. The API must distinguish a missing post from a stale version (409, `UPDATE_COLLISION`). Publishing sets a missing publication time and records the supplied publisher on transition. Only the single-author pilot may default the publisher to the author.

A web-only edit batches the post update with a read of its tags. For a newsletter, use **one [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)** for the conditional draft update and pending email insert. Keep these statements adjacent. SQLite `changes()` checks that the immediately preceding update affected one row. A stale update then creates no email. An insert failure aborts the entire batch. The post ID uniquely identifies the pending email. Dispatch and events belong after a successful, non-null result. Recovery after a lost response or interrupted dispatch still requires durable job handling. This package sends no mail.

## Tags and archives

[Tag assignments](src/tags.ts) accept an ID, a name or a slug. Omitting `tags` preserves the saved order and `[]` clears it. The same version check protects every assignment write before the post update in the batch. A slug conflict retries resolution once. An invalid ID or a failed link or email write leaves the original post and assignments intact. Reads batch separate rows for tags alongside the requested documents. The [D1 tests](test/tags.test.ts) reopen a large post with 105 assignments.

The keyed Content API can query internal tags. Public tag listings return only tags with published posts, but the pagination total includes unused tags. A published document's first tag is primary only when public. On a disposable Ghost 6.85.0 publication, deleting Sea from a post tagged Sea then Rocks made Rocks primary on read. Both APIs still returned zero posts for `primary_tag:rocks` and one for `tag:rocks`. The former checks stored position zero, which deletion leaves vacant.

- **Port** `Post.onSaving`, `Post.tags` and the primary-tag filter in `core/server/models/post.js`. Compare reordering, conflicting slugs and case variants in `test/legacy/models/model-posts.test.js`. Existing IDs here attach the saved tag. Rename shared tags through the tag repository. Ghost also allows inline renames.
- **Port** the visibility, slug and count rules from `core/server/models/tag.js`, `core/server/models/base/plugins/generate-slug.js` and `core/server/models/tag-public.js`. Compare the protected slug and post count tests in `test/e2e-api/admin/tags.test.js` and browsing in `test/e2e-api/content/tags.test.js`. Full transliteration remains unverified.
- **Replace** the linked-record lock and detach in `Tag.destroy` with a conditional D1 delete and cascading foreign keys. Tag changes advance the public revision in the same transaction.

## Source and comparison scope

The [pinned Ghost trace](../../migration/inventory/publish.md) observed an owner saving Harbor notes, publishing to the web without email, then reading the original Lexical as staff and rendered HTML as a visitor. The other expectations below come from source at [Ghost v6.85.0](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost). The upstream suites were inspected only.

- **Replace** the connection in `core/server/data/db/configure-knex.ts` and the locked edit in `core/server/models/post.js` (`Post.edit`) with Drizzle and a conditional D1 write. See the stale save in `test/e2e-api/admin/posts.test.ts`.
- **Replace** the transaction in `core/server/services/posts/posts-service.js` (`editPost`, including `createOrRetryEmail`) with the batch above. The rollback, retry and overlap expectations come from `test/integration/services/email-service/atomic-publish.test.ts`.
- **Port** the publication timestamp, public status filter and published ordering from `core/server/models/post.js` (`publishedForPublic`, `orderDefaultRaw`). Compare the author filter and tied-date pagination tests in `test/e2e-api/content/posts.test.js`. The pilot filters by a single author ID. Ghost also supports multiple authors and additional filter syntax.
- **Port** the `posts.type` and `show_title_and_feature_image` defaults from `core/server/data/schema/schema.ts`. The `pagesOnly` filters in `core/server/api/endpoints/pages.js` and `pages-public.js` scope reads. In `utils/serializers/input/pages.js`, `add` forces the type, `destroy` matches it and `setDefaultOrder` sorts public pages by title. `Post.onSaving` checks slugs through `generateSlug` across statuses. Compare the collision and title toggle in `test/e2e-api/admin/pages.test.js` and the public browse and restricted format cases in `test/e2e-api/content/pages.test.js`.
- **Replace** the locked save used by `PostsService.editPage` with the same conditional write as posts. The [page tests](test/pages.test.ts) upgrade an existing post with a pending email, verify type and slug checks, and force a failed revision update while publishing a large draft. A retry publishes the original draft once.
- Fixtures use the paragraph, extended text and image shapes in `test/utils/fixtures/email-service/golden-post.json`. HTML is a fixture input. Rendering, card editing, staff permissions, restricted reader access and HTTP responses require separate comparisons.

## Local results for #8

Run `pnpm parity storage.test.ts` with Docker and port 2370 free. The [reference test](../parity/test/storage.test.ts) submitted the same [UTF-8 fixtures](test/content.ts) to Ghost 6.85.0 on SQLite. Both sizes reopened with identical Lexical and rendered HTML. The first stale publish attempt returned 200 because all writes shared a second. Waiting across the timestamp boundary and checking that the revision advanced reproduced 409 `UPDATE_COLLISION` with the newer draft unchanged. The D1 repository advances even same-tick edits. Its email batch also skips an existing pending email when republishing after withdrawal.

Node 26.15.0, Drizzle 0.45.4, Miniflare 5.20261216.0, workerd 1.20261216.1, compatibility date 2026-12-16 with `nodejs_compat`. Six tests passed on repeat. One verbose run took 3.24 s. Times below include runtime setup and teardown.

| Case                                        | Observed result                                                                                                                                                        |   Time |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -----: |
| Harbor notes                                | Draft hidden, image edit reopened, publisher and HTML retained, email absent, withdrawn slug hidden                                                                    | 431 ms |
| 1,140 UTF-8 paragraphs                      | 1,097,910 bytes Lexical and 897,180 bytes HTML reopened exactly. An attempted 2,030,090-byte replacement rolled back. Original published intact.                       | 756 ms |
| Two editors at the same instant             | One winner, one null result. Stale newsletter attempt created no email.                                                                                                | 357 ms |
| Forced email insert failure                 | Test trigger aborted the write. Draft and timestamp unchanged, public lookup and email empty. Two simultaneous retries produced one pending email and one publication. | 413 ms |
| Published + public + owner, tied timestamps | Six records, four public, three matching owner. Limit two returned IDs 3 and 2, then 1, then empty. Count stayed three and page one repeated exactly.                  | 496 ms |
| Bound statements                            | 100 parameters and 100,000 SQL bytes accepted. One more of either failed.                                                                                              | 367 ms |

The first large fixture had only 1,820,090 combined bytes and failed the test's 1.9 MB minimum. Increasing its paragraph count exercised the intended boundary.

[Cloudflare's limits](https://developers.cloudflare.com/d1/platform/limits/) apply per statement. Raw local inserts accepted a 2,000,001-byte string despite the hosted 2,000,000-byte row limit. The migration checks all stored UTF-8 values against 1,999,900 bytes, reserving 100 bytes for record headers. Parameters keep body text out of SQL. Before adding tags, a single edit or read used one statement. Newsletter publication and filtered listing each used two statements in one binding call.

[Gap G01](../../migration/gaps.md#g01) remains open beyond this pilot. Ghost's `core/server/data/schema/schema.ts` permits much larger documents. The single-row design rejects oversize writes without truncation. Larger imports need a storage design and a tested API error contract before schema acceptance. Hosted limits, real publication load, distributed retries and full newsletter behavior remain unverified.
