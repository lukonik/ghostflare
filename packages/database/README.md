# D1 posts, pages, tags and authors

Run from the workspace root after installing dependencies.

```sh
pnpm --filter @ghostflare/database typecheck
pnpm --filter @ghostflare/database test --reporter verbose
```

Each [post](test/posts.test.ts) and [page](test/pages.test.ts) test starts a fresh Miniflare with a local workerd D1 binding, applies the relevant migrations in batches and disposes the runtime. Vitest runs the [Drizzle repository](src/index.ts) in Node through the binding proxy. No publication, account, secrets, deployed Worker or reference checkout are required.

## Contract and atomicity

Apply migrations through [0019_newsletter_delivery.sql](migrations/0019_newsletter_delivery.sql) before using this repository. Existing rows default to posts with `showTitleAndFeatureImage` enabled. Use `createPostRepository(env.DB)` for posts and `createPostRepository(env.DB, "page")` for standalone pages. The type scopes every operation except `slugOwner`. All statuses reserve their slugs across both types. Pages publish to the web only.

The caller authenticates staff, checks permissions, resolves the author and newsletter, validates fields and passes both Lexical and its rendered HTML. `findById`, `findBySlug` and `findByUuid` return the private document. By default `findPublicById`, `findPublicBySlug` and `listPublic` select only published public documents. Explicit readers can see published restricted titles. Pass `"anonymous"` for visitors or `{ uuid }` from a verified member session. The legacy `"member"` reader gives verified members free access only. Public queries omit Lexical and the preview UUID. The listing returns posts, access decisions and the filtered total from the same database snapshot.

`listAdmin` follows `Post.orderDefaultRaw` for both types. Scheduled items come first, then drafts, then published items. Each group shows the most recent publication date first, except drafts which sort by last edit. A withdrawn draft's previous publication date does not affect its order. Page rows include Lexical by default. The optional `formats` argument selects Lexical, HTML or both. Post listings omit both bodies.

The [public revision migration](migrations/0005_public_cache.sql) changes the Cache API namespace in the same transaction as any change to published posts or pages. A late fill still writes to the previous namespace. The [two-Worker test](../parity/test/cache.test.ts) uses all migrations on a shared local binding. After a visibility change it verifies new responses even when the old public HTML and JSON were warm.

`edit` matches the ID and exact ISO `updatedAt` in the write itself. Each success advances the timestamp by at least one millisecond. A null result means no row matched. The API must distinguish a missing post from a stale version (409, `UPDATE_COLLISION`). Publishing sets a missing publication time and records the supplied publisher on transition. Only the single-author pilot may default the publisher to the author.

A web-only edit batches the post update with reads of its tags and authors. For a newsletter, use **one [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)** for the conditional draft update and pending email insert. Keep these statements adjacent. SQLite `changes()` checks that the immediately preceding update affected one row. A stale update then creates no email. An insert failure aborts the entire batch. The post ID uniquely identifies the pending email. Dispatch and events belong after a successful, non-null result. The [newsletter outbox](#newsletter-delivery) keeps a durable record of outstanding work after a lost response or interrupted dispatch. This package sends no mail.

## Member profiles and subscriptions

Apply [0015_member_preferences.sql](migrations/0015_member_preferences.sql) after 0014. Each member keeps their Better Auth UUID. A separate 24-character ID identifies the same reader in Admin. The migration creates profiles for existing readers without guessing newsletter consent. The default newsletter takes its name from the publication at setup and keeps that name across title changes.

[The member repository](src/members.ts) registers the verified email and initial choices in one D1 batch. A repeated link cannot replace an existing member's profile or resubscribe them. An omitted selection applies the active defaults. An empty list opts out. Changes to active subscriptions preserve archived associations. Each actual join or removal writes an event in the same transaction. Notification flags are independent of the newsletter list.

For signed-in writes pass the live member session ID to `editMember`. Only the authenticated signed-link paths may omit it. The [D1 tests](test/members.test.ts) cover migration, concurrent registration, revoked or mismatched sessions, pagination with multiple subscriptions, transition counts and rollback after a failed insert. Use the [browser and HTTP checks](../parity/README.md#compare-member-profiles-and-subscriptions) for the two API projections and sign-out.

## Paid tiers and complimentary access

Apply [0016](migrations/0016_tiers.sql) after 0015 in one D1 batch. This rebuilds the posts visibility constraint and preserves bylines, tags, pending mail and scheduled dates. Existing readers start free. The default paid tier takes its name from the publication when available. Tier edits rotate the public cache revision. Only the versioned post write can replace selected tiers.

[Tier operations](src/tiers.ts) port the validation in Ghost’s `services/tiers/tier.js` and the single complimentary product rule in `services/members/members-api/repositories/member-repository.js`. Staff can assign one active paid tier or revoke access with an empty list. Archiving prevents new grants and preserves existing ones. Changing a grant records product transitions in the same batch. These grants have no expiry or billing provider.

[Public queries](src/index.ts) port `checkPostAccess` in `services/members/content-gating.js` and the paywall branch of `forPost` in `api/endpoints/utils/serializers/output/utils/post-gating.js`. A complimentary grant unlocks paid content and posts selecting its tier. Empty selections and queries with `omitTiers` keep selected-tier posts locked. When access is denied, the database returns only HTML before the first `<!--members-only-->` marker or an empty string if no marker exists. Always derive excerpts from that result. The [D1 tests](test/tiers.test.ts) cover upgrades, rollback, repeat writes, role changes and the same reader across grant changes.

## Paid subscription changes

Apply [0017](migrations/0017_paid_subscriptions.sql) in one D1 batch after 0016. Existing grants and newsletter choices stay in place. The controlled provider fixture supplies links from `stripe_customers.customer_id` to the Admin member ID and from `stripe_products.product_id` to a paid tier. The webhook cannot create customer links. It records prices for the retrieved product in the same batch as the subscription. Composite foreign keys prevent a price moving to another product or a product granting a different tier.

Read `stripeSubscriptionVersion` before retrieving the current subscription from the provider. Pass that version and the validated snapshot to [`applySubscriptionEvent`](src/subscriptions.ts). A competing update causes `SubscriptionConflictError` and requires a fresh retrieval. Even an unchanged observation advances the internal version so a slower retrieval cannot overwrite it. Repeating the same state leaves member timestamps and histories unchanged. An old event can reveal a later change on retrieval, so neither the event ID nor the time of the original event determines which subscription state wins.

For an unknown product, `stripeTierId` follows Ghost’s `ProductRepository.getDefaultProduct` and selects the active paid tier with the lowest monthly price. The guarded write checks this choice again and saves the association. Later price edits and archival leave that association intact. If no default exists, an existing subscription that moves to an unknown product loses its old access. The member response omits the unmapped item. Retry after a tier becomes available.

Ghost’s `linked-subscription.ts` grants access for active, trialing, unpaid and past-due subscriptions, including those due to end at period close. A paid subscription replaces a permanent complimentary grant. An inactive subscription removes a grant for its own product, including a grant restored since the last sync. Other active subscriptions keep their tiers. A Stripe price nicknamed “Complimentary” in any case grants comped access. An active paid price takes precedence. Incomplete subscriptions stay out of the API, and canceled ones remain visible in history without granting access.

[Local tests](test/subscriptions.test.ts) exercise rollback, concurrent retrieval, overlapping plans, repeated notifications, default product selection, daily through yearly billing, nullable tiered prices, reader access and large histories. This repository performs no checkout, provider writes, invoicing, mail or automation dispatch.

## Newsletter audiences

Apply [0018](migrations/0018_newsletter_audience.sql) in one D1 batch after 0017. Existing preferences and posts keep their values. The new suppression flag defaults to off. The optional post subject is limited to 300 characters and counts toward the existing row size limit. Setting it creates no email record.

Pass `audience` to `browseMembers` with an active newsletter slug. Omit `segments` to include all eligible subscribers or pass an empty list to match nobody. Matching several terms still counts each member once. The paid checkbox includes complimentary access. Use `order: "id"` for stable pages. See the [member](test/members.test.ts), [subscription](test/subscriptions.test.ts) and [preview](../parity/README.md#compare-newsletter-audience-and-email-preview) checks.

## Newsletter delivery

Apply [0019](migrations/0019_newsletter_delivery.sql) in one D1 batch after 0018. Old pending rows have no verifiable recipients or content. The upgrade keeps them out of dispatch and blocks an explicit newsletter publish for the same post until the old intent is resolved.

- **Port** Ghost’s `PostEmailHandler.createOrRetryEmail` and `EmailService.createEmail` publication boundary. Pass `newsletter: {id, audience, filter}` on an authorized draft-to-published edit. Resolve the active newsletter and validate the original filter and its parsed audience together in the caller. [The repository](src/newsletters.ts) checks the current newsletter ID and slug and saves the updated document, byline, tier selection and one row per eligible subscriber in the same transaction. The body uses a separate row so a near-limit document needs no additional JSON escaping. A stale edit cannot create a job. Republication cannot create a second email.
- **Replace** the sending job and batch locks with indexed D1 claims. After commit, queue the email ID. `dueEmails` recovers missed wake-ups, delayed refusals and interrupted submissions. `claimDelivery` checks publication, the original address, current membership, segment, consent and suppression in the claim transaction. The caller gets the latest member identity and tier slugs for personalization. Each call expires up to 100 abandoned claims, handles up to 32 exclusions and claims at most one recipient. Check `hasDueDelivery` after the loop, including after a null result.
- **Port** `sending-status.ts` retry eligibility and recipient accounting. Pass the stable delivery ID to the provider. `finishDelivery` accepts only the current attempt token. A known temporary refusal waits five seconds, then ten, then fails. A provider acceptance is terminal. An ambiguous response or a five-minute interrupted claim prevents manual retry of the email. `retryEmail` requires a published post and active newsletter and resets only known failures. The report distinguishes the initial audience, submitted, excluded, failed and unknown counts. On success the final email count reflects provider acceptances.

[Local D1 checks](test/newsletters.test.ts) cover rollback, overlapping publishers and consumers, interruption before enqueue and after simulated acceptance, audience changes, partial failure, manual retry, 105 opt-outs and a large document. Compare the pinned Ghost suites in `ghost/test/integration/services/email-service/{atomic-publish,recipient-preparation,recipient-accounting}.test.ts` and `ghost/test/unit/server/services/email-service/sending-status.test.ts`.

**Deletion and recovery.** As in Ghost’s `schema.ts` email table, the post ID remains unique and independent of the post’s lifetime. Deleting the parent preserves the snapshot, recipient outcomes and outstanding tokens. An active submission can settle. The next consumer fails unclaimed work when the original post is missing or withdrawn. A new post with the same ID and a different UUID cannot authorize recovery.

`claimDelivery` checks the request age in the same transaction. Ghost’s `send-eligibility.ts` and `shared/config/defaults.json` allow a send through 86,400,000 ms after the editorial request. A later wake-up marks due work failed without sending. Only a successful explicit retry refreshes the deadline. Neither a temporary refusal nor a new queue signal extends it. A claim that expired without a receipt remains unknown and blocks retry. See Ghost’s `test/unit/server/services/email-service/send-eligibility.test.ts` for the exact cutoff, the [upgrade test](test/pages.test.ts) for preexisting records and the [delivery tests](test/newsletters.test.ts) for deletion and delayed recovery.

**Limits.** Ghost prepares recipients in a job. This implementation freezes the audience during publish and rechecks eligibility on claim. A change after claim can race the external request. Unknown outcomes require reconciliation. The database retains the snapshot and recipient addresses after post deletion. This local check does not establish production retention policy, hosted throughput, MySQL relay behavior or scheduled newsletter delivery. The publication transaction grows with audience size.

## Feature images

Apply migration 0012 in one D1 batch. It adds two nullable columns and rotates the public cache revision. Existing posts and pages keep their publication dates and edit versions. Pass `featureImage` (up to 2,000 characters) and `featureImageAlt` (up to 191) independently. Omit a field to preserve it or send `null` to clear it. The caller handles URL normalization. Both fields are public metadata, including on members-only previews. The display flag controls rendering separately.

- **Port** the limits in Ghost's `core/server/data/schema/schema.ts` and the flat fields in `core/server/api/endpoints/utils/serializers/output/mappers/posts.js`. Store the URL and alt text together on the versioned row. Ghost keeps the alt text in `posts_meta`.
- **Check** [partial edits, restricted reads and UTF-8 limits](test/posts.test.ts) and [upgrade rollback, retry and scheduled publication](test/scheduling.test.ts). Both fields count toward the row budget, including the reserved publisher space for scheduled items.

## Featured posts and sharing metadata

Apply [0013](migrations/0013_featured_posts.sql) and [0014](migrations/0014_sharing_metadata.sql) in order, each in one D1 batch. Both rotate the public revision. Existing records keep their timestamps and begin with `featured` false and no overrides. Featured selection uses published posts ordered by publication date and ID. The post size check includes the new text and still reserves room for the publisher of a scheduled post.

For posts, pages and tags, use `meta_title`, `og_title` and `twitter_title` (300 characters each), the corresponding `_description` fields (500 each), and `canonical_url`, `og_image` and `twitter_image` (2,000 each after URL expansion). Posts and pages also accept `custom_excerpt` (300). Omit overrides to preserve them or pass `null` to clear them. These values are public. Reader access still controls the body and excerpts derived from it.

## Scheduled publication

Apply migration 0011 in **one D1 batch**. Rebuilding the status constraint requires temporarily moving the foreign-key references to posts. The [upgrade test](test/scheduling.test.ts) interrupts restoration, checks rollback, retries and compares bylines, tags, pending mail, page settings and the public revision.

- **Port** `Post.onSaving` and `Post.permissible` in `ghost/core/server/models/post.js`. Only a scheduled status makes a date a deadline. Pass a canonical UTC ISO timestamp. A date-only write changes an existing schedule. Changing status to draft cancels it. Omitting the date retains the previous value and an explicit null clears it. The previous publisher survives scheduling and cancellation.
- **Replace** the post scheduler's in-memory callbacks and lock with `publishDue(env.DB, controller.scheduledTime)`. The Worker awaits this operation on every tick. A single indexed update matches scheduled rows due at or before the supplied epoch milliseconds. The write keeps the chosen date, selects the current Owner as Ghost's internal publisher and advances the version. The public revision changes in the same transaction. The result counts published items, excluding cache trigger writes. Concurrent ticks and retries skip rows that already changed status.
- **Check** cancellation, rescheduling, a missed tick, a missing Owner, a failed cache trigger and a large document in the [D1 suite](test/scheduling.test.ts). The write fails atomically if the publication has no Owner. Restore the Owner before retrying. [HTTP comparisons](../parity/README.md#compare-scheduled-publication) exercise the built handler. These are web-only schedules. See #34 for preview and #35 for delivery.

## Authors and profiles

The [author migration](migrations/0010_authors.sql) copies each post and page's original staff ID into position zero. The foreign key requires a matching staff row. A [missing staff ID](test/author-migration.test.ts) aborts the migration. Restoring that record allows a retry. The [upgrade test](test/pages.test.ts) preserves the original post, its pending email and its legacy owner's derived slug.

Pass ordered `authorIds` to create or edit a byline. The first ID also populates `authorId`. A lone `authorId` replaces the byline with that writer. Omit both fields when editing unrelated properties. The [author repository](src/authors.ts) resolves IDs, slugs or emails in that order, falls back to the owner on a miss and keeps the first occurrence of each ID. The caller checks whether the actor may assign authors. An empty byline is invalid.

- **Port** `matchAuthors` and `serialize` in `core/server/models/relations/authors.js`. The first writer becomes the primary author. Archive and staff filters include coauthors. The primary filter matches only position zero.
- **Port** `Author.shouldHavePosts`, `filteredCollection` in `core/server/models/base/plugins/filtered-collection.ts` and `User.countRelations`. A published page makes an author public. Only published posts count toward the public total for that author. Authors without either are absent from reads and pagination. Compare `test/e2e-api/content/authors.test.js` and the slug ordering cases in `test/legacy/api/content/authors.test.js`.
- **Replace** linked-record locking with conditional relation changes in the same D1 batch as the post. The [author tests](test/authors.test.ts) force a foreign key failure, race two saves and reopen a near-limit document with 110 authors. Updating a public profile rotates the cache revision independently of post edits. Public rows select only the profile fields. Authenticated Admin callers can load staff records separately.

## Tags and archives

[Tag assignments](src/tags.ts) accept an ID, a name or a slug. Omitting `tags` preserves the saved order and `[]` clears it. The same version check protects every assignment write before the post update in the batch. A slug conflict retries resolution once. An invalid ID or a failed link or email write leaves the original post and assignments intact. Reads batch separate rows for tags alongside the requested documents. The [D1 tests](test/tags.test.ts) reopen a large post with 105 assignments.

The keyed Content API can query internal tags. Public tag listings return tags with published posts or pages, but the pagination total includes unused tags. A public tag on a published page alone has an empty archive and `count.posts` of zero. A published document's first tag is primary only when public. On a disposable Ghost 6.85.0 publication, deleting Sea from a post tagged Sea then Rocks made Rocks primary on read. Both APIs still returned zero posts for `primary_tag:rocks` and one for `tag:rocks`. The former checks stored position zero, which deletion leaves vacant.

- **Port** `Post.onSaving`, `Post.tags` and the primary-tag filter in `core/server/models/post.js`. Compare reordering, conflicting slugs and case variants in `test/legacy/models/model-posts.test.js`. Existing IDs here attach the saved tag. Rename shared tags through the tag repository. Ghost also allows inline renames.
- **Port** the visibility, slug and count rules from `core/server/models/tag.js`, `core/server/models/base/plugins/generate-slug.js` and `core/server/models/tag-public.js`. Compare the protected slug and post count tests in `test/e2e-api/admin/tags.test.js` and browsing in `test/e2e-api/content/tags.test.js`. Full transliteration remains unverified.
- **Replace** the linked-record lock and detach in `Tag.destroy` with a conditional D1 delete and cascading foreign keys. Tag changes advance the public revision in the same transaction.

## Source and comparison scope

The [pinned Ghost trace](../../migration/inventory/publish.md) observed an owner saving Harbor notes, publishing to the web without email, then reading the original Lexical as staff and rendered HTML as a visitor. The other expectations below come from source at [Ghost v6.85.0](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost). The upstream suites were inspected only.

- **Replace** the connection in `core/server/data/db/configure-knex.ts` and the locked edit in `core/server/models/post.js` (`Post.edit`) with Drizzle and a conditional D1 write. See the stale save in `test/e2e-api/admin/posts.test.ts`.
- **Replace** the transaction in `core/server/services/posts/posts-service.js` (`editPost`, including `createOrRetryEmail`) with the batch above. The rollback, retry and overlap expectations come from `test/integration/services/email-service/atomic-publish.test.ts`.
- **Port** the publication timestamp and public status filter from `core/server/models/post.js` (`onSaving`, `publishedForPublic`). An author ID or slug matches any position in the byline. A primary author slug matches only the first position. Broader filter combinations remain under #39.
- **Port** the public post order from `setDefaultOrder` in `core/server/api/endpoints/utils/serializers/input/posts.js`. Source archives use this Content API order through `core/frontend/services/data/fetch-data.js`. Sort by publication date and then ID, both descending. Compare dates at whole-second precision to match `fixDatesWhenSave` in `core/server/models/base/plugins/data-manipulation.js`. Compare the tied-date pagination case in `test/e2e-api/content/posts.test.js`. The [D1 regression](test/posts.test.ts) edits the last of 13 tied posts. It stays on page two of both the secondary tag and coauthor archives. Withdrawal leaves 12 posts and an empty second page. Republishing in the same second restores the original order.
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
