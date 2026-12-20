# Worker risks in Ghost v6.85.0

These are **source findings and proposed checks** for [issue #4](https://github.com/lukonik/ghostflare/issues/4). Paths start at [the pinned checkout](../../docs/reference.md) (`a52d8d396e3f39618fc704244f0bf5e925f25dd5`). This analysis used static inspection of Ghost's code and tests. The comparisons below remain unrun. No entry here establishes a Worker failure or a parity result.

[ADR 0003](../../docs/adr/0003-target-cloudflare-workers.md) sets the service choices. The proposal is to replace the smallest operation that relies on the Node process, local disk or SQL driver. Keep the caller's observable behavior under [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md). A dependency name alone cannot show whether the Worker will load or execute that path.

## Requests, editing and storage

**Routing.** `ghost/core/server/ghost-server.ts` listens on a socket and handles shutdown signals. `ghost/core/boot.js` mounts the backend before the frontend. `ghost/core/frontend/web/site.js` loads storage handlers before theme middleware and dynamically requires configured apps. In one Worker, register the handlers explicitly and separate request state from reusable configuration. Otherwise the theme could capture API errors or serve HTML for a missing asset.

Check cold and repeated requests against `ghost/test/e2e-server/api-unknown-routes.test.ts`, `e2e/tests/admin/deep-links.test.ts` and `ghost/test/e2e-frontend/custom-routes.test.js`. Compare API 404 bodies, Admin hash redirects, media types, custom permalinks and RSS.

**Identity.** `ghost/core/shared/config/schema.ts` forces legacy authentication on SQLite. The [reference](../../docs/reference.md) therefore cannot exercise Ghost's optional Better Auth engine. `ghost/core/server/auth/authenticate.ts` separates key, session and member-token paths. Preserve these HTTP checks around the two Better Auth instances in [ADR 0010](../../docs/adr/0010-use-better-auth-for-staff-and-members.md). Treat `ghost/test/e2e-server/better-auth-device-verification.isolated.test.ts` as evidence for a separate configuration.

Start with `ghost/test/e2e-api/admin/session.test.js`, `ghost/test/e2e-api/admin/key-authentication.test.js` and `ghost/test/e2e-api/members/session-auth.test.ts`. Compare verification, rejected origins, logout and permitted writes. Add staff and member sessions sharing an email, switch between them and retry the same write with a staff token and an integration token.

**Editor and cards.** `clients/admin/src/editor/session/use-editor-session.ts` uses local storage and page visibility events. Keep these in the browser. On save, `ghost/core/server/models/post.js` calls `ghost/core/server/lib/lexical.js`. The renderer in `koenig/kg-lexical-html-renderer/src/LexicalHTMLRenderer.ts` accepts an injected DOM and otherwise loads jsdom. Try that injection point before changing any card logic. The HTML input converter in `koenig/kg-html-to-lexical/src/html-to-lexical.ts` imports jsdom separately.

Use `e2e/tests/admin/posts/editor.test.ts` and `koenig/kg-lexical-html-renderer/test/cards.test.ts`. Save, reload and edit image and paywall cards. Compare the editable Lexical data, HTML, URLs and validation errors. Exercise HTML input separately.

**Database.** `ghost/core/server/data/db/configure-knex.ts` configures MySQL or better-sqlite3. `ghost/core/server/models/base/bookshelf.js` installs collision and pagination plugins. `ghost/core/server/services/posts/posts-service.js` locks rows for bulk edits and saves a post and its newsletter email in a transaction before scheduling delivery. A D1 repository needs to preserve those effects even if its locking strategy differs.

Use `ghost/test/e2e-api/admin/posts.test.ts` for a stale save (409, `UPDATE_COLLISION`), `ghost/test/e2e-api/admin/posts-concurrent-edit.test.ts` for shared tags and `ghost/test/integration/services/email-service/atomic-publish.test.ts` for rollback. On D1, also round-trip large documents, compare filtered and paginated Content API results with `ghost/test/e2e-api/content/posts.test.js` and confirm a failed email insert leaves the post unpublished.

**Media.** `ghost/core/server/web/api/middleware/upload.js` stages multipart data in a temp directory. `ghost/core/server/adapters/storage/LocalStorageBase.ts` copies files. `ghost/core/frontend/web/middleware/handle-image-sizes.js` transforms and stores variants. `ghost/core/server/lib/image/image-decoders.ts` limits sharp's native decoders. Keep upload validation separate from R2 storage and Images transformations.

Use `ghost/test/e2e-api/admin/images.test.js` and `ghost/test/unit/frontend/web/middleware/handle-image-sizes.test.js`. Upload PNG and JPEG data under the same filename and an SVG requiring sanitization. Fetch originals and resized URLs on fresh requests. Compare filename suffixes, sanitized output, dimensions, content types, redirects and rejection bodies.

## Rendering and access

**Themes.** `ghost/core/server/services/themes/loader.js` discovers themes on disk. `ghost/core/frontend/services/theme-engine/engine.js` compiles Handlebars templates at runtime. `ghost/core/frontend/helpers/get.js` uses an internal API proxy with viewer context. [ADR 0009](../../docs/adr/0009-render-themes-with-liquidjs.md) changes the format. Keep the same public query restrictions when implementing Liquid helpers. Load templates and assets for the same active R2 version.

Use `ghost/test/e2e-api/admin/themes.test.js` and `ghost/test/e2e-frontend/helpers/get.test.js`. Activate and replace the theme without redeploying, then compare Source layouts, metadata, filtered lists and pagination for anonymous and paying readers. The uninitialized `ghost/content/themes/source` gitlink alone cannot establish visual parity.

**Caching.** `ghost/core/frontend/web/middleware/frontend-caching.js` bypasses shared caching for previews, gifts and, by default, members. `ghost/core/server/api/endpoints/utils/public-cache-keys.ts` distinguishes member UUIDs even within one tier. `ghost/core/server/services/posts-public/index.ts` resets an optional cache on a process event. Sharing by URL or tier alone risks leaking personalized embeds. Cache only public anonymous responses initially and verify invalidation across Worker instances.

Alternate viewers in both orders with warm caches. Compare raw HTML and JSON, including after unpublishing and changing tiers. In `ghost/test/e2e-frontend/gift-links.test.ts` a valid gift unlocks HTML. In `ghost/test/e2e-api/content/gift-links.test.ts` the HTTP API ignores that parameter. Check two equally entitled members against `ghost/test/unit/api/endpoints/utils/public-cache-keys.test.ts`. Test UUID previews separately from public slugs using `ghost/test/e2e-frontend/preview-routes.test.js`.

**Comments.** `ghost/core/server/services/comments/comments-service.js` checks publication policy and delegates post access to `ghost/core/server/services/members/content-gating.js`. A single route-wide gate would change behavior. Reproduce `ghost/test/e2e-api/members-comments/post-access.test.js` after tier loss. Readers may still see comments without the gated excerpt. Adding a vote requires access. Removing a vote and editing one's own comment remain possible.

## Scheduling and external effects

**Scheduled posts and pages.** `ghost/core/server/adapters/scheduling/scheduling-default.ts` uses timers and HTTP callbacks. `ghost/core/server/services/posts/post-scheduling.js` guards overlapping requests with a process-local set. Have Cron recheck the saved status and time and make the transition conditional in shared storage. In `ghost/test/legacy/api/admin/schedules.test.js`, callbacks outside the tolerance return 200 without publishing when early and 404 when late without force. Reschedule between ticks and verify overlapping callbacks publish once and create one newsletter email.

**Jobs and newsletters.** `ghost/core/server/services/jobs-service/index.ts` enables its optional outbox only on MySQL. SQLite cannot establish the replay behavior in `ghost/test/integration/jobs/outbox-relay.test.ts`. Carry durable job IDs across Queues. `ghost/core/server/services/email-service/email-renderer.js` reads bundled Handlebars partials and compiles an email template independently of themes. Package the fixed email templates separately from uploaded themes.

Use `ghost/test/e2e-server/newsletter-failures.isolated.test.ts` and `ghost/test/integration/services/email-service/tier-segmentation.test.js`. Interrupt a send to a fake provider and retry. Compare recipients, gated bodies and batch counts. A failed batch can be retried, while an orphaned batch may already have reached the provider.

**Billing and webhooks.** `ghost/core/server/web/members/app.js` preserves the raw Stripe body for `ghost/core/server/services/stripe/webhook-controller.ts`. Outbound `ghost/core/server/services/webhooks/webhook-trigger.js` signs the serialized payload when configured and uses a request policy that can restrict destinations via Node networking in `ghost/core/server/lib/request-external.js`. Preserve both byte sequences and destination checks at the HTTP boundary.

Use isolated fixtures from `ghost/test/e2e-api/members/stripe-webhook-outcomes.test.ts`, `ghost/test/e2e-webhooks/posts.test.js` and `ghost/test/unit/server/services/webhooks/trigger.test.js`. Compare refused signatures, duplicate delivery effects on entitlements, publish and unpublish payloads, signature verification and hook removal after HTTP 410.

**Reports.** `ghost/core/server/services/stats/posts-stats-service.js` combines SQL aggregates with optional Tinybird queries. Visitor counts return an empty map without a client or on fetch failure. A passing empty response can mask broken integration. Use `ghost/test/e2e-api/admin/stats.test.js` with known member counts, a stub returning visits, a failing stub and no configuration. Compare revenue access by staff role.

**Exports.** `ghost/core/server/data/exporter/site-exporter.ts` streams a ZIP containing Node streams and temporary theme archives. Preserve direct downloads while replacing file staging. Use `ghost/test/e2e-api/admin/exports-download.test.js` and `ghost/test/e2e-api/admin/members-exporter.test.js`. Compare selected archive entries and filtered CSV rows. Interrupt a large stream and check for truncated downloads or duplicates on retry. Measure which long operations need Workflows before changing any synchronous response.

## Decisions still needed for the rulebook

- Which D1 writes must succeed together, how should a committed job survive a failed enqueue, and what document sizes and filter combinations must pass before accepting the schema?
- Which DOM operations and image transformations need adapters, and what should happen to unsupported formats or invalid theme uploads? Compare failed activation with the previously active site.
- How will a change of publication, tier or theme invalidate cached pages and API results across instances? Bypassing personalized caching reduces reuse but simplifies access checks.
- How should Cron handle a missed tick within Ghost's scheduling tolerance? How will retries distinguish a failed provider request from one accepted before interruption?
- Which optional integrations and configuration variants need separate fixtures beyond SQLite? Record untested branches and intentional differences explicitly before assigning parity.
