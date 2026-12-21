# Follow-up proposals for #44

All rows are open. These are Phase 8 findings carried into #45. Each row proposes a separate comparison or decision. No issue has been assigned or reopened by this list. Use the cited [scenarios](evidence.md) as prerequisites, then follow the [rulebook](../rulebook.md) with fresh local data, controlled mail and provider substitutes. A dependency on another row means its fixture or contract is needed first. A hosted check requires a separate isolated environment. No production traffic or live payment is needed.

**Regression** denotes an expected contract that failed the new paired probe. **Difference** covers prior observations in the linked register, including intentional but unapproved restrictions. **Source** identifies a mismatch suggested by code that still needs the specified paired check. **Missing** covers absent functionality, evidence or a decision. **Environment** means the available fixture couldn't establish equivalence. For any difference, reproduce it on both revisions before fixing it or requesting an exception. Record the effect on the caller, refusal state, reviewer and restored result. Keep every unsatisfied criterion open.

For repeated cases such as card families, routes and widgets, run one fixture per named case and record separate results. A pass for one case cannot close its siblings. See the [audit](README.md) for inherited behavior, scope exclusions and the sole approved exception.

## [G01](../gaps.md#g01) · Post storage and queries

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G01a | Difference | #8 #41 | Write and reopen the 1,995,090 and 2,030,090 byte documents through Admin, including a failed follow-up edit. | The larger one currently exceeds the D1 guard. Verify exact Lexical and HTML, revision-bound reads and atomic rollback at both sizes. |
| G01b | Difference | #8 #35 #41 | Race two editors within one second and across seconds. Repeat with stale alt text, relationships, null revision and a failed email insert. | Compare winners, 409 details, revision changes, rollback and collision telemetry. Repeat on an isolated hosted fixture to measure contention. Decide the null and metadata policy before changing stricter guards. |
| G01c | Source | #39 #41 | Run quoted and escaped NQL through the actual string builder. Increase list size, joins, nesting and order length across the G01 limits. | Compare selected IDs, order, fields, error envelopes and body limits. Record D1 costs separately. Parsing alone cannot verify the builder. |

## [G02](../gaps.md#g02) · Staff and member identity

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G02a | Missing | #9 #18 | Run staff password reset, password change, suspension, owner transfer, account reset and deletion from Admin with a local inbox. Keep a same-email member signed in. | Verify role lists, locked accounts, notifications, revocations and member independence after each transition. |
| G02b | Difference | #18 #40 | Use synthetic staff and custom and built-in integrations. Compare assignment lists, invitation scopes, rotation, revocation, versioned requests, key controls and attribution. | Verify current role permissions on the next request and correct action records. Resolve the different integration role and key ownership rules without widening access. Preserve the two inherited failures in G02 as controls. |
| G02c | Missing | #9 #11 #17 | Expire an editor session during autosave. Reauthenticate in place, complete a challenge or cancel, then reconnect. | Keep pending edits on failure. Apply the newest change once on success and compare reopened content. |
| G02d | Missing | #9 #10 #40 | Compare identity listing and legacy login with optional Ghost Better Auth on a supported isolated DB and a fake SSO service, disabled and enabled. | Check challenge, trusted device, identity mapping, concurrent staff and reader cookies and independent logout. |
| G02e | Missing | #32 #36 | Moderate a long discussion with each staff role. Read report and vote details, expire a suspension and force a failed bulk update. | Compare denials, redaction, counts, retained replies, notifications and audit history. No partial change on rollback. |

## [G03](../gaps.md#g03) · Editing and conversion

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G03a | Difference | #20 #41 | Add and edit posts and pages using entities, rich pasted HTML and nested links. Start with kg-html-to-lexical Google Docs cases. | Choose a DOM adapter or port after comparing editable trees, HTML and refusals. The current paragraph importer rejects richer inputs. |
| G03b | Missing | #11 #24 #41 | Use empty and populated Mobiledoc, an older card and a normalized Lexical document. Edit only title or access, then edit the body. | Compare converter output, wrappers, media, web and email markup. Preserve unaffected stored content across reopening. |
| G03c | Source | #24 #26 | Repeat the same insert, edit, move, delete and failed save for each of Embed, Transistor, Gallery, Bookmark, Toggle, Header, HTML, Markdown, Product, Signup and Call to Action. Stub provider metadata. | Verify each family separately in Koenig, reopened JSON, preview, Source, API and email. Include missing provider and empty cases. Keep one result per family. |
| G03d | Regression | #11 #24 #41 | Use the audit heading draft and type a level-two heading, adjacent lists, aligned blocks and nested paragraphs in Koenig. Save and reopen. | Require 201 on valid creation, retained node types and heading anchors, matching list order, rendered HTML and editable text. Check cleanup and transforms independently. |
| G03e | Difference | #24 #32 #34 | Insert several dividers and a restricted nested card in Admin, then change audience and send to the local sink. | Compare insertion, email-only cards, CTA, paid and free views, segment selection and metadata. Hidden text must stay out of unauthorized output. |
| G03f | Missing | G03c | Edit Markdown shortcuts, duplicate headings, footnotes and an image using old and new card versions. | Compare editor reopening, anchor suffixes, rendering and image loading across versions. |
| G03g | Missing | #12 #24 | Use a fake Unsplash search with results, empty response and failed download. Select and replace an image. | Check attribution, corresponding URL, keyboard focus and cancellation with the original draft preserved. |
| G03h | Difference | #24 | Exercise unknown nodes, link attribution on and off, ambiguous entity separators, nested styling and whitespace through the card editor and API. | Compare saved text and links, HTML cleanup and errors. Resolve Ghost omission versus Worker rejection and escaping explicitly. No silent loss on retry. |

## [G04](../gaps.md#g04) · Images and files

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G04a | Missing | #12 #25 | Run a raster and SVG corpus through upload, including EXIF, mismatched MIME, invalid dimensions and unsupported codecs. | Decide the decoder replacement after comparing accepted types, errors, optimization, orientation, original bytes and fresh dimensions. |
| G04b | Environment | #25 | Compare animated GIF and WebP originals, conversion and size redirects in Miniflare and a separately isolated Images fixture. | Check frame preservation, dimensions, custom sizes and fallback. Local encoding limits cannot establish hosted behavior. |
| G04c | Difference | #12 #26 | Repeat dated names through the 100th collision, dot names, large multipart bodies, ranges and thumbnail SVGs across the recorded limits. | Compare names, byte ranges, content types, refusals and orphan retention. Record the inherited leading-dot 404 separately. |
| G04d | Difference | #26 | Synchronize the selection before Enter in media-cards. Repeat five times per side. Replace unreadable WAV and retry failed thumbnail creation after cancel. | Separate the intermittent cursor race from the differing saved URLs. Check exactly which uploads persist and that replacements reopen. |
| G04e | Source | #20 #25 #26 | Set a local and remote feature image in Admin, then a bold linked image caption. Compare fresh and legacy card reads before and after a save. | Match picker, alt, caption formatting, feature flags, dimensions, responsive sources and Admin, API and feed output. The Worker escapes caption markup. |

## [G05](../gaps.md#g05) · Theme responsibilities under X01

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G05a | Missing | #13 #29 | Resolve each recorded gitlink revision independently. Compare bundled Source 1.7.7 and bundled Casper with matching Liquid counterparts on an identical publication. | Record version identity, availability in Admin, assets, activation, layout and gated output per theme. No Casper counterpart ships today. |
| G05b | Regression | #27 #28 | Set five posts per page in paired uploads. Publish six items across two tags. Visit pages one, two and 999, then tag and author archives cold and warm. | Expect ordered groups of five and one, scoped archives and a 404 past the end. Check filtered totals. The generic Liquid branch currently queries page one without validating the last page. |
| G05c | Difference | #13 #28 #29 | Install from a mock repository, upload assets and settings, copy settings, download, preview, delete and replace the active theme. Replay earlier accepted bundles and one modified set. | Check files, one active version, rollback and access after restart. Compare unsupported signatures and errors without expanding trusted output. |
| G05d | Missing | #13 #20 #27 #28 | Pair the six fixture directories, channel templates and five ZIP cases listed in the group index. Exercise broken packages, warnings, page flags, member fields and podcast routes. | Verify validation messages, old site survival, channel routing, RSS, localization and viewer boundaries independently of bundled themes. |
| G05e | Missing | #28 #29 | Use a German locale, a missing key and interpolation in a theme, a browser widget and an email. | Match translations, escaping and fallback without disk reads. Check activated locale resources after a switch. |
| G05f | Difference | #22 #27 #29 #36 | Match seed cards and cover, alternate long titles, fonts, Highlight, Grid and List, then scroll with comments and paid related cards at both widths. | Compare spacing, header overflow, portraits, prompts and access. Isolate the extra starter card from a layout difference. |
| G05g | Environment | #29 G12b | Serve matching Sodo and share bundles locally. Search beyond the first page, change locale, move with arrows and reopen the share link. | Compare ranking, Show more, protected results, focus return, destinations and layout. Current external script blocking leaves Worker-only assertions. |
| G05h | Difference | #19 #29 | Save menus with icons enabled and disabled, different visibility, overflow, relative links and suggestions beyond 100 posts. | Compare label, ordering, URL handling, viewer visibility and keyboard controls. Record differences in accepted schemes. |
| G05i | Missing | #28 #29 | Exercise custom settings, partial overrides, translations, helper arguments, pagination and resource filters beyond one 12-post query with anonymous and paid viewers. | Compare query counts, truncation, escaping, private preview isolation and refusal of invalid templates. Treat only the syntax change as approved. |

## [G06](../gaps.md#g06) · Reader access and caching

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G06a | Missing | #15 #16 #28 #32 | Delay one fill across withdrawal. Race changes to tiers, settings and the active theme in separate instances with configured caches. | Settle the site.changed replacement. Repeated raw list, slug, API and metadata reads must show the new revision without sharing personalized results. |
| G06b | Missing | #32 #39 | Compare gifts, authenticated reader API views and per-card grants with two same-tier members and one guest. Change grants on existing sessions. | Check derived excerpts, embeds, projections, gift expiry and simulated preview versus real related-post access. |
| G06c | Difference | #20 #36 #39 | Compare UUIDs on published posts, pages, comment relations and reports. Withdraw and reread through supported previews and ordinary URLs. | Document the preview capability and resolve page and relation omissions and reporting ID mapping. Ordinary URLs must stop serving withdrawn posts. |
| G06d | Difference | #21 #22 #41 | Rename a shared tag inline, change bylines and malformed profile URLs, transliterate slugs and combine filters with field selection. | Compare shared record mutations, normalization, permission limits and ordering on fresh and cached reads. |
| G06e | Difference | #20 #27 #29 | Read default, subscriber and taxonomy feeds with long articles and a page. Follow aliases through to the XML. | Compare channel metadata, the 50-word fallback, category and author order, pagination, page exclusion and protected text. |
| G06f | Missing | #32 #36 | Repeat the revoked-reader discussion with long introductions, hidden ancestors and disabled comments. Compare direct and nested reads. | Verify counts, excerpt lengths, body redaction, old vote removal and refusal of new writes. Preserve the observed deleted-leaf response separately. |

## [G07](../gaps.md#g07) · Scheduling

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G07a | Difference | #23 #42 | Submit exact, early, missed and duplicate callbacks on a fake clock, including a large backlog and a changed post. | Compare tolerance, callback contract, key rotation, catch-up, webhook count and actual publication time. Resolve differences with the minute tick. |
| G07b | Difference | #23 #30 | Schedule in a non-UTC publication across daylight saving and a delay longer than 90 seconds. Reopen the mobile editor. | Compare local date, status confirmation, pending edits, share controls and copy link with the chosen instant. |

## [G08](../gaps.md#g08) · Newsletters and jobs

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G08a | Difference | #31 #32 #34 #35 | Use labels, saved segments, a late signup and a suppression change between publish and claim. Include more than 100 recipients. | Compare selected IDs, page totals, counts and delivered audience. Decide the snapshot boundary and recheck timing. |
| G08b | Missing | #24 #34 | Run the golden post through branded, localized HTML and plaintext with malformed CSS, empty declarations, helper tokens and long content. | Compare inlining, subject, sender, styling, headings, links, paywall selection and mail-client rendering per audience. |
| G08c | Missing | #35 | Use an isolated MySQL relay and the D1 outbox. Interrupt before enqueue and after acceptance with a missing receipt, then restart and delete the post. | Reconcile attempts, unknown outcomes, failed-only retry, durable records and retention. Require no unintended duplicate submission. |
| G08d | Missing | #35 #38 | Replay provider failures, opens, bounces and suppressions before and after acceptance, including duplicates and raw failure detail. | Match suppression state, unique observations, retry response and authorized batch and recipient diagnostics. |
| G08e | Missing | #35 #42 | Register a test subscriber for a non-post event. Commit, abort and replay a member or label update with duplicate job IDs. | Verify exactly the intended durable effects and no rollback effect. Model webhooks alone cannot establish generic event behavior. |
| G08f | Missing | #23 #35 | Schedule, cancel and retry newsletter-only and web-plus-email editions, a test send and a multi-recipient provider batch. | Count messages, public URLs and separate delivery statuses after restart, partial failure and overlapping ticks. |
| G08g | Difference | #31 #34 #35 | Read and edit a newsletter by ID, verify a sender through controlled mail and inspect preview, progress, status, failure detail and retry. | Compare fields including body, ETA and sender, role restrictions, and one test message without publishing. |
| G08h | Missing | #34 #35 | Run valid and invalid mailboxes, display names, groups and international domains through address entry and the fake receiver. | Match normalization, validation and emitted recipient headers. Rejected input must produce zero submissions. |

## [G09](../gaps.md#g09) · Billing, subscriptions and webhooks

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G09a | Difference | #32 #33 | Use grants with and without a configured provider, expiry, price ties, missing defaults and a second legacy complimentary plan. | Verify exact tiers after creation, switch and cancellation. Prevent stale grants and settle responsibility for provider changes. |
| G09b | Missing | #32 #33 G16f | Connect a fake provider. Preview and save branding, countries, tax, trials, offers and required fields. Complete or abandon a session, then disconnect. | Match validation, customer linkage and plan access. No access from abandonment or rejected input. |
| G09c | Source | #33 G09b | Replay linked and unlinked checkout completion, delayed success and failure, invoices, refunds and multi-item plans against the isolated provider. | Check current access, receipts, customer records and event deduplication on failure and out-of-order retry. The present handler selects single-item subscription events. |
| G09d | Difference | #40 #42 | Edit nested destinations, duplicate an edit and test local redirects, both 410 modes, stalls and removal. Reopen settings as staff and integration. | Compare refusal, receipts, ownership, revocation and Admin controls. Document the exact-origin policy for a decision before changing it. |
| G09e | Missing | #23 #42 | Record scheduled publication and a subsequent rapid change, forced revisions, long histories, relation edits and a non-post event at the loopback receiver. | Compare signed bodies, previous values, pruning, retries and skipped deliveries. Count callbacks after deletion and rollback. |
| G09f | Missing | #32 G09b | Issue post and page gift links and a synthetic gift subscription. Redeem, update delivery, expire, revoke and remove all links. Run reminder and delivery flushes twice. | Compare one-time effects, management permissions, read access, plan status and revocation in the same browser session. |

## [G10](../gaps.md#g10) · Analytics and attribution

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G10a | Difference | #37 | Repeat a known visit with the provider absent and failing, then with a non-UTC midnight, date change, live and filtered views. | Compare counts, recovery, referral attribution, report identifiers and local times. Ghost shows zero on the tested outage and Worker offers Retry. |
| G10b | Missing | #33 #36 #37 | Seed one referral, subscription, comment report and growth change. Read the remaining stats with every staff role. | Match count, revenue, top commenters, post growth, source breakdown, empty buckets and permission errors. Use a fake reporting backend. |
| G10c | Difference | #38 | Schedule, read and cancel analytics. Repeat two editions with several segments, early and repeated clicks, edited URLs, personal destinations and more than 200 placements. Compare URLs of 1,999, 2,000 and 2,001 characters. | Compare job status, cancellation, attribution, redirects and distinct rates by placement and edition. Preserve SQLite combined zero as a baseline observation. Check MySQL independently. |
| G10d | Missing | #37 #38 | Replay controlled sessions and deliveries into an isolated provider contract outside the in-memory fixture. Include open pixel generation and retrieval, an outage and a retry. | Reconcile event ingestion, time buckets, visitor assignment, open observations and chart totals. Record actual resource limits separately. |

## [G11](../gaps.md#g11) · Export and maintenance

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G11a | Missing | #40 #43 | Export posts and request selected components and nested themes from SiteExporter. Interrupt a large synchronous download and repeat on disposable data. | Choose streaming or staged archive generation only after entries, contents, permissions and complete retry agree. |
| G11b | Missing | #31 G16f | Export filtered synthetic members with custom keys colliding with reserved CSV headers, then retry a partial export. | Match column disambiguation, escaping, row counts and ordering without duplicates or partial files. |
| G11c | Missing | #40 #43 | Compare export status, backup, database maintenance and media inlining against disposable copies, including refused requests. | Match authorization, response type, error result and retained data. Record import-only routes separately under the scope exclusion. |

## [G12](../gaps.md#g12) · API and routing

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G12a | Regression | #20 #39 | Run content.mjs and repeat the cross-origin protocol for ID and slug reads. Compare keyed and invalid requests, redirects, CORS and downstream caching. | Match GET, bodyless HEAD and OPTIONS, response headers and errors on all resources. Settle private no-store versus public zero age. |
| G12b | Regression | #19 #31 #39 | Repeat the audit reads with two newsletters, a recommendation, an active and absent offer and public and private search entries. | Match newsletter, recommendation, offer and three index responses, including shapes, paging and exclusions. An absent offer alone cannot prove the route. |
| G12c | Regression | #20 #39 #41 | Repeat limit 101 on Admin posts and pages and Content pages. Add two reverse-title rows, projections, includes, status, order and relation filters. | Match cap, fields, pagination, formats, validation and no-write outcomes. Check each remaining Admin schema independently. |
| G12d | Missing | #20 #21 #41 | Copy and bulk-edit posts and pages. Exercise bulk removal on synthetic drafts, upload, slug suggestions, snippets and a stubbed embed lookup. | Compare per-item permissions, ordering, generated slugs, error envelopes and resulting lists after partial failure. |
| G12e | Missing | #27 #29 | Save and download route and redirect YAML. Try invalid updates, capture groups and a custom collection with a scoped RSS channel. | Compare verbatim downloads, 301 and 302, permalink precedence, archives and rollback on invalid input. |
| G12f | Missing | #19 #29 | Request sitemap, robots, well-known documents, public assets and llms routes. Use a local sink for indexing notifications. | Verify route precedence, content types, private exclusion, canonical destinations and notification counts. |
| G12g | Regression | #19 #36 | Run the privacy readback in content.mjs. Follow private-comments.test.js on disposable sites with a site access code, posts, feed and a discussion. | Verify persistence, code regeneration, private navigation and comment counts against Ghost on cold and warm reads. |
| G12h | Missing | #39 #40 #41 | Vary unknown API, Admin, media and theme paths with legacy prefixes, malformed input and sequential identities. | Compare redirects, typed errors, content version, allowed methods and private headers. Never substitute theme HTML for a JSON error. |
| G12i | Missing | #30 #37 #39 | Search Admin for a post, page, tag and user as different staff roles. Submit member feedback and open its signed result link. | Check role-filtered results, readback, nonzero sentiment, repeat handling and analytics. |

## [G13](../gaps.md#g13) · Installation and environment

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G13a | Difference | #43 | Repeat first start with optional theme, accent and description, invalid input, captured welcome mail and a second setup attempt. Reopen after restart. | Compare seed pages, title, settings verification, member site config, mail and onboarding. The Worker starts empty and ignores optional setup fields. |
| G13b | Missing | #43 | Reverse the two-publication rehearsal. Include independent themes, members, media, queues, telemetry and missing bindings. Restart both and repeat from an older schema. | Prove two-way isolation, stable migrations and diagnosable refusal. Record MySQL boot and hosted resource checks separately when fixtures exist. |
| G13c | Missing | #43 | Read default upgrade status. Use a fake HTTPS host to start the same request twice and query an unknown job and an outage. | Settle the host and Unix socket contract. Check request count, job status, errors and Admin recovery without an actual upgrade. |
| G13d | Missing | #18 #26 #35 #42 | Configure one seat and explicit upload, newsletter and integration quotas. Exercise the last allowed operation and one above each threshold. | Match counts, staff notices, refusals and absence of writes or deliveries on denial. |

## [G14](../gaps.md#g14) · Editing presence

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G14a | Missing | #9 #41 | Follow the presence API and Redis store cases with memory and isolated Redis. Have two editors open multiple tabs, renew, take over, leave and expire leases. | Compare one holder across instances, staff-only polling and disabled state. Measure D1 latency before choosing a store. Advisory locks must preserve collision checks. |

## [G15](../gaps.md#g15) · Admin and discussion surfaces

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G15a | Source | #9 #30 #43 | Follow Owner home, dashboard, onboarding, site, unknown links and denied roles at mobile and desktop widths. Navigate with Back and restore drawer focus. | Match destinations, history, visible controls and focus. Recheck later sidebar additions separately from the earlier captures. |
| G15b | Difference | #18 #21 #22 #30 | Combine author and status filters, save a view, sort, reload and page as Author and Contributor. Edit a tag, staff profile and notification preferences. | Match restricted results, restored filters, counts, validation, toasts, portrait controls, saved preferences and keyboard behavior. |
| G15c | Source | #11 #30 #41 | Hold autosave while editing twice, hide and reopen, then restore. Preview a prior version, delete a dirty draft and repeat with a refused save. | Compare the latest recovered revision, retained retry, deletion and history. Untouched and published work must not gain private revisions from editor recovery. |
| G15d | Difference | #36 | Edit formatted comments, report and suspend via reader and Admin controls. Repeat on mobile with keyboard and screen reader. | Preserve markup and replies. Compare moderation tools, support link, prompts, notifications, avatars, activity, focus and spoken labels. |
| G15e | Difference | #34 #35 | Choose audience, edit subject, preview at both widths, test send, confirm site-only and newsletter publication and retry partial failure. | Compare defaults, labels, send summary, progress, test and share actions, placement and recovery. No duplicate messages. |
| G15f | Difference | #37 #38 | Open Overview, Web traffic, newsletter tabs and Post analytics with metrics, an empty period and an outage. Use keyboard, mobile and screen reader. | Compare navigation, time labels, growth, map, charts, sharing, spoken descriptions, link controls and unavailable states per role. |
| G15g | Difference | #20 #21 #29 #30 | Compare editor and tag settings with feature image, slug, excerpt, date, featured flag, metadata, code injection and sharing. Toggle dialogs with keyboard and touch. | Check typography, visibility, focus, background isolation, scroll lock and shortcuts including macOS. Verify UI SDK, shadcn and Table adoption separately under ADR 0011. |

## [G16](../gaps.md#g16) · Account and subscription screens

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G16a | Missing | #10 #31 | Change email through controlled verification. Compare one-time codes, account sessions, integrity and entitlement responses, suppression and sign-out. | Match identity, independent staff session and active address after success, invalid code, expiry or cancellation. |
| G16b | Difference | #31 #34 | Submit named, raw, null, empty and omitted newsletter choices at signup and later. Switch accounts before saving. | Compare defaults and active lists, signed unsubscribe and cross-account refusal. Decide how to handle ambiguous consent inputs. |
| G16c | Missing | #31 #36 | Edit a member, apply labels and filters, page through history and events, request sign-in links, revoke sessions and compare permitted uploads and bulk operations. | Match directory results, counts, authorized changes, suppression and event history after a fresh read. |
| G16d | Difference | #32 #41 | Open connected and unconfigured tier settings. Try temporary grants, welcome pages, benefit editing, trials, tier changes by Author and revocation. | Match plan preview, eligibility, expiration, access, staff denials and the reopened selection. |
| G16e | Difference | #31 #33 G09b | Fetch retention offers as an existing subscriber and apply one twice. Use Portal and Admin to change plan, update payment details, see receipts, cancel and resume using local provider sessions. | Match eligibility, resulting discount, mobile and desktop controls, dates, focus, confirmation placement, history and entitlement after each step. Currently billing is read-only. |
| G16f | Missing | #31 | Define member fields with valid and invalid phone, text and optional values. Edit in Admin, Portal and the API. | Compare validation, namespace filtering, saved values and errors on reread across clients. |

## [G17](../gaps.md#g17) · Additional publication features

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G17a | Missing | #9 #19 | Enable and disable ActivityPub with a local service. Load the feed, edit preferences and submit a reply. Repeat with no account. | Compare routing, stored preferences, visible replies and refusal on missing configuration. |
| G17b | Missing | #40 | Use the app SDK fake Admin with apps disabled and enabled. Preview, install, edit and remove a fixture app and request its scoped session. | Match manifest validation, consent, origin checks, permissions, navigation and revocation across the eight optional declarations. |
| G17c | Missing | #18 #19 #31 | Load each of the Admin toolbar, announcement bar and embedded signup separately. Vary role, preview, dismissal, invalid address and referral source. | Compare toolbar visibility and editor link, persisted banner dismissal, submitted labels and signup attribution. |
| G17d | Missing | #31 #35 | Create one automation with an isolated sender and one trigger. Preview and test its automated email. Poll twice after an interruption. | Verify enrollment, one send, link and performance data, sender verification, failure and disabled state. |
| G17e | Missing | #19 #40 | Use local fakes for mentions, incoming and outgoing recommendations, Slack and Featurebase. Exercise notifications, action records and member attribution. | Compare each enabled and disabled integration independently, with delivery count, permissions and failure response. No external traffic. |

## [G18](../gaps.md#g18) · Tooling and fixture evidence

| Proposal | Finding | Depends on | Reproduce | Acceptance |
| --- | --- | --- | --- | --- |
| G18a | Missing | #1 #7 #34 | Review the two templates, translation bot, repository lint plugins and contributor CLI against runtime imports and the pinned build. Exercise startup and the golden email. | Record explicit retirement review per group with either no publication responsibility or verified replacement. Check the golden result under G08b. |
| G18b | Missing | #1 #30 | Run the strict browser and Worker builds and intentionally fail a disposable hook rule. Check root patches for caret, focus and build-only dependencies. | Verify equivalent diagnostics, pointer release and cancellation, focus traps and the necessity of each patch on the installed versions. |
| G18c | Missing | #7 #17 | Run fixture builders twice with overrides and a constrained worker count. Change one copied response. Rerun the unmodified comparison. | Check independent data, discovery, explicit worker overrides and the intended mismatch. Classify remaining upstream suites individually as they are translated. |
| G18d | Missing | #1 #43 | Build the public widgets, release scripts and assets in a clean offline workspace after installation. Load them on Source and a custom theme. | Confirm expected globals, paths, CI checks and packaging without a Ghost dependency or external publication. |
