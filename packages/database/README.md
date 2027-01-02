# D1 posts, pages, tags and authors

Run from the workspace root after installing dependencies.

```sh
pnpm --filter @ghostflare/database typecheck
pnpm --filter @ghostflare/database test --reporter verbose
```

Each [post](test/posts.test.ts) and [page](test/pages.test.ts) test starts a fresh Miniflare with a local workerd D1 binding, applies the relevant migrations in batches and disposes the runtime. Vitest runs the [Drizzle repository](src/index.ts) in Node through the binding proxy. No publication, account, secrets, deployed Worker or reference checkout are required.

## Contract and atomicity

Apply migrations through [0039_staff_recommendation_notifications.sql](migrations/0039_staff_recommendation_notifications.sql) before using this repository. Existing rows default to posts with `showTitleAndFeatureImage` enabled. Use `createPostRepository(env.DB)` for posts and `createPostRepository(env.DB, "page")` for standalone pages. Pages publish to the web only. All statuses reserve their slugs across both types.

[`availableSlug`](src/index.ts) looks up the first free candidate across that shared namespace in one statement. It tries the base, then `-2`, `-3` and so on, stopping at the first available number. Pass the record ID as the second argument when suggesting a slug or saving a title with a new slug. Only that record may reuse its own address. An edit with no slug retains the saved address. An explicit slug change alone keeps the old slug occupied during lookup. The unique index still rejects a competing write that takes the same slug before the batch commits. See the [D1 tests](test/pages.test.ts) and [local read costs](../../migration/remediation/G12d-draft-slugs.md#database-cost).

### Publication locale

Apply [0036](migrations/0036_publication_locale.sql) after 0035 on each local D1 database. The nonempty locale defaults to `en` for both new and existing rows. An active Owner or Administrator can update it independently of timezone. The [repository tests](test/publication.test.ts) check concurrent edits, rejected writes and the unchanged public settings projection. The [populated upgrade test](test/comment-reports.test.ts) retains a custom timezone, support address, discussion and report.

Apply [migration 0037](migrations/0037_staff_comment_notifications.sql) after 0036 on each local D1 database. Existing and new staff start with Comments notices enabled. The [upgrade checks](test/staff-comment-notifications.test.ts) cover preserved staff columns, private changes and constraints.

Apply [0038](migrations/0038_announcement_settings.sql) and then [0039](migrations/0039_staff_recommendation_notifications.sql) before opening the updated Worker. Existing staff and new accounts start with Recommendations enabled, even if Comments is off. The [Recommendations tests](test/staff-recommendation-notifications.test.ts) check both defaults, public bylines, same-email members and rollback of invalid combined edits.

### Publication timezone

Apply [0035](migrations/0035_publication_timezone.sql) after 0034 before starting the Worker. New and upgraded publications default to `Etc/UTC`. Admin settings read and update this column. The public settings projection stays unchanged. The [upgrade and concurrent write tests](test/publication.test.ts) check that unrelated edits survive.

### Member support address

Apply [0034](migrations/0034_members_support_address.sql) in one D1 batch after 0033. New and upgraded publications start with `members_support_address` set to `noreply`. An active Owner or Administrator can save a full address. [Admin and public settings](src/staff.ts) read the same stored value. The Worker derives `support_email_address` for the **Contact support** link. The migration and subsequent saves refresh the public revision. [Publication tests](test/publication.test.ts) cover defaults, permissions, rollback and partial edits. The [report test](test/comment-reports.test.ts) checks that the upgrade and a custom address preserve the discussion and its report.

### Portal and newsletter preferences

[Migration 0031](migrations/0031_portal_and_email_settings.sql) gives new and existing publications a visible signup name field, recipient mode `visibility` and filter `all`. It refreshes the public revision. The keyed settings response includes `portal_name` and `editor_default_email_recipients`. Only [Admin settings](src/staff.ts) include `editor_default_email_recipients_filter`. The filter can contain internal member segments. Turning off the newsletter switch saves `disabled` and a null filter. Changing subscription access alone preserves all three values. See the [paired checks](../../migration/remediation/G15h-controls.md).

### Default post access

[Migration 0030](migrations/0030_default_content_visibility.sql) adds `default_content_visibility` and `default_content_visibility_tiers` to the publication. New and upgraded sites start with `public` and the JSON string `[]`. The [Admin endpoint](../../apps/worker/src/posts/admin.ts) reads both fields together on creation when it needs a default. Switching modes preserves the tier list. Only the `tiers` mode uses it. Existing posts and pages retain their saved audience. [Publication tests](test/publication.test.ts) cover migration, changes of staff role and independent edits.

### Subscription access

[Migration 0029](migrations/0029_members_signup_access.sql) keeps free signup open on existing and new publications. The publication row accepts `all`, `paid`, `invite` and `none`. The migration refreshes the public revision so cached Content settings include the new fields. Later edits use the existing publication trigger. The [D1 tests](test/publication.test.ts) cover upgrades, independent site access, invalid policies and staff permission changes.

### Content API offers

Apply [migration 0028](migrations/0028_content_offers.sql) after 0027. The offers table starts empty. The [reader](src/offers.ts) loads the offer and current tier name in one query. Signup offers require a tier. Retention offers have none. An archived offer remains readable by ID with its archived status. The response omits the code, coupon ID and timestamps.

The [D1 checks](test/offers.test.ts) seed synthetic offers directly. They cover discount and duration limits, invalid combinations, tier changes and rollback after a failed tier assignment. Offer management, checkout and redemption remain separate work.

### Content API recommendations

Apply [migration 0027](migrations/0027_content_recommendations.sql) after 0026. It adds an empty directory and two event tables. The [reader](src/recommendations.ts) returns the requested page and the unfiltered total in one D1 batch. Ghost skips invalid entries after paging. Ordering by clicks or subscriptions returns only the requested aggregates. Member and event identifiers remain private.

The [D1 checks](test/recommendations.test.ts) seed local rows directly and cover malformed entries, event rollback, member deletion and a 201-entry directory. Filters use the same limits as newsletters. Ordering accepts up to 1,024 characters. This reader does not create recommendations, retrieve metadata or record events.

### Content API newsletters

Apply [migration 0026](migrations/0026_content_newsletters.sql) in one D1 batch after 0025. Earlier versions stored no sender address or timestamps for newsletters. Existing entries receive a null sender and the UTC migration time for both dates. New entries record their creation time, and edits update the modification time. The migration keeps IDs, subscriptions and event history intact.

The [newsletter directory](src/newsletter-directory.ts) returns the eleven public fields for active newsletters, including paid ones. It drops filters and ordering on private fields. Page and count use one D1 snapshot. The [local D1 checks](test/newsletter-directory.test.ts) cover upgrades, denied and failed writes, ordering ties, nested filters and a 201-entry list. As with post queries, filters are limited to 8,192 characters, 32 predicates and ten levels of nesting. Ordering accepts up to 1,024 characters. A repeated field uses the last direction.

### Publication privacy

[Migration 0025](migrations/0025_private_site.sql) leaves upgraded publications public. It generates a private feed identifier for each existing and new publication. Code changes preserve that identifier. Keep the feed URL, access code and D1 backups private.

The [settings repository](src/staff.ts) separates `privateSiteSettings` from the fields used by templates and the Content API. An active Owner or Administrator can update the access code and visibility together. The same write advances the public cache revision. The [D1 checks](test/publication.test.ts) cover upgrade, setup, code rotation, demotion and rollback.

### Publication credentials

[Migration 0023](migrations/0023_api_keys.sql) adds custom integrations and API keys to each publication. It leaves existing Better Auth sessions and the original browser Content key intact. Every new key belongs to a staff user or an integration. Deleting that parent removes its keys. Concurrent first reads of a personal key converge on one row. A D1 batch creates the integration and both keys together. A failed second key rolls back the first and the parent.

The [key repository](src/api-keys.ts) checks the active staff role before exposing integration secrets. Staff tokens use the current user on every request. A custom integration carries its integration ID and key ID into conditional writes. The Content API looks up only the key type before checking the public cache. Rotation preserves the ID and replaces just that secret. The next request verifies against the new value.

**Treat D1 and its backups as sensitive.** Ghost-compatible signing and key retrieval require recoverable secrets. Keep database dumps, request headers and raw key responses out of logs and reports. The [isolated D1 checks](test/api-keys.test.ts) cover rollback, two databases, revocation, role changes and simultaneous requests. Hosted concurrency and large directories remain open.

### Publication webhooks

[Migration 0024](migrations/0024_webhooks.sql) starts with no subscriptions. Deleting an integration removes its webhooks. Editing its metadata preserves them unless the caller supplies `webhooks: []`, which clears that integration's hooks in the same transaction. Active Owners and Administrators can list and manage them. An integration's current Admin key can manage only its own hooks. The Worker validates supported events and destinations. Keep signing secrets, target URLs and database diagnostics private.

The [repository](src/webhooks.ts) follows Ghost's `Webhook.getByEventAndTarget` comparison across the publication. It stores the original URL for delivery and a lowercased key for uniqueness. Ghost checks duplicates on creation in `WebhooksService.add`. The D1 constraint also rejects edits that would create duplicates.

An edit advances a private revision. Delivery checks that revision before sending and again when recording the latest time, status and error or removing a hook on a reported 410. An edit after the first check can still race an outgoing request. The [D1 tests](test/webhooks.test.ts) cover overlapping registrations, large fields, role and integration changes, failed edits and delayed responses.

When supplied, the `publishDue` callback receives only due posts after the publication batch commits. It gets the previous and committed versions so the Worker can skip posts that have since changed. The [schedule tests](test/scheduling.test.ts) cover rollback and concurrent ticks. Delivery is best effort. A lost callback has no durable retry.

**Post revisions contain private content.** The [webhook history](src/post-revisions.ts) stores up to 25 full Lexical snapshots per post, including drafts. Saving a post creates the first snapshot, including on the first save after upgrading. Later snapshots cover published saves, withdrawals and changed drafts or schedules more than ten minutes after the last snapshot. Explicit editor saves on demand are outside this batch. The caller supplies `revisionAuthorId` for the editor. Scheduled publication uses the Owner. Deleting a post removes its history.

Each snapshot occupies its own row. A webhook reads the retained rows in ascending order through the triggering post version. Subsequent pruning or deletion can shorten the history before delivery. The [post tests](test/posts.test.ts) cover a large document, retention, editor attribution, stale writes and rollback. Hosted limits for large histories and payloads remain unverified.

### Post records

The caller authenticates staff, checks permissions, resolves the author and newsletter, validates fields and passes both Lexical and its rendered HTML. `findById`, `findBySlug` and `findByUuid` return the private document. By default `findPublicById`, `findPublicBySlug` and `listPublic` select only published public documents. Explicit readers can see published restricted titles. Pass `"anonymous"` for visitors or `{ uuid }` from a verified member session. The legacy `"member"` reader gives verified members free access only. These reader queries omit Lexical and the preview UUID. The listing returns posts, access decisions and the filtered total from the same database snapshot.

`listAdmin` follows `Post.orderDefaultRaw` for both types. Scheduled items come first, then drafts, then published items. Each group shows the most recent publication date first, except drafts which sort by last edit. A withdrawn draft's previous publication date does not affect its order. Page rows include Lexical by default. The optional `formats` argument selects Lexical, HTML or both. Post listings omit both bodies.

The [public revision migration](migrations/0005_public_cache.sql) changes the Cache API namespace in the same transaction as any change to published posts or pages. A late fill still writes to the previous namespace. The [two-Worker test](../parity/test/cache.test.ts) uses all migrations on a shared local binding. After a visibility change it verifies new responses even when the old public HTML and JSON were warm.

For an unchanged draft body, Admin calls [confirmDraftSave](src/post-revisions.ts) to recheck the type, ID, status and version. A matching post can still need a recovery snapshot for an earlier edit. The snapshot and version check share a batch. The draft keeps its timestamp. Page saves check the version without writing webhook history.

`edit` matches the ID and exact ISO `updatedAt` in the write itself. Each success advances the timestamp by at least one millisecond. Post edits use the history table from [0024](migrations/0024_webhooks.sql) to advance past a later recovery snapshot even within the same millisecond. A null result means no row matched. The API must distinguish a missing post from a stale version (409, `UPDATE_COLLISION`). Publishing sets a missing publication time and records the supplied publisher on transition. Only the single-author pilot may default the publisher to the author.

A web-only edit batches the post update with reads of its tags and authors. For a newsletter, use **one [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)** for the conditional draft update and pending email insert. SQLite `changes()` checks that the immediately preceding update affected one row. Only the optional revision attribution step can come between those writes. It checks the same guard and updates one row for each successful publication. A stale update creates no email. An insert failure aborts the entire batch. The post ID uniquely identifies the pending email. Dispatch and events belong after a successful, non-null result. The [newsletter outbox](#newsletter-delivery) keeps a durable record of outstanding work after a lost response or interrupted dispatch. This package sends no mail.

## Member profiles and subscriptions

Apply [0015_member_preferences.sql](migrations/0015_member_preferences.sql) after 0014. Each member keeps their Better Auth UUID. A separate 24-character ID identifies the same reader in Admin. The migration creates profiles for existing readers without guessing newsletter consent. The default newsletter takes its name from the publication at setup and keeps that name across title changes.

[The member repository](src/members.ts) registers the verified email and initial choices in one D1 batch. A repeated link cannot replace an existing member's profile or resubscribe them. An omitted selection applies the active defaults. An empty list opts out. Changes to active subscriptions preserve archived associations. Each actual join or removal writes an event in the same transaction. Notification flags are independent of the newsletter list.

For signed-in writes pass the live member session ID to `editMember`. Only the authenticated signed-link paths may omit it. The [D1 tests](test/members.test.ts) cover migration, concurrent registration, revoked or mismatched sessions, pagination with multiple subscriptions, transition counts and rollback after a failed insert. Use the [browser and HTTP checks](../parity/README.md#compare-member-profiles-and-subscriptions) for the two API projections and sign-out.

A signed-in reader can save a [name](../../migration/remediation/G16a-email-name.md), a [newsletter selection](../../migration/remediation/G16a-email-newsletter.md) or the [comment notification preference](../../migration/remediation/G16a-email-comments.md) separately while verifying a new email address. `editMember` advances matching pending versions in the same D1 batch as the member and preference writes. Every write checks the same live session. A failed newsletter insert or profile update rolls the batch back.

The signed-in [Unsubscribe from all emails](../../migration/remediation/G16a-email-unsubscribe.md) action also preserves pending verification when it submits exactly an empty newsletter list and `enable_comment_notifications: false`. A failed newsletter removal rolls back the notification change and both versions. Other combined edits and writes through a signed unsubscribe link do not carry pending versions forward.

Only pending changes matching the previous UUID, address and version advance. An edit still saves when none match. The link keeps its expiry and use count. Confirmation rechecks the current member, address, version, grants, provider status and destination before changing the email.

## Paid tiers and complimentary access

Apply [0016](migrations/0016_tiers.sql) after 0015 in one D1 batch. This rebuilds the posts visibility constraint and preserves bylines, tags, pending mail and scheduled dates. Existing readers start free. The default paid tier takes its name from the publication when available. Tier edits rotate the public cache revision. Only the versioned post write can replace selected tiers.

[Tier operations](src/tiers.ts) port the validation in Ghost’s `services/tiers/tier.js` and the single complimentary product rule in `services/members/members-api/repositories/member-repository.js`. Staff can assign one active paid tier or revoke access with an empty list. Archiving prevents new grants and preserves existing ones. Changing a grant records product transitions in the same batch. These grants have no expiry or billing provider.

[Public queries](src/index.ts) port `checkPostAccess` in `services/members/content-gating.js` and the paywall branch of `forPost` in `api/endpoints/utils/serializers/output/utils/post-gating.js`. A complimentary grant unlocks paid content and posts selecting its tier. Empty selections and queries with `omitTiers` keep selected-tier posts locked. When access is denied, the database returns only HTML before the first `<!--members-only-->` marker or an empty string if no marker exists. Always derive excerpts from that result. The [D1 tests](test/tiers.test.ts) cover upgrades, rollback, repeat writes, role changes and the same reader across grant changes.

[Web card filtering](src/web-cards.ts) runs on the permitted body before public queries return it. A current profile without a grant sees [free-only buttons](../../migration/remediation/G03e-web-buttons.md). A complimentary grant or an entitled subscription enables [paid-only buttons](../../migration/remediation/G03e-paid-buttons.md) instead, even on public articles and queries without tier relations. Both groups see [members-only buttons](../../migration/remediation/G03e-member-guest-buttons.md). A guest-only button disappears on sign-in. A [button shared with guests and one group](../../migration/remediation/G03e-shared-guest-buttons.md) stays visible to signed-in readers only if they match its member segment. The synthetic `"member"` reader represents a free member. Unknown profiles, keyed clients and search use the anonymous view. Ghost includes restricted labels in its public search excerpt. The [difference](../../migration/remediation/G03e-paid-buttons.md#open-differences) remains open.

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

**Limits.** Ghost prepares recipients in a job. This implementation freezes the audience during publish and rechecks eligibility on claim. A change after claim can race the external request. Unknown outcomes require reconciliation. The database retains the snapshot and recipient addresses after post deletion. This local check does not establish production retention policy, hosted throughput, MySQL relay behavior or hosted scheduled delivery. The publication transaction grows with audience size.

## Comments and moderation

Apply [0020](migrations/0020_comments.sql) in one D1 batch after 0019. Existing and new publications default to `comments_enabled = 'all'`. The Worker authenticates each request, sanitizes HTML and passes the member profile ID or the authorized staff ID to [`createCommentRepository`](src/comments.ts). Each write checks permissions in the D1 batch that saves the change. The returned comment and its relations come from that same batch.

- **Port** Ghost’s `CommentsService.checkCommentAccess` and `checkPostAccess` for new comments, replies and votes. The `paid` setting accepts current paid and complimentary grants. A post selecting tiers still requires a matching grant. As in `ghost/test/e2e-api/members-comments/post-access.test.js`, anyone can read discussion on a published gated post. Public queries omit excerpts, member emails, dislike totals and reports. A published post relation includes its UUID even when the reader lacks article access. A saved UUID can open the shareable preview after withdrawal. The Worker stops returning the discussion to readers at withdrawal. Admin retains the UUID and publication status to link to the preview. See [G06c](../../migration/gaps.md#g06) for the remaining difference with Ghost. A member who loses access can still edit or remove a published comment they own and retract a vote. Turning comments off disables discussion reads and writes while preserving counts, site-wide Admin browse and staff moderation.
- **Port** `Comment.applyCustomQuery`, `getDisplayableCommentIdsQuery` and `countRelations` in `ghost/core/server/models/comment.js`. Page roots before attaching replies. Follow direct reply links to keep hidden and deleted ancestors only where a visible descendant needs them. Exclude those placeholders from visible reply counts. The public projection redacts hidden text and snippets. Staff can see hidden text. Both projections redact deleted text, including on direct lookup. Deletion clears pins and this repository blocks restoring deleted text.
- **Port** `MemberCommenting`, `MemberBREADService.disableCommenting` and the member route guard in `ghost/core/server/web/comments/routes.js`. Pass a reason and optional UTC expiry to [`setMemberCommenting`](src/members.ts). The staff permission check, restriction and optional hiding of that member’s published comments run in one batch. Suspended members may still browse and report. Posting, editing, soft deletion, voting and vote removal check the restriction at write time. After expiry, `can_comment` becomes true while the reason and expiry remain available to staff and the member. Passing `null` clears the restriction. Neither expiry nor clearing republishes hidden comments. Compare `ghost/test/e2e-api/admin/member-commenting.test.js`.
- **Replace** the vote transaction in `CommentsService` with a unique comment and member pair and a conditional upsert. Duplicate reports are ignored. Deleting a member clears the author and reporter references and removes their votes. Deleting the post removes the discussion.

[Local checks](test/comments.test.ts) cover permissions, withdrawal, moderation, suspension expiry, reply paths, competing votes, rollback and retries. A 1,950,007-byte UTF-8 body reopened unchanged after a 2,010,000-byte replacement failed. The same row budget as posts applies here. The Worker can enforce a smaller request limit. A page includes all displayable replies to its roots, so thread size still affects memory and response size. For Admin excerpts without a custom excerpt, the repository returns the first 8,000 characters of post HTML for text extraction. Pages with extensive markup before the text may yield a shorter excerpt. Hosted limits, notification delivery, event dispatch and action history are outside these checks.

### Opening a report in Admin

Apply [0033](migrations/0033_comment_reports.sql) in one D1 batch after 0032. Existing reports receive stable IDs. Their timestamps stay null because the old table recorded only the comment and member. New reports use the insertion time for both timestamps. Repeating the report preserves the original row. Removing a member clears the reporter reference and retains the report.

The [repository](src/comments.ts) follows Ghost’s `CommentsService.getCommentReporters`. Call `reports(staffId, commentId, { limit, offset })` to read the total and a page ordered by creation time, newest first, with ID as a tie breaker. The same batch verifies staff or integration access, checks the comment exists and selects the current reporter details. A comment without reports returns an empty page. The public discussion never selects these details.

The reporter’s `transient_id` is a separate UUID with no authentication role. Following `LastSeenAtUpdater.updateLastCommentedAt`, the first comment of the day sets both activity fields. This projection uses UTC and the saved comment time. The upgrade can recover activity only from retained comments. The member update time reflects the later of this activity and the saved profile update. Page views, email opens and clicks do not advance `last_seen_at` here. Notes and location data are unavailable. Mail counts come from recipient rows and the open rate requires five tracked editions, following `aggregateMemberStats`. [Local D1 tests](test/comment-reports.test.ts) cover interrupted upgrades, anonymous reports, duplicate submissions, permission changes and activity rollback.

## Publication analytics

Apply [0021](migrations/0021_analytics.sql) in one D1 batch after 0020. New and upgraded publications default to `web_analytics = true`, matching Ghost's `add-web-analytics-setting.ts` migration and `default-settings.json`. Only an active Owner or Administrator can change it through [publication settings](src/staff.ts). The upgrade rotates the public revision once. The existing `site_changed` trigger rotates it on subsequent saves. [Publication tests](test/publication.test.ts) cover upgrades, toggles, denied updates and rollback.

[analyticsPosts](src/analytics.ts) is a server-only lookup for authorized staff requests. Its UUID grants preview access. Keep it out of tracking requests and public responses. The query selects metadata without post bodies and binds each identifier list as one JSON value.

- **Port** the UUID lookup in `ContentStatsService.lookupPostTitles` from `core/server/services/stats/content-stats-service.js`. Historical IDs and UUIDs can resolve a withdrawn draft. A slug only matches a published post or page. The Worker handles type filters and other URL resources. Compare `lookupPostTitles` and `enrichTopContentData` in `test/unit/server/services/stats/content.test.js`.
- **Port** the metadata selection in `PostsStatsService.getTopPostsViews` from `core/server/services/stats/posts-stats-service.js`. The query combines matches with the requested number of latest published posts across all audiences. It returns each record once in descending publication order, breaking ties by descending ID. The Worker applies provider ranking and fills empty positions. Author names follow the current byline. The newsletter count follows the local delivery report and returns null for zero or absent counts. Compare the multiple author and zero-view cases in `test/unit/server/services/stats/posts.test.js`. Ghost's `getPostsVisitorCounts` reads provider data directly.

[Local D1 checks](test/analytics.test.ts) exercise 110 UUIDs, duplicate selectors, a large restricted post, publication and withdrawal, byline changes and a subscriber leaving before submission. The query also projects open and unique click counts from the newsletter records below. The Worker handles provider requests and tracking identifiers.

## Newsletter performance

Apply [0022](migrations/0022_newsletter_performance.sql) in one D1 batch after 0021. Existing emails keep open and click tracking disabled. New editions enable both when the publication transaction creates the email. Never infer delivery or engagement from provider acceptance.

- **Port** the sequential writes in Ghost’s `NewsletterEmailEventStorage` and **replace** the recount in `Queries.aggregateEmailStats` with a trigger. After authenticating the provider and checking the payload, call [recordEmailEvent](src/newsletter-events.ts) with the stable recipient ID. Only a submitted recipient can gain a first delivery, open or permanent failure timestamp. Each timestamp increments its own count in the same statement. An early callback returns `pending` so the provider can retry after the receipt settles. Replays, unknown recipients and temporary bounces leave totals unchanged. The API’s `failed_count` comes from `delivery_failed_count`. A submission failure follows the separate [retry rules](#newsletter-delivery).
- **Replace** redirect and click records with immutable per-edition links and unique member visits. Pass non-personalized HTTP(S) links in document order to [registerNewsletterLinks](src/newsletter-events.ts) during a live claim. Registration returns redirect IDs keyed by input index for the first 200 valid placements up to 2,000 characters each, bounding the JSON binding. Leave other links direct. As in Ghost’s `link-replacer.ts` and `LinkClickTrackingService`, two anchors pointing to the same URL get separate IDs. Each ID is shared across recipients.
- **Port** the distinct reader counts in `Redirect.countRelations` and `Post.countRelations`. A reader using two links counts once on each link and once for the post. Pass a null member for HEAD and anonymous visits. Only existing members with a submitted recipient row can contribute. Deleting a member removes their clicks. If recording a visit fails, the reader still reaches the resolved destination.
- **Port** the three newsletter reports in [PostsStatsService](src/newsletter-stats.ts). Basic statistics use the local publication day and return fractional rates. A paginated request requires date order and the preceding page’s final send date and ID after page one. Click statistics return a zero row for an unvisited link and omit editions without links. The older combined report follows the pinned SQLite query’s integer division and ISO date comparisons. Use the basic and click reports for fractional rates. The denominator is the email count, including accepted submissions that later bounced.

[Local D1 checks](test/newsletter-performance.test.ts) cover an upgrade, racing and out-of-order events, rollback and replay, distinct clicks, a near-limit post, deleted members, cursor pagination, time zones and query failures. Compare `ghost/test/integration/services/email-service/newsletter-email-event-storage.test.js` and `ghost/test/unit/server/services/stats/posts.test.js`. These checks cover aggregate reporting only. Failure diagnostics, suppression updates, member event histories, edited redirects and hosted D1 limits remain outside this comparison.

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
- **Replace** the post scheduler's in-memory callbacks and lock with `publishDue(env.DB, controller.scheduledTime)`. The Worker awaits this operation on every tick. One indexed update matches web-only schedules due at or before the supplied epoch milliseconds. The write keeps the chosen date, selects the current Owner as Ghost's internal publisher and advances the version. The public revision changes in the same transaction. The result counts published items, excluding cache trigger writes. Concurrent ticks and retries skip rows that already changed status.
- **Check** cancellation, rescheduling, a missed tick, a missing Owner, a failed cache trigger and a large document in the [D1 suite](test/scheduling.test.ts). The write fails atomically if the publication has no Owner. Restore the Owner before retrying. [HTTP comparisons](../parity/README.md#compare-scheduled-publication) exercise the built handler. These checks cover web-only schedules.

[Migration 0032](migrations/0032_scheduled_newsletters.sql) keeps newsletter selections separate from emails. Existing web schedules stay web only. For a draft post, pass `status: "scheduled"` with the chosen list and default audience in `newsletter`. The Admin directory counts the post immediately. No edition exists until publication. Returning to draft clears the selection. For manual publication, pass the selection from `getScheduledNewsletters` to `edit`.

On a due tick, `publishDue` checks the current revision, list, status and deadline, then publishes the article and creates the [outbox records](#newsletter-delivery) in one batch per newsletter. A failed batch retains its schedule. Other committed editions can still reach the queue. The [D1 tests](test/newsletters.test.ts) check overlapping ticks, an interrupted write and subscriber changes between scheduling and publication. The [shared checks](../../migration/remediation/G15h-scheduled.md) cover a manual publish and two timed sends through the Admin API.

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

## Published page queries

For the keyed Pages API, call `listContentPages` or `findContentPage` on a page repository. Both select only published pages, apply anonymous access to the body and include the saved UUID. They omit the editable document and email subject. Use the regular reader queries for themes. [Withdrawal preserves the preview link](../../docs/workspace.md#query-published-posts).

## Published post queries

Use `listContent`, `findContentBySlug` and `findContentById` for keyed post reads. The [repository](src/index.ts) fixes type and publication status independently of the caller's filter. It batches the matching rows, count and ordered relationships against the same D1 snapshot. Pass `body: false` for a listing that needs no HTML, derived text or reading time. The repository can calculate reading time from the entire article, but only returns the anonymous portion of the HTML. These methods include UUID and email subject. Source and uploaded themes keep their separate reader projections.

[Query translation](src/content-query.ts) reuses Ghost's `@tryghost/nql-lang` 0.8.2 parser. It binds scalar values and JSON lists, resolves identifiers against public fields, and checks relations with correlated subqueries. Unsupported filter columns produce a query error. Ghost's restricted predicates are removed before applying the remaining conditions. They cannot test a reader's access or expose the hidden text of a post.

The Worker limits a request to 100 posts, 8,192 filter characters, 32 expanded conditions, 10 nested groups, 1,024 order characters and 16 recognized order clauses. These bounds keep the tested statements within the local binding budget. Hosted scale, very large pages and every upstream relation or order alias remain unverified. See the [D1 regressions](test/content-query.test.ts) and [shared client comparison](../parity/README.md#compare-published-post-queries). No database migration is required.

## Source and comparison scope

The [pinned Ghost trace](../../migration/inventory/publish.md) observed an owner saving Harbor notes, publishing to the web without email, then reading the original Lexical as staff and rendered HTML as a visitor. The other expectations below come from source at [Ghost v6.85.0](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost). The upstream suites were inspected only.

- **Replace** the connection in `core/server/data/db/configure-knex.ts` and the locked edit in `core/server/models/post.js` (`Post.edit`) with Drizzle and a conditional D1 write. See the stale save in `test/e2e-api/admin/posts.test.ts`.
- **Replace** the transaction in `core/server/services/posts/posts-service.js` (`editPost`, including `createOrRetryEmail`) with the batch above. The rollback, retry and overlap expectations come from `test/integration/services/email-service/atomic-publish.test.ts`.
- **Port** the publication timestamp and public status filter from `core/server/models/post.js` (`onSaving`, `publishedForPublic`). An author ID or slug matches any position in the byline. A primary author slug matches only the first position. See [published post queries](#published-post-queries) for compound filters.
- **Port** the public post order from `setDefaultOrder` in `core/server/api/endpoints/utils/serializers/input/posts.js`. Source archives use this Content API order through `core/frontend/services/data/fetch-data.js`. Sort by publication date and then ID, both descending. Compare dates at whole-second precision to match `fixDatesWhenSave` in `core/server/models/base/plugins/data-manipulation.js`. Compare the tied-date pagination case in `test/e2e-api/content/posts.test.js`. The [D1 regression](test/posts.test.ts) edits the last of 13 tied posts. It stays on page two of both the secondary tag and coauthor archives. Withdrawal leaves 12 posts and an empty second page. Republishing in the same second restores the original order.
- **Port** the `posts.type` and `show_title_and_feature_image` defaults from `core/server/data/schema/schema.ts`. The `pagesOnly` filters in `core/server/api/endpoints/pages.js` and `pages-public.js` scope reads. In `utils/serializers/input/pages.js`, `add` forces the type, `destroy` matches it and `setDefaultOrder` sorts public pages by title. `Post.onSaving` checks slugs through `generateSlug` across statuses. Compare the collision and title toggle in `test/e2e-api/admin/pages.test.js` and the public browse and restricted format cases in `test/e2e-api/content/pages.test.js`.
- **Replace** the locked save used by `PostsService.editPage` with the same conditional write as posts. The [page tests](test/pages.test.ts) upgrade an existing post with a pending email, verify type and slug checks, and force a failed revision update while publishing a large draft. A retry publishes the original draft once.
- Fixtures use the paragraph, extended text and image shapes in `test/utils/fixtures/email-service/golden-post.json`. HTML is a fixture input. Rendering, card editing, staff permissions, restricted reader access and HTTP responses require separate comparisons.

## Large drafts after #49

No D1 migration is needed. The [repository](src/lexical-storage.ts) keeps HTML queryable. When the combined UTF-8 document and rendered body approach the existing 1,999,900-byte row guard, it tries gzip on the original Lexical text. Compression starts with 64 KiB left for metadata. If smaller, the stored form is a JSON string containing `ghostflare:gzip:v1:` followed by Base64. Valid Lexical documents are objects. Plain rows remain readable. The repository returns the original text, including whitespace, on writes, reads, Admin projections, webhook revisions and frozen newsletter deliveries. The post and snapshots still use their existing transaction.

**Downgrades require care.** A build from before #49 cannot decode compressed rows. After writing them, keep the decoder when reverting application changes. Restoring an earlier database backup would lose subsequent edits.

The [paired checks](../../migration/remediation/G01a.md) cover three document sizes through 2,030,090 combined bytes. The Admin limit for Lexical alone remains 1,999,900 bytes. A large HTML body, metadata or poorly compressible document can still exceed the stored row budget. The database rejects that write. The following measurements describe the original pilot.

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
