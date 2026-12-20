# Migration gaps and exceptions

Use this register when the [rulebook](rulebook.md) cannot settle a decision or a comparison fails. Search by source path, operation and viewer first. Extend an existing record for the same failure. Link its stable ID from the affected issue, [handoff](sessions/) and manifest once available. Keep resolved entries and their history.

## Record and resolve a case

1. Give the case the next unused ID (`G` for a gap or `X` for an exception). Record **open**, its kind (missing rule, missing evidence, baseline failure, environment failure, regression or proposed exception), the affected issue or unassigned scope, pinned path and operation, dependencies, rule and ADR. For an unclear classification, list the alternatives and the evidence needed to decide.
2. Record the actor, configuration, fixture, steps and expected result. Include the actual Ghost and Worker results separately, their revisions, commands and sanitized evidence. Mark unrun checks explicitly. Describe who is affected, what changes for them and what remains blocked. Keep credentials, account details, local data and checkout contents out of the record.
3. Reproduce on the pin. Fix the fixture or environment if necessary. For a regression, fix the port and repeat the comparison. For a missing rule, follow [the change procedure](rulebook.md#change-a-rule). An unavailable dependency or a failing test grants no exception.
4. For an intentional difference, describe the smallest proposed change, alternatives, compatibility impact and retained obligations. Link an existing decision that explicitly covers it or obtain a recorded maintainer decision before marking it **approved**. Update the ADR if the architecture changes. A rejected proposal leaves the original obligation open.
5. Mark **resolved** only after linking the decision or fix, independent review and passing reruns for affected callers. For an approved difference, test the agreed behavior and the limits of the exception. Keep the original comparison visible. Reopen on contradictory evidence.

## Open questions from the inventory

All G entries below are **open**. They identify missing evidence or design decisions for the indicated behavior. They inherit [the pinned source, tests and proposed fixtures](inventory/worker-risks.md) and [runtime measurements](inventory/README.md#local-worker-measurements). See the [examples](examples.md) and [session reports](sessions/) for completed checks and their limits. These entries block claims about the affected behavior. They do not assign new work to existing tickets.

### G01

[Pilot #8](../packages/database/README.md) matched the 1,995,090-byte fixture and protected stale and failed writes. SQLite Ghost also reopened the 2,030,090-byte fixture. The D1 pilot refuses this size to keep a complete post under the [hosted row limit](https://developers.cloudflare.com/d1/platform/limits/). This remains a blocking difference for larger documents. Evaluate splitting the document into revision-bound chunks with atomic writes and a full HTTP round trip before accepting the final schema. Hosted contention and newsletter dispatch remain untested.

**Post persistence** · #8, #14, #41. Which D1 operations preserve `editPost` under contention? Prove one winning edit and a rejected stale write. For newsletter publication, fail the email insert and require the post change to roll back. Record document sizes, filter combinations and pagination boundaries that round-trip before accepting the schema.

### G02

**Editorial roles · [#18](sessions/phase-7.md).** The [shared checks](../packages/parity/README.md#compare-editorial-roles) cover invitation acceptance and role changes on active browser sessions. Two observations need separate treatment.

- **Baseline failure.** On the pinned SQLite publication, an Author adding their own post with an explicit `visibility` gets 500. In `ghost/core/server/models/post.js`, `Post.permissible` checks the incoming value against a model that does not yet exist. The Worker returns the same error without writing a post. Omitting the field succeeds. Changing the visibility on a later Author edit returns 403.
- **Open difference for #40.** On a disposable publication, the Owner could use `PUT /ghost/api/admin/users/{id}/` to assign an existing staff user the ID of the Admin Integration role. Ghost omits that role from `GET /ghost/api/admin/roles/?permissions=assign`. The Worker refuses the write with 403 and preserves the staff role. Before accepting any mapping, compare the credential scopes under [ADR 0010](../docs/adr/0010-use-better-auth-for-staff-and-members.md). No exception has been approved.

Expanded permission arrays, account lifecycle changes, ownership transfer, configured seat limits and external mail delivery remain unverified. A role update that also requests suspension receives 422 on the Worker and leaves the account unchanged. The settings shell, profile controls, focus and editor layout still need the broader [Admin comparison](https://github.com/lukonik/ghostflare/issues/30).

**Authorship · #22.** In the [role checks](../packages/parity/test/authors-api.test.ts), both targets refused a coauthor’s attempt to replace the first writer, clear the byline or delete the post as Author or Contributor. Keeping the first writer and changing only the other writers returned success but preserved the saved order. An Editor could reorder and remove writers. A published page makes a profile public with zero posts. A draft alone leaves it private. Broader account management and notification preferences remain open.

**Identity and permissions** · #9, #10, #18, #40. Compare legacy sessions, device challenges, invalid credentials, contributor publish denials, role changes and revocation with controlled mail. Check staff and member isolation at the same email, including concurrent cookies. Exercise integration and staff tokens separately. Keep the optional Ghost Better Auth configuration distinct from the SQLite [sign-in example](examples.md#sign-in-as-staff).

**Session expiry · #17.** A failed background session refresh can close the editor and discard unsaved text. The [Worker regression](../packages/parity/test/draft.test.ts) revokes the session, simulates focus and reconnect, and checks that the title survives a 403 on save. Full recovery remains open. Follow `clients/admin/src/editor/editor-session-expiry.acceptance.test.tsx` to compare in-place sign-in, challenge, resuming a pending write once and retaining unsaved edits on cancellation.

### G03

**Rich editor cards · #24.** The [comparison](../packages/parity/README.md#compare-rich-editor-cards) covers code blocks, dividers, buttons and callouts on the web. Koenig owns nested editing and serialization. The [Worker renderer](../apps/worker/src/posts/lexical.ts) validates a separate view of the document and [parses inline fragments](../apps/worker/src/posts/card-html.ts) with parse5. It keeps the submitted Lexical string. This covers a subset of Koenig formatting. Wider markup, HTML import, insertion menus, deletion, snippets, per-card audiences and email rendering still need separate comparisons.

Two differences were reproduced in the [API case](../packages/parity/test/rich-card-api.test.ts). Ghost accepted an unknown node with 200, kept its JSON and omitted it from HTML. The Worker rejects a document containing an unsupported card with 422 before writing any part of it. Unsupported nested markup, executable link protocols and restricted web cards also fail closed. Remove or replace the unsupported card to save. For an external URL containing `&copy-id=10`, the browser read Ghost’s public link as `©-id=10`. The Worker escapes the ambiguous separator to preserve the original query key. Neither difference has an approved exception.

After #24 the [manifest](manifest.json) mapped 17 remaining non-image card families to follow-up operations under `koenig/kg-default-nodes`. Email output remains under #34. Operations with no assigned issue need a scope decision at the audit. The renderer still needs comparisons for disabled link tagging, other formatting combinations and large nested fragments. Admin sizing outside the tested cards remains under #30.

**Uploaded cards · #26.** The [web comparisons](../packages/parity/README.md#compare-file-audio-and-video-cards) cover File, Audio and Video. Fourteen other families remain, including Embed and Transistor. Provider embeds have no assigned issue. The [renderer](../apps/worker/src/posts/media-cards.ts) requires canonical local asset URLs and a supported subset of caption markup. Control icons and HTML serialization can differ. The mobile Admin canvas is wider than Ghost and the missing feature-image row shifts cards upward. Check surrounding layout, keyboard focus and wider editing flows under #30.

The [recovery comparison](../packages/parity/test/media-recovery.test.ts) exposed two differences. Ghost stored a truncated WAV with 201 but the editor could not read a duration. The Worker editor reports the error before upload. After a simulated 415 on the generated thumbnail, Ghost saved the video URL despite showing an empty picker. The Worker keeps the newly uploaded video out of the draft until a thumbnail succeeds. Both editors accept a replacement. An uploaded object can remain public even if the card is never saved. Neither difference has an approved exception.

**Page input · #20.** The [page editor comparison](../packages/parity/test/pages.test.ts) covers paragraphs and an editable image card. The [HTML case](../packages/parity/test/pages-source.test.ts) imports plain `<p>` blocks. The Worker refuses other markup, HTML entities and Mobiledoc input with 422 before saving. Ghost uses `@tryghost/kg-html-to-lexical` for wider conversion. Rich input and additional card types need separate comparisons under #24 and #41.

**Editor and rendering** · #11, #24. Which DOM operations can the Koenig renderer obtain through injection? Exercise HTML import separately. Compare saved Lexical, rendered image and paywall cards, invalid input errors and reopen after autosave. A read-only rendering pass cannot establish editability.

The [pilot checks](examples.md#keep-the-last-edit-and-image) cover a paragraph and an image. For older documents that Koenig normalizes on load, compare saved Lexical after changing only the title or access. Check that pending edits to a published body remain private until Update.

### G04

**Uploads and transformations** · #12, #25, #26. Establish which decoders and variants need adaptation. Compare duplicate names, sanitized SVG, rejected formats, redirects, content types and dimensions on fresh R2 and Images reads. Check original files independently of resized versions.

**Files and media · #26.** The [local R2 comparison](../packages/parity/test/media-api.test.ts) covers representative file and media types, byte ranges and generated or replacement thumbnails. The Worker caps the whole multipart request at 10 MiB and tries at most 100 names with conditional creates. The [thumbnail validator](../apps/worker/src/media/thumbnail.ts) accepts a narrower static SVG subset than Ghost and caps expanded SVG at 512 KiB. Leading-dot names may upload but return 404 on both targets. The Worker declines to render those URLs. Hosted limits, other codecs and MIME combinations, large transfers, orphan cleanup and full SVG parity remain unverified. No exception was approved.

**Responsive images · #25.** The [shared comparisons](../packages/parity/README.md#compare-responsive-images) resolve the #17 PNG case locally. Both sites retained the pre-optimized 288 × 112 file. Re-encoding it on a Chrome canvas produced 1,987 bytes. Both sites served a 1,622-byte PNG with the same dimensions and sampled colors and the exact submitted bytes under `_o.png`. Each also served a 2000 × 778 fallback and a 2400 × 933 variant from a 2700 × 1050 upload. A missing original or valid variant returned 404. Unknown sizes and formats redirected to the base path.

The [Worker](../apps/worker/src/media/index.ts) checks the extension, declared MIME family, detected raster type and dimensions before invoking Images. Allowed uploads are PNG, JPEG, GIF and WebP. This does not establish equivalence to the process-wide libvips decoder allowlist in `ghost/core/server/lib/image/image-decoders.ts`. SVG, additional formats, malformed inputs beyond the fixtures, EXIF orientation, JPEG encoding, hosted limits and custom theme sizes need further comparisons. No exception has been approved.

Miniflare cannot encode GIFs and can return a still for an animated WebP. The [transformer](../apps/worker/src/media/transform.ts) preserves an animated original if same-format processing drops the animation. If a requested conversion cannot preserve it or cannot be encoded, the size route redirects to the base image. Compare animated output and fallback behavior with the hosted binding before claiming full format parity.

The [Source templates](../apps/worker/src/source/) use the local upload URL and alt text supplied through the Admin API. Remote feature images, captions, the Admin picker and custom theme helpers remain open. Existing stored cards gain responsive attributes on access-checked web and Content API reads. Admin and RSS still show their stored HTML until the next save. The previous five-template Source upload from `72a6dec` upgrades in memory by whole-package hash. The feature-image partial is bundled.

### G05

**Related articles and uploaded themes · #28.** The [paired checks](../packages/parity/README.md#compare-related-posts-and-uploaded-layouts) verify Source's default four other posts and a theme filtered by the current ID and primary tag. The [Liquid subset](../docs/workspace.md#upload-a-liquid-theme-with-related-posts) resolves static layouts, isolated partials and one query of up to 12 posts per view. Output stays escaped, including HTML. Dynamic paths, general Ghost filters and resources, settings, translations, assets and arbitrary helpers remain open. The Worker filters before counting. Ghost's single-ID optimization can retain the original total. These templates expose only the first page of items. Earlier reviewed Source sets through `615d35d` upgrade in memory. The bundled theme uses a separate trusted card partial.

The tests cover anonymous and free-member sessions, short paragraphs and default settings. A preview audience applies only to the selected draft. Related posts use the reader's actual session. Paid rows, tier entitlements and partial paywall excerpts still need comparison under #32 and [G03](#g03). Both local Workers shared the same named cache. Distributed invalidation remains [G06](#g06). See #29 for other Source settings and metadata.

**Paginated archives · #27.** The [archive comparisons](../packages/parity/README.md#compare-source-archives) cover default Source 1.7.7 tag and author lists with 12 cards per page. Scrolling follows the scoped head link. The hidden **See all** still points to the site index on both targets. Like Ghost, a failed next request stops the current scroll. The Worker also stops if an intervening theme activation would bring sandboxed markup into the open document. Prior reviewed Liquid sets through `970f650` upgrade in memory. The tests do not cover alternate feed settings, custom routes, uploaded error templates or related articles. See #28, #29 and [G12](#g12).

**Author screens and archives · #22.** The [seven paired views](../packages/parity/README.md#compare-authors-and-bylines) cover the byline, public profile, archive cards, editor and staff profile. At #22 the Worker lacked the related articles section and the Email Notifications tab. See #28 for the subsequent related article checks. Portrait size and placement, editor layout, Save appearance and social link validation hints differ. The profile captures have different scroll positions. See #27 for archive navigation. Continue related posts, metadata and Admin checks under #28–30. The Worker also recognizes the complete Source template set from `f0cc0b0` in memory. The upgrade check kept all four earlier R2 sets intact and refused a modified index.

**Tag screens and archives · #21.** The [paired checks](../packages/parity/README.md#compare-post-tags) cover the editor, tag lists, name, slug, description, post count, removal and first archive page. Ghost reused an earlier count when following a hash link after a separate assignment. It showed both posts after a reload. The Worker refreshes the count on entry. See #27 for archive pagination. Related posts, tag color, cover, metadata, code injection, broader list filters and the surrounding Admin layout remain under #28–30. The Source upgrade check now also recognizes the five-file version from `9dfdc7d`. Only whole reviewed sets are upgraded in memory.

**Standalone pages · #20.** The [page template](../apps/worker/src/source/page.liquid) covers the title toggle, body, image card and member prompt. Current Source uploads require the five reviewed templates. Installed four-file versions from `e3da19c` and `9876b03` get the new layout in memory only if the old layout digest and remaining templates match. Recheck any other upgrade before activating. The page editor lacks feature-image selection, full list filters and the sharing panel. Wider presentation and Admin controls remain under #29 and #30.

**Themes** · #13, #14, #28, #29. Determine how to validate an upload and keep one active version of R2 templates, partials and assets. Switch themes without a build, reject an invalid upload and reread the previous site. Check helper limits, overrides, localization and restricted queries against bundled Source and paired fixtures. See [X01](#x01).

**Source activation · #17.** The [paired check](../packages/parity/README.md#review-the-image-post) uses bundled Ghost Source 1.7.7 and the four reviewed Liquid templates uploaded to R2. Only an exact match can use trusted partials and raw output. Worker assets stay bundled. If a later build changes those templates, an incompatible active upload returns 503. Activate bundled Source in Admin or replace the ZIP with the matching set. Verify version transitions before relying on uploads across upgrades. Generic uploaded themes retain the escaped sandbox and private previews use reviewed Source to protect the UUID. Full theme preview support, loaded covers and arbitrary partials are open.

**Publication menus · #19.** [Compare both menus](../packages/parity/README.md#compare-publication-settings-and-navigation) with the default Ghost 6.85.0 configuration. The [navigation helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/navigation.js) ignores visibility when the navigation icons beta is off. Both default sites display labeled links. Do not use a hidden menu as access control. The Worker retains optional icon and visibility values but has no beta switch, icon editor or paid-viewer comparison. Source omits executable and data links. No exception has been approved for additional schemes or beta behavior. Desktop overflow menus, the broader settings shell and suggestions beyond the latest 100 published posts and the supported site links remain open for #29, #30 and the inventory audit. The announcement bar has no verification from #19.

The [Source loader](../apps/worker/src/source/index.ts) recognizes the previous reviewed layout in R2 from `e3da19c` by digest, verifies the remaining files and renders the updated bundled templates without changing the stored upload. A two-Worker Miniflare check saw the edited menu on a fresh read and a cache hit. Appending text to the old layout caused 503. Other mismatches still need replacement or reactivation of bundled Source.

### G06

**Author queries and profile fields · #22.** The [API comparison](../packages/parity/test/authors-api.test.ts) covers author ID, slug, primary position, counts, selected fields, social links and profile changes on warm caches. Ghost sometimes prepends `http://` to malformed hosts or non-HTTP input. The Worker validates HTTP and HTTPS links. Wider URL normalization, slug transliteration, compound filters and projections need separate checks under #39 and #41. Explicitly publishing a future date makes a post visible immediately on both targets. Scheduling remains under #23. No exception was approved.

**Tag queries · #21.** On both publications an internal tag can be found by a keyed Content API client, including through a post filter. Source includes its slug in CSS classes and gives it no archive. See the [assignment and filter checks](../packages/parity/test/tags-api.test.ts). A separate Ghost probe changed a shared tag by sending an existing ID with a different name in a post write. The Worker attaches the existing record by ID. Use the Tags endpoint to rename it. Check inline changes to shared records and their role limits under #41. Broader query combinations, projections and slug transliteration remain open under #39 and #41. No exception was approved.

**Page access and feeds · #20.** Ghost includes `uuid` in the published Pages API as it does for posts. The Worker omits this preview capability on both resources. See #39 for full projections, metadata, filters and UUID handling. The [two-Worker comparison](../packages/parity/test/pages-source.test.ts) covers the page URL and keyed browse, ID and slug after public, members-only and draft writes. The [RSS comparison](../packages/parity/test/pages.test.ts) verifies exclusion of pages and retention of a control post. The Worker uses anonymous access for this feed, includes the full available HTML as the description and omits some channel metadata. Ghost's generator uses a 50-word fallback. Subscriber feeds, custom routes and broader RSS output remain open for inventory review. No exception was approved.

**Access and cache invalidation** · #14–16, #32, #36. How do other instances see publication, withdrawal, tier and theme changes? Start with anonymous public responses only. Bypass personalized reads until proven safe. Warm listings, slugs and API responses, then alternate viewers, including two members of one tier. Check embeds, excerpts and raw bodies. Separate UUID previews and gift links from slug access. Compare comment reads, votes and edits after tier loss.

The [cache comparison](../packages/parity/test/cache.test.ts) uses two local Workers sharing D1. Recheck distributed caches and a fill that starts before withdrawal and completes afterward. A new request must still exclude the withdrawn post.

**Open Content API difference · #17, #39.** Ghost includes `uuid` on published posts, including members-only rows. See `ghost/core/server/api/endpoints/utils/serializers/output/schemas/api-contracts/content/posts.ts`. The [Worker](../apps/worker/src/posts/public.ts) omits it, affecting clients that use this field. A reader who saved the UUID can open the shareable draft preview after withdrawal. Compare [browse and slug responses](../packages/parity/image-views.ts) and [preview access](examples.md#change-access-with-warm-caches) together. Resolve both under #39 before claiming parity. The omission has no approved exception.

### G07

**Scheduling** · #23. The [controlled comparisons](../packages/parity/README.md#compare-scheduled-publication) and [D1 tests](../packages/database/test/scheduling.test.ts) cover web-only posts and pages. Seven minutes early, the original callbacks and the Worker tick published nothing. At the deadline two concurrent deliveries published one post and one page. A canceled draft, a deleted post and the original time of a moved post all stayed private. After a missed delivery, a tick nine minutes late published the moved post with its chosen date. Replays left the revisions unchanged. Both mailboxes recorded zero additional messages.

**Open timing and coverage differences** · #30, #34–35, #43. Ghost's `ghost/core/server/adapters/scheduling/scheduling-default.ts` uses per-item timers. Its signed callback in `services/posts/post-scheduling.js` accepts a five-minute tolerance measured in whole minutes and requires force for older jobs. Its default adapter sets force on late delivery. The [Worker handler](../apps/worker/src/worker.ts) uses the event timestamp and an inclusive deadline on every minute tick. It does not run a signed callback endpoint. It never publishes early, and a time between ticks waits for the next tick. The local comparison advanced Ghost's clock without firing its timer at one minute early. Hosted timing, extended outages, large backlogs and other consumers of the scheduler remain unchecked. Newsletter scheduling still needs recipient, retry and duplicate checks under G08.

The Worker uses the current UTC publication setting. Its native date field follows the browser's locale. Ghost displays an ISO date. The Worker confirms publication with Admin before changing the open editor's status. It checks for up to 90 seconds after the deadline and retains pending edits. Reopen after a longer delay. Ghost derives the display from the clock. Other publication timezones, mobile Admin, the editor shell and the confirmation card's social sharing actions remain under #30. The card and Copy link share the preview address in both implementations. No exception was approved.

### G08

**Jobs and newsletters** · #34, #35. How does a committed job survive an enqueue failure? Interrupt before enqueue and after a fake provider accepts a batch. Distinguish known failures from uncertain delivery before retrying. Compare recipients, gated content, rendered email and duplicates. Test the MySQL outbox separately.

### G09

**Billing and webhooks** · #33, #42. Verify raw payload handling, destination restrictions and retries with isolated endpoints. Compare rejected signatures, duplicate effects on entitlements, published and unpublished events and removal after HTTP 410.

### G10

**Reports** · #37, #38. Exercise known counts and role restrictions. Compare a working analytics stub with failing and absent configurations. An empty fallback can conceal missing data.

### G11

**Exports** · unassigned. Which streams need durable work? Preserve the synchronous download contract. Compare archive entries and filtered CSV rows, interrupt a large export and check for truncation or duplicates after retry.

### G12

**Default taxonomy routes · #27.** Direct reads and scrolling cover the standard `/tag/{slug}/` and `/author/{slug}/` prefixes, including padded page numbers, redirects with queries and empty states. Posts tied within a second sort by descending ID. New records use the same ObjectId library as Ghost. Existing IDs are preserved, so older random IDs have no creation-order guarantee. Simultaneous writes across isolates and changing the list between page requests can still affect ordering. The tests cover withdrawal while the next page disappears. They do not establish a snapshot across requests. RouteSettingsStore, verbatim YAML replacement and custom taxonomies still need separate scope and verification.

**Routing** · #27, #29, #30, #39. Check cold and repeated requests. Compare missing API and media responses, Admin deep links, custom permalinks and feeds. Detect a theme fallback swallowing errors or request state crossing viewers.

### G13

**Coverage beyond the default fixture** · #6, #44. Record separate fixture needs for optional auth, MySQL jobs, configurable caches, paid tiers, mail, billing and analytics with the relevant G entries. Reconcile both [theme gitlinks](inventory/README.md#what-the-counts-mean) separately from the test fixtures. Flag unavailable branches, ambiguous text matches and uncovered paths for review.

The [manifest](manifest.json) indexes each case by group. The [source and test notes](inventory/worker-risks.md) explain why the default publication cannot settle these questions. Keep the following comparisons open until each fixture has evidence.

| Case                     | Separate fixture                                                                                    | Result to compare                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [G02](#g02)              | Optional Better Auth on a supported database, returning staff device and captured verification mail | Challenge, verification, revocation and simultaneous member access                                                                    |
| [G08](#g08)              | MySQL outbox with an interrupted relay and a controlled mail provider                               | Recovery before enqueue and after provider acceptance, including recipient and duplicate counts                                       |
| [G06](#g06)              | Configured post cache and public response cache, two instances, cold and warm reads                 | Direct page, list and API after publish and withdrawal, including raw bodies                                                          |
| [G06](#g06), [G09](#g09) | Two same-tier members, another tier, a guest and isolated billing events                            | Access before and after entitlement changes, including repeated events and comment actions                                            |
| [G09](#g09)              | Isolated outbound webhook receiver with failure and removal responses                               | Exact payload, retry effects and behavior after 410                                                                                   |
| [G10](#g10)              | Analytics stub with known visits, failure and absent configuration                                  | Counts and staff permissions in each configuration                                                                                    |
| [G05](#g05), [X01](#x01) | Pinned Source and Casper trees, bundled Source 1.7.7, and separate theme test fixtures              | Resolve both revisions before comparing their contents. Test activation, layout and reader access independently of fixture rendering. |

The optional host upgrade protocol also needs an isolated fixture. Compare the default unconfigured state with an HTTPS fake host, including replay of the same request and an unavailable host. Check `ghost/core/server/adapters/upgrade/README.md` before deciding how to handle the Unix socket variant on Workers.

The [generated gap index](manifest/README.md#read-the-map) also lists groups without local test paths and counts paths with ambiguous runtime signals. These are review leads. The export comparison in [G11](#g11), the bundled Casper proposal and the optional host integration still need issue assignments.

### G14

**Editor presence** · open · missing rule and evidence · unassigned. At the [pin](inventory/README.md), `ghost/core/server/services/editor-presence/index.ts` uses the configured presence adapter to select memory or Redis. It holds staff activity and advisory editing leases. The public response cache in [G06](#g06) cannot own private leases. Under [ADR 0006](../docs/adr/0006-start-with-drizzle-and-d1.md), can D1 preserve concurrent acquisition, renewal, takeover and expiry across Worker instances? Decide whether to adapt the service or port its rules after measuring contention and latency.

Use `ghost/test/e2e-api/admin/presence.test.js` and `ghost/test/integration/services/editor-presence/redis-presence-store.test.ts`. Compare two staff members with overlapping tabs, an integration and a signed-out reader against both stores. Check one initial lease holder, takeover, expiry, leave with another tab still active, disabled polling and rejection of unauthorized reads. Leases remain advisory. Stale saves must still return `UPDATE_COLLISION`. Ghost and Worker comparisons are unrun. Keep staff isolation and simultaneous editing open.

## Approved differences

### X01

**Theme format** · approved by [ADR 0009](../docs/adr/0009-render-themes-with-liquidjs.md), #13, #28. Ghost's `ghost/core/frontend/services/theme-engine/engine.js` compiles Handlebars. Ghostflare will accept LiquidJS themes from R2. Theme authors must port templates and helpers. Running existing Handlebars themes unchanged and automatic conversion are outside [the agreed scope](../docs/specs/ghostflare-migration.md#out-of-scope).

This changes the input format only. Admin activation without redeployment, routing, metadata, layout, query restrictions, pagination and reader access still need comparison. See [the content helper](examples.md#render-the-content-helper) and [G05](#g05). The [pilot activation](#g05) covers only the checked templates and views.
