# Check a publication against Ghost

The Ghost [announcement dismissal check](../../migration/remediation/G17c-announcement-dismissal.md#build-the-reference-client) needs a local build of the pinned client. Set `PARITY_ANNOUNCEMENT_BUNDLE` before running it or the complete reference suite. Keep the build and browser captures private.

The [Admin announcement comparison](../../migration/remediation/G17c-announcement-settings.md#reproduce) checks storage, access and reset independently. Apply local D1 migrations through [0039](../database/migrations/0039_staff_recommendation_notifications.sql). Strict viewer checks still expose two missing responses and the missing script on the Worker.

The [direct announcement reads](../../migration/remediation/G17c-announcement-audiences.md#reproduce) use separate guest, free and complimentary sessions. A missing route cannot demonstrate that a notice was hidden. The [disabled discussion comparison](../../migration/remediation/G06f-comment-access-disabled.md#reproduce) checks the message and context even when both sites refuse the operation with 405.

Run the [setup accent cases](../../migration/remediation/G13a-setup-accent.md#reproduce) on empty publications. The [Markdown draft](../../migration/remediation/G03c-markdown-draft.md#reproduce) checks recovery at the same revision after refusal. The [navigation limit](../../migration/remediation/G05h-navigation-post-limit.md#reproduce) uses 101 published posts and a draft. Keep its private browser captures outside version control.

The [phone traffic menu](../../migration/remediation/G15f-traffic-menu.md#reproduce) and [draft revision read](../../migration/remediation/G15c-draft-revision-read.md#reproduce) require matching phone and API results. Strict mode also checks the desktop tab and plot differences. The [click attribution comparison](../../migration/remediation/G17e-record-clicks.md#reproduce) checks stored events without opening any recommendation link.

Run [Member actions](../../migration/remediation/G16c-member-actions.md#reproduce) separately from the [direct session deletion](../../migration/remediation/G16c-session-revocation.md#reproduce). Cancel must leave both sessions active. The [Recommendations preference](../../migration/remediation/G15b-recommendations-storage.md#reproduce) must survive fresh staff sign-in independently of Comments. Strict mode still exposes the [page search](../../migration/remediation/G12i-page-search.md#reproduce) difference.

Check the [German guest invitation](../../migration/remediation/G05e-guest-invitation.md#reproduce) and [saved draft emphasis](../../migration/remediation/G15c-draft-emphasis.md#reproduce) with private browser captures. The [encoded click](../../migration/remediation/G17e-encoded-click.md#reproduce) and [routing ZIP name](../../migration/remediation/G11a-export-name.md#reproduce) checks retain the Ghost expectations in strict mode. Default mode checks the exact local outcomes. Keep recommendation destinations inert.

Run the [publishing scenario](test/publishing.test.ts) from the repository root. Vitest runs the HTTP assertions and drives [Playwright](browser.ts) in installed Google Chrome. The [fixture](fixture.ts) follows the [Phase 1 publishing trace](../../migration/inventory/publish.md). No upstream package installation is needed.

The [Admin host suite](../../migration/remediation/G18c-admin-fixtures.md) runs synthetic fixtures, [tag batches](../../migration/remediation/G18c-tag-builder.md), [comment trees](../../migration/remediation/G18c-comments.md), [API post fixtures](../../migration/remediation/G18c-posts.md), [members and labels](../../migration/remediation/G18c-members.md), [tier responses](../../migration/remediation/G18c-tiers.md), [automation lists](../../migration/remediation/G18c-automation.md), [theme, staff and publication defaults](../../migration/remediation/G18c-staff-publication.md), [analytics rows and rate units](../../migration/remediation/G18c-analytics.md), [Lexical paragraphs and cards](../../migration/remediation/G18c-lexical.md), [active themes](../../migration/remediation/G18c-active-theme.md), [browse responses](../../migration/remediation/G18c-envelopes.md) and worker limits separately. The [grouped Content filters](../../migration/remediation/G01c-builder.md), [larger slug lists](../../migration/remediation/G01c-slug-lists.md) and [nested tag and author checks](../../migration/remediation/G01c-relations.md) use explicit modes to exercise the pinned string builder. For boundary cases on disposable publications, see [PNG multipart types](../../migration/remediation/G04a-png-declaration.md), [animated image diagnostics](../../migration/remediation/G04b-animation.md), [feature images and linked captions in RSS](../../migration/remediation/G04e-feature-rss.md), [Admin file collisions](../../migration/remediation/G04c-file-collisions.md), [public file ranges](../../migration/remediation/G04c-ranges.md), [ordered Admin tags](../../migration/remediation/G12c-admin-tags.md), [Admin user projections](../../migration/remediation/G12c-admin-users.md) and [newsletter listings](../../migration/remediation/G12c-admin-newsletters.md).

Apply [migration 0035](../database/migrations/0035_publication_timezone.sql) after 0034 before starting the Worker. The [Admin timezone comparison](../../migration/remediation/G07b-timezone-save.md#reproduce) runs on both sites by default. The [original diagnostic](../../migration/remediation/G07b-timezone.md) records the earlier Worker failure. The [Auckland editor comparison](../../migration/remediation/G07b-publication-clock.md#reproduce) now checks both sites by default. It uses the publication clock and compares the picker, saved UTC minutes, list offsets and reopened fields across a clock change.

The [routing export](../../migration/remediation/G11a-active-routes.md#reproduce) and [second tag query page](../../migration/remediation/G05i-second-page.md#reproduce) require matching results on both sites. For [formatted Toggles](../../migration/remediation/G03c-toggle-draft.md#reproduce) and [unknown cards after a lost reply](../../migration/remediation/G03h-unknown-card-retry.md#reproduce), use strict mode to expose the remaining Worker differences. Default mode checks each measured outcome. Keep deliveries on the isolated receiver and never follow external links.

The [staff Comments API](../../migration/remediation/G15b-staff-comments-api.md#reproduce), [Post settings shortcut reference](../../migration/remediation/G15g-post-shortcuts.md#reproduce), [public tag callback](../../migration/remediation/G09e-public-tag-delivery.md#reproduce) and [disabled installation list](../../migration/remediation/G17b-disabled-list.md#reproduce) require agreement. Strict mode exposes the [missing negative voter list](../../migration/remediation/G02e-negative-voters.md#reproduce). Keep member location checks isolated and review the [separate reporter result](../../migration/remediation/G02e-negative-voters.md#separate-report-control) when running the adjacent tests.

Check [refresh action access](../../migration/remediation/G02b-refresh-access.md#reproduce-and-review) with disposable credentials. The [automation comparison](../../migration/remediation/G17d-disable-pending.md#isolation-and-setup) disables polling before adding wait steps. The [newsletter restart](../../migration/remediation/G08c-provider-counts.md#reproduce-and-review) requires a new publication and isolated receiver on every run. Stop on an unexpected acceptance. Never resend an accepted edition.

The [default upgrade reads](../../migration/remediation/G13c-default-upgrade-reads.md#reproduce), [oversized newsletter links](../../migration/remediation/G10c-oversized-link-fallback.md#reproduce), [verified browser return](../../migration/remediation/G02d-verified-browser-return.md#reproduce) and [timed draft recovery](../../migration/remediation/G02c-timed-draft-recovery.md#reproduce) require agreement in both modes. Strict mode still exposes the [duplicate webhook edit refusal](../../migration/remediation/G09d-webhook-edit-conflict.md#reproduce). Run the staff comparisons separately on shared ports. Use only loopback receivers and GET requests for upgrade checks.

Apply [migration 0036](../database/migrations/0036_publication_locale.sql) after 0035 on every local publication. Run the [locale checks](../../migration/remediation/G05e-admin-locale.md#reproduce) for the Admin default and a fresh session. The [guest checks](../../migration/remediation/G05e-source-language.md#reproduce) require English, German and restored English on fresh and warm articles. The [navigation comparison](../../migration/remediation/G05h-navigation-pages.md#reproduce) checks published page selection, manual entry and both listing failures.

Apply [migration 0037](../database/migrations/0037_staff_comment_notifications.sql) after 0036 on each local D1 database. Use the [staff Comments checks](../../migration/remediation/G15b-staff-comments-api.md#reproduce) for the existing staff upgrade and fresh session. The profile tab remains separate.

## Prove the comparison

Use the [workspace prerequisites](../../docs/workspace.md), Git, Chrome, Linux containers and Docker Compose with `!override` support (tested with 5.8.1). Leave port 2370 free and `PARITY_TARGET` unset. Run each command separately. The fourth command should fail.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
pnpm parity publishing.test.ts
pnpm parity publishing.test.ts --mode changed
pnpm parity publishing.test.ts
```

1. Expect one passing test on a fresh Ghost 6.85.0 publication. [The runner](target.ts) starts the [pinned image](../../reference/compose.yaml) with SQLite, Source 1.7.7, no subscribers and an unused SMTP endpoint. It creates a unique Compose project and volume for each run.
2. In changed mode the last check replaces only the URL in a copy of the projected Content API result. The request, stored post, expected result and comparison stay the same. Expect exit 1 and the following difference. A different failure, such as Chrome failing to launch, does not prove detection.

```diff
 GET /ghost/api/content/posts/slug/harbor-notes/?fields=title,url · Content API permalink
-  "url": "http://127.0.0.1:2370/harbor-notes/"
+  "url": "http://127.0.0.1:2370/404/"
```

3. Running without the flag restores the original comparison input. Expect one pass. The harness closes Chrome and removes its project and volume on success or failure. After a forced interruption, verify the temporary project name in the Compose output before running `docker compose -p PROJECT -f reference/compose.yaml down --volumes` for that project only.

## Use another publication

Select `pnpm parity publishing.test.ts` to run just the publishing scenario. The full suite also runs a [storage comparison](../database/README.md) on a separate disposable Ghost even when `PARITY_TARGET` is set. The tests run serially to keep their volumes separate on the same port.

**Use an empty, disposable local publication with outbound mail disabled.** The scenario completes owner setup, saves a draft and publishes it. The harness leaves a supplied target running with that data. Prepare a fresh target for every invocation.

Set `PARITY_TARGET` to its origin, for example `http://127.0.0.1:2371`, and run `pnpm parity publishing.test.ts`. Configure the target's public URL to match. The runner accepts only HTTP on 127.0.0.1 with an explicit port and rejects the persistent reference on 2368. Clear the variable before repeating the default proof. Use the same UTC, English, web-only fixture and theme behavior on both sides. Leave both target variables unset for the default Ghost comparison.

## Compare independent installations

The [installation test](test/installation.test.ts) starts two publications and owns their entire lifecycle. Leave `PARITY_TARGET` unset. For the pinned Ghost comparison, use the prerequisites above, leave ports 2590 and 2591 free and run `pnpm parity test/installation.test.ts` with `PARITY_WORKER` unset. Each Compose project gets its own SQLite volume.

To run just the [local Worker installation](../../docs/workspace.md#start-an-isolated-publication), use Chrome and the workspace toolchain. Run from the repository root in PowerShell after the frozen install. Ghost, its checkout and Docker can all be absent.

```powershell
pnpm build
$env:PARITY_WORKER = "1"
pnpm parity test/installation.test.ts
Remove-Item Env:PARITY_WORKER
```

The [runner](installation-target.ts) uses the generated Wrangler configuration, the local D1 migration command and two Wrangler dev servers. Each gets a fresh port, secret and persistence directory under ignored `test-results/`. Restarting each server repeats migration and reopens its state. Shutdown removes both temporary directories. Keep any leftover state private after an interrupted run.

Both publications start with setup incomplete. The first owner publishes through Admin. Each owner saves a private draft and uploads a different PNG. After both sites restart, each owner can read their own draft and settings. The other draft ID returns 404 and the listing omits that draft. Check each site's title, both unpublished slugs and both image paths on each origin. Each PNG is public on its own site, with the original bytes, and returns 404 on the other. The published article appears only on the first site and its Content API.

For each target, run the test again with each flag below. Each control adds a draft to an in-memory copy of the other listing and should exit 1. Rerun without a flag and expect a pass.

| Flag                     | Expected failure                         |
| ------------------------ | ---------------------------------------- |
| `--mode changed`         | `Second listing exposes the first draft` |
| `--mode changed-reverse` | `First listing exposes the second draft` |

## Compare owner sessions

Leave ports 2372 and 2373 free for [Ghost and its in-memory SMTP sink](staff-ghost-target.ts). Run in PowerShell from the repository root. Start with `PARITY_WORKER` unset. Only the second command should fail, with `CHANGED_RESULT` instead of `2FA_NEW_DEVICE_DETECTED`.

```powershell
pnpm parity staff-
pnpm parity staff-session --mode changed
pnpm parity staff-
pnpm build
$env:PARITY_WORKER = "1"
try { pnpm parity staff- } finally { Remove-Item Env:PARITY_WORKER }
```

The [Worker target](worker-target.ts) runs Vite's built modules and assets in workerd on a free loopback port. It creates an isolated D1 database, applies the SQL migrations, generates a temporary Better Auth secret and sends challenges to a local HTTP sink. The reference uses legacy sessions with device verification enabled. Both discard mail, credentials and data at teardown. No staff test uses a supplied publication.

- [Browser session](test/staff-session.test.ts) follows Ghost's `e2e/tests/admin/signin.test.ts`, `two-factor-auth.test.ts` and `ghost/test/e2e-api/admin/session.test.js`. Check denial, sign-in, the protected Posts deep link, device challenge, rotated cookie, logout and revoked access. Only the verification mail subject is compared. Welcome mail and the rest of onboarding are outside this fixture.
- [API guards](test/staff-guards.test.ts) cover anonymous body limits, header precedence, cross-origin refusal, resend invalidation and overlapping submissions. Two clients start with the same pending cookie. Exactly one can read the owner afterward.

## Check the local mailbox

Run `pnpm parity test/fixtures/staff-mail.test.ts` from the workspace root. The [fixture tests](test/fixtures/staff-mail.test.ts) use synthetic messages on ephemeral loopback ports. They need neither Docker nor a running publication. The [receiver](staff-mail.ts) reads plain JSON from the Worker and decodes the text and HTML parts of Ghost's SMTP messages separately. No message leaves the machine.

Expect ten passes. The tests compare the entire link, including the first characters of each value, percent escapes and the invitation's final slash. They also check a code with leading zeros, multipart boundaries, wrapped lines and the 64,000-character SMTP body limit. An oversized message keeps its recipient and subject but supplies no action.

Repeat the [invitations](#compare-editorial-roles), [address changes](#verify-a-new-member-email-address), [confirmations after sign-out](#sign-out-before-confirming-a-new-email) and [direct sign-in](#check-the-welcome-after-direct-sign-in) with isolated publications. Keep mailbox contents, captures and logs private. See [results and limits](../../migration/remediation/G16a-mailbox.md).

## Compare editorial roles

Use the [staff Comments preference comparison](../../migration/remediation/G15b-staff-comments.md#reproduce) to check an Administrator’s profile from two staff sessions. It compares discarding and saving the setting where available, without creating a comment or sending a notification.

Use the owner-session prerequisites and leave both target variables unset. The tests create disposable publications on loopback, accept staff invitations through the isolated mailbox and discard all credentials. Neither test accepts a supplied publication.

```powershell
pnpm parity staff-invites editorial-permissions
pnpm parity staff-invites editorial-permissions --mode changed
pnpm parity staff-invites editorial-permissions
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity staff-invites editorial-permissions --mode changed
  pnpm parity staff-invites editorial-permissions
} finally { Remove-Item Env:PARITY_WORKER }
```

Only the two changed runs should fail. Each substitutes 200 for a 403 in memory. Expect failures at `Contributor publishes a draft` and `Demoted writer cannot withdraw`. Check the normal runs again to verify the denials and unchanged posts.

- [Staff in Chrome](test/staff-invites.test.ts) starts with a free member. The owner opens Staff, invites a Contributor with the same address and promotes them to Author after signup. Verify a keyboard save, the missing Publish action, denied writes, the unchanged session cookie and the new role on the next API request. Reopen the draft and publish in Admin. The writers share a first name. The byline and keyed Content API must identify the invited writer. The member keeps their identity and free access with no staff privileges.
- [Editorial API](test/editorial-permissions.test.ts) uses one writer session through promotions and demotions. Compare the permission errors, draft ownership, direct reads, author filtering, publication, deletion, visibility, uploads, theme activation, invitation replay, restricted role assignments and logout. Ghost 6.85.0 returns 500 when an Author explicitly sets visibility on creation. Check that result separately from a refused edit. [G02](../../migration/gaps.md#g02) records the limits of this comparison.
- On the Worker, the same test requests one row per directory page. Both pages must be usable. An Editor cannot replace an Administrator invitation through the duplicate-email form. After the owner revokes a second-page invitation and another request revokes the remaining one, Resend on the stale row must stop at 404 without issuing another invitation.
- [Local D1](../database/test/staff.test.ts) covers an existing owner, concurrent acceptance, credential rollback, expiry, replacement, revocation and a sender whose role changed. Run `pnpm --filter @ghostflare/database test` for these and the post version checks.

Compare the five pairs under ignored `packages/parity/test-results/staff-invites/` at 1280 × 720. Match the invite form, signup, role selection and both editor states. The harness blocks external resources and fulfills Ghost's preloaded font stylesheet with empty CSS. Captures use fallback fonts. Keep mail links and browser state private.

## Compare Admin interactions

Use the [workspace prerequisites](../../docs/workspace.md), Chrome, Docker and the [pinned checkout](../../docs/reference.md). Leave ports 2405 and 2406 free. The tests create disposable publications and use their own Owner sessions. Browser requests stay local. For the external default site icon the navigation test serves the pinned Admin asset from disk.

Run these commands **separately** in PowerShell. Expect three failures only on the changed run.

```powershell
node reference/checkout.mjs
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER -ErrorAction SilentlyContinue
pnpm parity admin-editor admin-interactions --reporter=verbose
pnpm parity admin-editor admin-interactions --mode changed --reporter=verbose
pnpm parity admin-editor admin-interactions --reporter=verbose
pnpm build
$env:PARITY_WORKER = '1'
pnpm parity admin-editor admin-interactions --reporter=verbose
Remove-Item Env:PARITY_WORKER
```

- [Navigation and forms](test/admin-interactions.test.ts) follows Posts → Pages → Tags, creates a tag, then retraces the route with browser Back. An empty name should produce a linked field error without a POST. A controlled 400 should retain the name, generated slug and description. Ctrl/Cmd+S retries once. Check the 201 response and read the tag back. On the Worker, pause the session refresh to check that the departing form stays locked and the saved form accepts edits. The changed run drops the description from the comparison at each width. Also open Settings with Ctrl/Cmd+comma, return to Posts, choose Drafts and open the editor. Its arrow returns to Drafts. Posts clears the filter. At mobile width check drawer focus, Escape and Ctrl/Cmd+B.
- [Editor](test/admin-editor.test.ts) moves from the end of the title into Koenig with Arrow Down. Ctrl/Cmd+period opens settings without moving focus. Closing from Tags should focus the settings toggle. Refuse one Ctrl/Cmd+S with a controlled 422. Check that the stored revision stays intact and focusing Retry sends nothing. Press Enter to save. Ctrl/Cmd+P previews a newer edit and closes the preview. Ctrl/Cmd+Shift+P opens Publish. Escape must leave the revised draft intact after reload. The changed run substitutes a published status on a copy. Finally press Enter in the title and verify a new first paragraph before the original body.

Match the ignored PNGs under `test-results/admin-interactions/` and `test-results/admin-editor/` by scene and width. Compare 1280 × 800 with 1280 × 800 and 390 × 844 with 390 × 844. Expect six navigation and form scenes per width plus the mobile drawer, and five editor scenes at each width. Both editors reuse the desktop draft for the mobile revision. Compare the same save state and article within each pair. Ignore publication ports, generated identifiers and clock values. See [G15](../../migration/gaps.md#g15) for the visual review and remaining limits.

## Compare Portal and newsletter controls

Compare [Owner directory reads](../../migration/remediation/G12c-admin-newsletters.md#reproduce) and [the seven count combinations](../../migration/remediation/G12c-newsletter-counts.md#reproduce) with the Admin API. Check the separate [member status and email order comparison](../../migration/remediation/G12c-member-listing.md#reproduce).

The [newsletter directory comparison](test/newsletter-directory.test.ts) checks Active, Archived, keyboard navigation and opening and canceling Add newsletter under Public and Nobody. It separately saves the sending preference, checks the immediate tab selection and reloads. Follow [the reproduction steps](../../migration/remediation/G15h-directory.md#reproduce) for both widths. Keep loopback ports 2621–2622, 2625–2626, 2629–2630 and 2633–2634 free. Only the disposable beta fixtures enable Ghost’s Automations lab or the Worker’s alternate directory layout. The Worker also exercises failed reads, a late response after Back and creation without enrolling an existing reader.

Run the [G15h comparisons](../../migration/remediation/G15h-controls.md#reproduce) with Docker, Chrome and free loopback ports 2594–2595, 2598–2599 and 2606–2607. The [Owner workflow](test/subscription-controls.test.ts) checks the controls before and after saving Nobody, restores Public with each newsletter preference and edits the signup name option. The [API and reader check](test/subscription-controls-api.test.ts) verifies who can save the preferences, which settings are public and when a guest sees the name field. Keep captures private. See the separate [immediate submission check](../../migration/remediation/G15h-delivery.md) for what the Admin API still permits.

## Compare default post access

Follow the [G15i reproduction steps](../../migration/remediation/G15i.md#reproduce) for the Owner form, Admin settings, first saves, publication and reader checks. The tests use local complimentary tiers. The [first-save comparison](../../migration/remediation/G15i.md#removing-a-default-tier-on-creation) records a difference in access for a removed tier that still needs a decision.

## Compare publication settings and navigation

Use the owner-session prerequisites. Leave both target variables unset initially. The tests create disposable publications and use Chrome, a loopback mailbox and ports 2372, 2373 and 2379. No supplied publication is edited.

```powershell
pnpm parity settings --reporter=verbose
pnpm parity settings --mode changed
pnpm parity settings
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity settings --mode changed
  pnpm parity settings
} finally { Remove-Item Env:PARITY_WORKER }
```

Only the changed runs should fail. [The browser comparison](test/settings.test.ts) reverses a copy of the saved footer links. [The API comparison](test/settings-api.test.ts) substitutes 200 for a demoted Editor's 403. Neither mutation writes the simulated result.

- As Owner, start with two links per menu. Edit the title and description. Delete a row, edit another, add a link and use Space, Arrow Up, Space to reorder each menu. Check the PUT, GET, reloaded inputs and anonymous Source links in order. Compare the six image pairs under ignored `packages/parity/test-results/settings/` at 1280 × 800 and 390 × 844. Source captures include the full page and an open mobile menu. The test blocks external assets and supplies an empty font stylesheet for Ghost Admin.
- On a fresh publication compare the defaults, group filters, member and anonymous denials, an Administrator's write and the four remaining editorial roles on that same cookie. Ghost's seeded article quotes the old publication title. Both tests remove it before comparing public text. Read the same listing, permalink and keyed Content API settings twice before and after edits. Check link encoding, the current page, validation failures and empty menus. Admin returns JSON strings for the two menus and the Content API returns arrays.
- On the Worker, check the free signup suggestion through the local Portal, relative paths that resemble schemes and preservation of the unsaved label after a session expires. Run `pnpm --filter @ghostflare/database test` for [upgrades, overlapping edits, rollback and authorization during a write](../database/test/publication.test.ts).

## Compare standalone pages

Leave ports 2372, 2373, 2380 and 2384 free. Start with both target variables unset. The tests create fresh publications and apply all [local migrations](../database/README.md) on the Worker.

```powershell
pnpm parity pages editorial-permissions --reporter=verbose
pnpm parity pages.test.ts --mode changed
pnpm parity pages.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity pages.test.ts --mode changed
  pnpm parity pages editorial-permissions --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

Both changed runs should fail at `RSS feed leaks the standalone page title`. The harness inserts a page item in a copy of the XML. Check the normal run after each failure.

- [Browser lifecycle](test/pages.test.ts) starts with one published control post after removing only the disposable Ghost seeds. Save an image, reopen the page and edit its alt text. Compare the saved node, preview, public HTML, canonical URL, keyed page reads and browse results. Check that the home page, RSS and both Posts APIs still show just the control post. Unpublish, revisit the same URLs and reopen the card. Compare the seven pairs in ignored `packages/parity/test-results/pages/` at 1280 × 800 and 390 × 844. Chrome blocks external assets and supplies an empty Admin font stylesheet.
- [Page API](test/pages-api.test.ts) checks a shared slug collision, draft-first Admin order, public title order, slug filtering, stale saves, preview editing, member access, theme selection and withdrawal. Use the same Ghost Content API client with each site's key. [Editorial permissions](test/editorial-permissions.test.ts) checks Contributor and Author refusals, assigned draft edits and Editor creation.
- [Published UUIDs](test/page-uuid.test.ts) compares page and post browse, ID and slug responses with Admin. It checks that ordinary URLs stop serving withdrawn entries while saved previews follow later edits. See [G06c](../../migration/remediation/G06c.md) for the normal and changed runs.
- [Page tags and authors](test/page-relations.test.ts) compares the included lists, primary values and nested links on ID, slug and browse requests. Leave ports 2686 and 2687 free for Ghost and its local mail capture. See [G12c](../../migration/remediation/G12c-page-relations.md) for the changed and restored runs.
- [HTML and cache](test/pages-source.test.ts) follows the plain paragraph case from `ghost/test/e2e-api/admin/pages.test.js`. Open it in Koenig and turn off **Show title and feature image**. Read the page, browse, slug and ID twice at each step through restriction and withdrawal. A second local Worker shares D1 with the writer. Each successful pair should show a miss then a hit. The Worker also rejects unsupported source markup without changing the draft. See [G03](../../migration/gaps.md#g03) and [G06](../../migration/gaps.md#g06) for limits.

## Compare post tags

Leave ports 2372, 2373 and 2385–2387 free. Start with both target variables unset. Each run uses disposable data. The Worker runs all [D1 migrations](../database/README.md#tags-and-archives).

```powershell
pnpm parity tags-api.test.ts tags.test.ts --mode changed
pnpm parity tags editorial-permissions restricted --reporter=verbose
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity tags-api.test.ts tags.test.ts --mode changed
  pnpm parity tags editorial-permissions restricted --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

Both changed runs must fail twice. One comparison promotes a public tag behind an internal first tag. The other changes the article link in the browser to point to an internal archive. Require both normal runs to pass.

- [Post settings and Source](test/tags.test.ts) creates a public tag with a description. Add it, a second public tag and an internal tag to a draft. Reopen the draft, publish, follow the first link, remove that tag and check the new link and counts. The old archive should return 404. Compare the article and archive at 1280 × 800 and 390 × 844.
- [Tag management](test/tags-management.test.ts) renames a tag with Ctrl+S. Follow its archive and the post count link. Assign a second post outside the screen, check the updated warning and confirm deletion. Ghost needs a reload for that count. The Worker refreshes on entry. Compare the 11 pairs from both browser tests under ignored `packages/parity/test-results/tags/`. External assets are blocked and Ghost Admin receives an empty font stylesheet.
- [API and cache](test/tags-api.test.ts) checks IDs, slugs, order, primary tags, omitted and empty assignments, stale writes, tag counts, RSS and filtered queries including the unchanged Ghost client. Internal tags appear in keyed results and CSS classes. They have no public archive. Repeat reads on a second Worker before changing the tag, assignments and publication state.
- [Editorial permissions](test/editorial-permissions.test.ts) changes roles on the same session. [Restricted reads](test/restricted.test.ts) alternates a member and an anonymous reader on the tag archive as well as the article and listing. Check the keyed API separately.

## Compare authors and bylines

Leave ports 2372–2373, 2388–2389 and 2394–2395 free. Start with both target variables unset. Use only disposable publications and the loopback mailbox. The Worker applies the [author migration](../database/README.md#authors-and-profiles).

```powershell
pnpm parity authors-api.test.ts authors.test.ts --mode changed
pnpm parity authors restricted --reporter=verbose
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity authors-api.test.ts authors.test.ts --mode changed
  pnpm parity authors restricted --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

Each changed run must fail twice. One check substitutes the second author for the primary author in the API result. The other swaps the byline links in the browser. Require both normal runs to pass.

- [Editor and Source](test/authors.test.ts) invites an Author, uploads a portrait and verifies the Author has no picker. The Owner adds and reorders writers, reopens the draft and publishes. Follow each name and compare the ordered byline, public profile and exact posts on each archive at 1280 × 800 and 390 × 844. Remove one writer with Enter and check both the article and the archive again.
- [Staff profile](test/authors-profile.test.ts) saves the name, slug, portrait, location, bio and social links. Check the new URL and reload. On the Worker, a failed directory refresh and a canceled close must preserve unsaved fields. Review the seven screenshot pairs from both browser tests in ignored `packages/parity/test-results/authors/`. External assets are blocked, Ghost Admin receives an empty font stylesheet and access tokens are masked. Keep the captures local.
- [API and cache](test/authors-api.test.ts) checks role changes, ordered assignment, stale edits, draft and page visibility, profile privacy, primary author filters, RSS and the unchanged Ghost client. Warm a second Worker before changing the profile, assignment and publication state. Explicitly published articles with past and future dates must appear in publication order.
- [Restricted reads](test/restricted.test.ts) reads a protected author archive as a member and a guest in both orders. Check the response after withdrawal as well.

## Compare Source archives

Use Chrome, Docker and the pinned reference image. Leave both target variables unset and ports 2460–2461 and 2470–2471 free. Run from the repository root in PowerShell. Each run uses a new publication and a loopback mailbox.

```powershell
pnpm parity test/archives.test.ts test/archive-pages.test.ts --reporter=verbose
pnpm parity test/archives.test.ts --mode changed
pnpm parity test/archives.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity test/archives.test.ts --mode changed
  pnpm parity test/archives.test.ts test/archive-pages.test.ts --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

Only the changed runs should fail. They replace the first observed card on page two with the last card on page one in a copy of the browser result. Expect report 14 twice and report 13 missing. The publication and captures stay untouched.

- [Browser comparison](test/archives.test.ts) follows the primary tag and author byline from the same article. Each feed has 24 shared posts and one distinct post. Check 12, 12 and one card in descending publication order. Each direct page needs the exact title links, dates, canonical and adjacent URLs. Scroll to the footer twice, check the original address, tab across the first boundary and open the last card. Unused, draft-only and out-of-range archives return 404.
- Compare the 16 pairs in ignored `packages/parity/test-results/archives/`. Match anonymous tag or author, first page, card 13, last page or page-four error and width. Check the 42-pixel gap across the first boundary and the link back to the front page on a 404. The viewports are 1280 × 800 and 390 × 844. Keep these images local. Source 1.7.7 hides the homepage **See all** link on archives and follows the head’s next link on scroll.
- [Boundary and access comparison](test/archive-pages.test.ts) checks empty feeds with only a published page, exact multiples, redirects, padded page numbers and edits to tied posts. Warm the second page, restrict its post, alternate free members and guests in both orders, then withdraw it during browsing. Expect no protected excerpt for guests and a 404 for the vanished page. A separate Worker reads the same database. Switching to a sandboxed theme during a scroll must leave the existing Source feed unchanged.

## Compare related posts and uploaded layouts

Use Chrome and the pinned Ghost image with ports 2415–2416 free for the disposable publication and mail sink. Start with both target variables unset. From the repository root in PowerShell, run each command separately. Only the changed runs should fail. They swap the first two observed cards before comparing the uploaded theme's HTML.

```powershell
pnpm parity related-posts.test.ts
pnpm parity related-posts.test.ts --mode changed
pnpm parity related-posts.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity related-posts.test.ts --mode changed
  pnpm parity related-posts.test.ts themes.test.ts --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

- [Read more](test/related-posts.test.ts) starts with one published post and no related section. Add public and members-only posts, a draft and a standalone page. Source 1.7.7 shows the four newest other posts, including a post with an unrelated tag. A preview link can simulate access to the draft. Only a real member session unlocks other articles' excerpts, including on the default redirect and in the anonymous, free and paid preview modes.
- [Paired ZIP files](related-helpers.ts) use one layout for the index and article. The article calls a card partial for four other posts sharing its primary tag, including secondary matches. Compare the title, URL, slug, author, access, excerpt and escaped HTML in both the raw response and the DOM. Alternate anonymous and member reads. Restrict a post, remove a tag, withdraw a post and give the article a unique tag. Check the shorter and empty results, then restore Source. The two local Workers share one named cache and take turns filling it. Sandboxed uploads bypass the cache.
- Compare the eight pairs in ignored `packages/parity/test-results/related/` by theme, audience and viewport (1280 × 800 or 390 × 844). These captures cover the related section only. The harness resolves relative links against each publication's own origin and uses separate IDs and sessions.
- [Theme validation](test/themes.test.ts) checks that a rejected replacement leaves the active theme intact. Worker cases include missing or recursive references, private outputs, unsupported queries, nested loops and excessive expansion. See the [Liquid authoring example](../../docs/workspace.md#upload-a-liquid-theme-with-related-posts).

## Compare Source settings and metadata

Leave ports 2382–2383, 2486–2487, 2494–2497 free. Use the pinned Ghost image, Docker and Chrome. Start with the target variables unset. Run each command from the repository root in PowerShell. Only the two changed runs should fail. They substitute the wrong layout and validation status and swap two Highlight cards.

```powershell
pnpm parity source- --reporter=verbose
pnpm parity source-settings.test.ts source-api.test.ts source-layouts.test.ts --mode changed
pnpm parity source- --reporter=verbose
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity source-settings.test.ts source-api.test.ts source-layouts.test.ts --mode changed
  pnpm parity source- --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

- [Settings](test/source-api.test.ts) checks live role changes, invalid multi-field edits and theme isolation. [Design](test/source-design.test.ts) checks the Worker preview, a failed save, retry and reload. Compare public HTML before and after saving.
- [Reactivation](test/source-settings.test.ts) follows navigation, footer links, List and Grid, Landing and Off, a tagged article, a page and a members-only article. Compare readbacks after switching to an uploaded theme and back. Check 301 and 302 locations against each local origin, missing pages and the link home. The stock cover URL serves the same local ferry image to both browsers.
- [Layouts](test/source-layouts.test.ts) publishes 22 articles. Compare the exact Highlight and Magazine columns, featured order before and after removing the lead, Latest cards, Search and sidebar visibility. Pair files by view and width in ignored `packages/parity/test-results/source-layouts/` and `source-settings/`. Inspect 1280 × 800 and 390 × 844, including the mobile menu.
- [Metadata](test/source-metadata.test.ts) warms a page, edits and clears overrides, then sets an external canonical and distinct social images. Compare parsed head values and JSON-LD, including escaped text. Check raw HTML and anonymous keyed reads for protected body text. The two head comparisons explicitly enable structured data on both disposable publications. The regular reference stays private.
- External scripts stay blocked. Both browsers follow the Source Share hash. Worker checks also inspect the resulting links without following them and search public posts outside the first page, tags and authors. See [G05](../../migration/gaps.md#g05) for the scope of these comparisons.

## Compare scheduled publication

For two late slots and their replays with a loopback receiver, see [scheduled publication webhooks](../../migration/remediation/G07a-catch-up.md).

For a separate UTC touch visit, follow [the delayed publication comparison](../../migration/remediation/G07b-mobile.md#reproduce). It records the elapsed label, actual delivery, pending edit and explicit save independently. The observed status and action differences remain open.

Use Chrome, Docker and the pinned reference image. Leave both target variables unset and ports 2372–2373, 2392–2393 and 2396 free. Run these PowerShell commands from the workspace root. Only the two changed runs should fail. One comparison substitutes the original schedule for the second one on reopen. The other moves a copy of the observed Content API date one minute forward.

```powershell
pnpm parity scheduling editorial-permissions
pnpm parity scheduling --mode changed
pnpm parity scheduling
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity scheduling --mode changed
  pnpm parity scheduling editorial-permissions withdrawal
} finally { Remove-Item Env:PARITY_WORKER }
pnpm --filter @ghostflare/database test
```

- [Editor](test/scheduling-admin.test.ts) follows `e2e/tests/admin/posts/publishing.test.ts` and `scheduled-post-editing.test.ts`. Choose tomorrow at 16:20 UTC, reopen, update the paragraph, unschedule, choose 18:45 and cancel. Check the saved minute, the unchanged document, the cleared date and the rejection of anonymous writes. The confirmation card and simulated clipboard must use the same shareable preview as Admin. Match six 1280 × 800 pairs in ignored `packages/parity/test-results/scheduling/`. The browser blocks external assets and supplies an empty font stylesheet.
- [Clock and readers](test/scheduling-api.test.ts) follows `ghost/test/legacy/api/admin/schedules.test.js`. Create two deadlines fifteen minutes apart. Cancel one item, delete another and move a third. Compare the home page, direct URLs and keyed Content API before publication, after simultaneous deliveries and after replay. The web post and page become public once. The moved post waits for the second deadline and keeps its date even when delivery is nine minutes late. Check an open editor with a pending title, the revision collision, the isolated mailbox and warm reads from a second Worker.
- [Staff](test/editorial-permissions.test.ts) covers an Editor scheduling and canceling another writer's draft, an Author scheduling their own and an immediate demotion to Contributor. The [D1 tests](../database/test/scheduling.test.ts) check the atomic upgrade and the number of transitions on concurrent, repeated and failed writes.

The [reference clock](ghost-clock.cjs) runs only inside the disposable container. It controls Node's Date and replays Ghost's queued signed callbacks on loopback, returning result counts through a local socket. The overlap and restart tests also read edition IDs for their posts through that socket. The first deadline is twenty minutes ahead so the default scheduler retains those jobs. The harness deliberately delivers stale jobs seven minutes early, outside the callback tolerance, then advances the clock to one minute before publication without firing another Ghost callback. The [Worker target](worker-target.ts) enables Miniflare's local scheduled-event handler only for this fixture. Each tick carries a controlled timestamp. No clock or trigger route is added to application HTTP handlers. The Playwright clock advances separately. No host clock, actual clipboard or persistent publication is changed.

## Compare rich editor cards

Use Chrome and the disposable publications above. Leave ports 2397–2399 free and both target variables unset. Run the Ghost cases before building the Worker.

```powershell
pnpm parity rich-card
pnpm parity rich-cards --mode changed
pnpm parity rich-cards
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity rich-cards --mode changed
  pnpm parity rich-card
} finally { Remove-Item Env:PARITY_WORKER }
```

Only the two changed runs should fail. Both substitute the old caption in a copy of the Content API HTML. Expect the assertion about the edited code caption to show `Terminal example` in place of `Terminal example for the harbor`.

- The [browser workflow](test/rich-cards.test.ts) creates a paragraph in Admin and appends four version 1 nodes through the authenticated API. Reload, edit the code, language and caption, underline the caption, select the divider, change the button and revise the callout. Wait for Koenig’s formatting toolbar before applying the shortcut. Compare all saved children, reopen, publish and compare the exact HTML and reader DOM. The unchanged Ghost client checks the article and listing.
- Compare the four pairs in ignored `packages/parity/test-results/rich-cards/`. Match the reopened editor and button settings at 1280 × 800, then anonymous Source at 1280 × 800 and 390 × 844. Check the caption, divider, alignment, emoji, emphasis and wrapping. The browser blocks off-site requests.
- The [API workflow](test/rich-card-api.test.ts) checks empty cards, fallback values, link destinations, access changes after warm reads and rejected writes. Admin retains the original links. The site and Content API add the publication hostname to eligible external links. The comparison checks both the saved and reader representations with each publication’s origin.

See [G03](../../migration/gaps.md#g03) for differences and the [manifest](../../migration/manifest.json) for unverified families. The baseline cases come from `koenig/kg-default-nodes/test/renderers/`, `koenig/kg-lexical-html-renderer/test/cards.test.ts` and `ghost/test/unit/server/services/member-attribution/outbound-link-tagger.test.ts`.

## Compare drafts, members and theme activation

Run the same command on Ghost first, then with `PARITY_WORKER=1` after a fresh build. Leave ports 2372–2375 free. No supplied target is used for these checks.

```powershell
pnpm parity draft.test.ts member.test.ts themes.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try { pnpm parity draft.test.ts member.test.ts themes.test.ts } finally { Remove-Item Env:PARITY_WORKER }
```

- [Member](test/member.test.ts) signs up and signs in through same-origin browser requests and captured mail links, verifies a free member identity and tests the same email with separate and simultaneous staff cookies. With member cookies alone, draft creation, reading, editing, publishing, withdrawal, image and theme upload and theme activation must return 403 without changing the owner's data. Ghost's external Portal bundle is blocked. The Worker also exercises the local Portal form. The pilot supports isolated delivery only.
- [Draft](test/draft.test.ts) reopens a Koenig paragraph from the Admin API and in Chrome. It checks the UUID preview, anonymous denials, invalid JSON in Lexical, rejected stale edits, wrong media type, list navigation, keyboard save and immediate Back. The preview link is shareable. Keep it private. On the Worker, revoking the session before focus and reconnect must preserve the unsaved title and deny the next write.
- [Themes](test/themes.test.ts) exercises upload, activation, invalid replacement and switching back through Admin and the API. The Handlebars reference includes Ghost's head, foot and card styling requirements. The Liquid ZIP has a root `package.json` with name and version, `index.liquid`, `post.liquid` and optionally `page.liquid`. The [validator](../../apps/worker/src/themes/bundle.ts) also accepts [shared templates and a bounded posts query](#compare-related-posts-and-uploaded-layouts). Sandboxed themes use escaped output with a small filter set and have no Portal script, custom settings or uploaded assets. The owner can also restore bundled Source 1.7.7. The [integrated check](#review-the-image-post) exercises the Liquid Source upload separately.

## Compare member profiles and subscriptions

Run from the workspace root with Chrome, Docker and the frozen dependencies installed. Leave loopback ports 2372–2373 and 2416–2419 available. These tests use temporary publications, local mail capture and synthetic identities. Playwright serves the pinned `@tryghost/portal@2.72.0` package for Ghost’s Portal script request. All other off-site requests remain blocked. The Worker runs its own Portal.

```powershell
pnpm parity member-portal member-preferences member.test editorial-permissions --reporter=verbose
pnpm parity member-portal member-preferences --mode changed --reporter=verbose
pnpm parity member-portal member-preferences --reporter=verbose
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity member-portal member-preferences member.test editorial-permissions --reporter=verbose
} finally {
  Remove-Item Env:PARITY_WORKER
}
```

- [Profile and subscription API](test/member-preferences.test.ts) checks a free reader and a second reader sharing the Owner's address. Compare the reader's UUID and newsletter list to Admin browse by email and read by ID. Ghost returns `subscribed: false` on the reader account even with an active subscription. Admin derives its flag from the active list. Test invalid selections, sign-out, sign-in, signed changes, and partial and full one-click unsubscribe. An unsubscribe link is a credential. Never paste one into a report.
- [Portal and Admin](test/member-portal.test.ts) compares signup with an explicit alternative to the default newsletter, a name edit, help, a second subscription, unsubscribe, logout and sign-in at 1280 × 800 and 390 × 844. The same staff identity remains active. An anonymous browser can follow a signed link. A different signed-in reader sees a warning. Worker-only checks exercise a stale tab after a session switch and the 101st newsletter in Admin.
- [Editorial permissions](test/editorial-permissions.test.ts) checks live role changes on an existing staff cookie. Super Editor and Administrator can list members. Editor receives 403. [Member isolation](test/member.test.ts) also checks that a member cookie alone cannot perform editorial operations.

Changed mode must fail at the stale default newsletter and both incorrect Admin switch values. It changes only the compared result. Restore ordinary mode before relying on the captures under the ignored `packages/parity/test-results/member-portal/`. Compare the selected controls and member fields. The Admin details have different page heights and scroll positions. [G16](../../migration/gaps.md#g16) records the remaining differences.

## Compare publication analytics

Use the owner-session prerequisites and leave loopback ports 2570–2584 free. [These checks](test/publication-analytics.test.ts) run on disposable publications. They delete only the local Ghost fixture's default post before comparing rankings. The [provider](analytics-provider.ts) runs alongside Ghost in its network namespace or on the loopback interface for the Worker. Keep real provider credentials out of the fixture.

```powershell
node reference/checkout.mjs
Remove-Item Env:PARITY_WORKER, Env:PARITY_TARGET -ErrorAction SilentlyContinue
pnpm parity publication-analytics -t 'replays public' --mode changed --reporter=verbose
pnpm parity publication-analytics --reporter=verbose
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity publication-analytics -t 'replays public' --mode changed --reporter=verbose
  pnpm parity publication-analytics --reporter=verbose
} finally {
  Remove-Item Env:PARITY_WORKER
}
```

Each changed run must fail at **Total views** with 8 instead of 7. The fixture alters only the returned KPI. Omit `--mode changed` to repeat the original comparison. Chrome uses the synthetic monitoring switch to exercise the actual reader script. The browser clock anchors Today to 18 November 2026 UTC. The publication and provider still use their own clocks for token expiry.

| Query                          | Expected result                                                                               |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| 20 October through 18 November | Seven of eight page hits, three visitors. The first post has four views by three visitors.    |
| Last seven days                | Five views by two visitors. The first post has three views by two visitors.                   |
| Today and 11–14 October        | No traffic. The top-posts endpoint fills the empty ranking with the two latest posts at zero. |
| All-time visitor counts        | Three on the first post and two on the second. The latter includes the 10 October visit.      |

Each synthetic browser has a distinct user agent. The provider groups hits from the same synthetic visitor and UTC day, checks the signed workspace and site-scoped read grant, and filters recorded events per request. This verifies report consumption and identity mapping. Production session assignment and Tinybird SQL run outside this fixture. See the pinned `ghost/core/server/data/tinybird/tests/` cases for the original pipe checks.

The [report identifier check](test/report-uuid.test.ts) uses ports 2690–2692. Run `pnpm parity test/report-uuid.test.ts` on each target. It compares public events with staff reports for a post and page, then withdraws both and checks the historical rows, URLs and previews. With `--mode changed`, both withdrawn post UUID assertions should fail. See [G06c](../../migration/remediation/G06c-reports.md) for the separate provider key and review.

Each provider state covers six staff roles and an anonymous browser. The tests check reporting credentials and four stats endpoints with a working provider, a 503 after a known hit and no configuration. The outage case also tests recovery. The Worker checks that the tracker on a warm permalink isolates a signed-in member from anonymous readers, honors setting changes and stays off the private preview after withdrawal. Inspect paired screenshots under ignored `packages/parity/test-results/publication-analytics/`. See [G10](../../migration/gaps.md#g10) for interpretation.

## Compare a saved comment and its author menu

Follow the [discussion prerequisites](#compare-post-discussion-and-moderation). Leave ports 2806 and 2807 free. The [saved comment test](test/saved-comment.test.ts) uses a guest and two free subscribers on a public Source article with All members selected. The synthetic sign-in messages stay in the local mailbox.

**Use the client built from the pin for Copy link.** The published Comments UI package and the pinned source both say 1.6.0. Only the pinned source includes Copy link. The first run below checks the packaged menu with Edit and Delete. The second Ghost run uses a separate build from the verified checkout. The Worker always uses its own discussion code.

From the repository root, use PowerShell with Git, tar and pnpm. The temporary build uses Ghost’s own package manager version, workspace and frozen lockfile. The build flag prevents pnpm from repeating the completed frozen install and invoking hooks outside this partial export. It needs registry access on a cold cache. Keep the extracted files outside the repository and private.

```powershell
node reference/checkout.mjs
if ($LASTEXITCODE) { throw "Check the Ghost pin" }
$client = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
git -C upstream/ghost archive --format=tar --output="$client/client.tar" HEAD package.json pnpm-workspace.yaml pnpm-lock.yaml .pnpmfile.mjs patches tools/configs packages/i18n clients/comments-ui
tar -xf "$client/client.tar" -C "$client"
Push-Location $client
try {
  pnpm --filter "@tryghost/comments-ui..." install --frozen-lockfile --ignore-scripts
  if ($LASTEXITCODE) { throw "Check the client dependencies" }
  pnpm --config.verifyDepsBeforeRun=false --filter "@tryghost/comments-ui" run build
  if ($LASTEXITCODE) { throw "Check the client build" }
} finally {
  Pop-Location
}

pnpm build
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/saved-comment.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/saved-comment.test.ts --mode changed --reporter=verbose
    pnpm parity test/saved-comment.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They add ten pixels to a copy of the first measured row height at **guest saved row height**. Compare the `ghost` and `worker` captures in ignored `packages/parity/test-results/saved-comment/` by state and width. The `packaged` captures document the two-action menu separately. See [results and limits](../../migration/remediation/G15d-saved-comment.md) for mobile clipping and permalink navigation.

## Compare edits to a saved comment

Use the [same local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and leave ports 2808, 2809, 2852, 2853, 2883–2888, 2891–2892 and 2897–2906 free. The unchanged telephone link check runs on the Worker alone with an automatically assigned port. Run the [edit comparison](test/edit-comment.test.ts) from the repository root.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/edit-comment.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/edit-comment.test.ts --mode changed --reporter=verbose
    pnpm parity test/edit-comment.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the two changed runs should fail. They invert a copy of the empty button state at **Clearing the question disables Save**. In copies of the [linked question](#edit-words-after-a-link) requests they change the destination on the first edit and remove the break after reopening. Each restored run publishes a separate article per width, seeds a subscriber’s question and a second subscriber’s reply, then checks Cancel, Escape, Save and Ctrl+Enter. The test holds each plain edit request to inspect pending controls before sending it to the local site. Compare captures under ignored `packages/parity/test-results/edit-comment/` by client, action, reader and width. The [results](../../migration/remediation/G15d-edit-comment.md) distinguish plain edits from the extra check for an untouched link.

The restored runs also check [an answer revised by another reader](../../migration/remediation/G15d-edit-submission.md#an-answer-changes-during-the-edit). The answer author finishes the revision while the question editor is open. Saving the question should display both new texts immediately. Append `-t "picks up"` to isolate that case.

### Edit words after a link

Add `-t "Edit words"` to the [edit commands](#compare-edits-to-a-saved-comment). At 1280 and 390 pixels start with “Check **the route** first.” on a public article under **All members**. Only “the route” links to `/maps/`. As the questioner use Backspace six times, type `before boarding.` and click **Save**. On a fresh article open the same question and press **Ctrl+Enter** without typing. Only the shortcut should add a break.

After reloading the shortcut result, open **Edit** again. The caret starts on the blank line. Press **Left Arrow** once to move before the break, then repeat the six Backspaces, replacement and **Save**. Check that the question keeps the same link and exactly one break. See [the second edit](../../migration/remediation/G15d-saved-break.md).

Try [two more edits](../../migration/remediation/G15d-further-edits.md) on fresh articles.

- Repeat the shortcut and reload. This time type `Bring a ticket.` at the starting caret. Choose **Save**, reload and reopen **Edit**. Change `ticket.` to `pass.` and save again. The link should stay on the first line with one break before the second line.
- Put the linked paragraph in the answer to “Which pier?” and have the questioner reply “Thank you.” As the answering subscriber, replace `first.` with `before boarding.` and choose **Save**. Check that the link stays in the answer and that the response remains below it.

For every save check the underlined label, destination, focus, exact PUT and stored paragraph. A guest and the other subscriber should get 401 and 403 respectively when trying to overwrite the revision. Reload as both subscribers. Only the revised comment should show **(edited)**.

The changed runs edit copies of the observed PUTs. Substituting `/other/` on the [first edit](../../migration/remediation/G15d-linked-text.md) of each question or answer should fail eight times per site at **The submitted link keeps its destination**. Removing the break from each later edit should fail six times at **Save keeps the existing break**. Compare the `*-link-*.png` captures in the edit folder.

### Edit after a saved quote

Add `-t "saved quote"` to the [edit commands](#compare-edits-to-a-saved-comment). On two public articles under **All members**, start with [the same saved quote](../../migration/remediation/G15d-quote.md) and another subscriber’s answer. At 1280 and 390 pixels, choose **Edit**. On the first article, immediately choose **Save**. On the second, press **Left Arrow** once, use Backspace nine times, type `message` and choose **Save**.

Check for two paragraphs beside the accent bar followed by a separate paragraph and one saved break. Compare the PUT, response and fresh public read. Reload as both subscribers and check the edited label, bylines and reply. Compare `*-quote-*.png` in the edit folder. The changed runs remove only the enclosing quote tags in copies of the PUTs. Expect four failures per site at **Save preserves the quote around both paragraphs**.

On the Worker, run the restored command with `-t "display-only link"` for the [unchanged save regression](../../migration/remediation/G15d-quote.md#unchanged-links). The telephone label stays plain in the discussion. Verify that the stored destination survives Save.

### Edit a highlighted comment

Add `-t "highlight"` to the [edit commands](#compare-edits-to-a-saved-comment). At both widths follow the timestamp URL as the author of the [linked question or answer](#edit-words-after-a-link). Open the author menu and choose **Edit** while the text is yellow. Replace `first.` with `before boarding.` and choose **Save**. On another article repeat the edit after the highlight has disappeared.

Check that the highlight covers only the linked comment. The editor should focus the end of the text and keep the link without the highlight. A quick save should show the revised text highlighted briefly. The later save should leave the text unmarked. Reload the direct URL and the other subscriber’s plain article URL. Check both readers’ views, the exact PUT, public read and refused edits against the [paired results](../../migration/remediation/G15d-highlight.md).

Playwright pauses the browser clock during the quick edit so capturing the editor cannot use up the highlight interval. It resumes the clock after the saved view and waits for the mark to disappear. The other visit waits for the highlight to fade before opening the editor.

Expect eight failures per site at **The submitted link keeps its destination** with `--mode changed` and this filter. The comparison substitutes `/other/` for `/maps/` in copies of the requests. Compare `*-highlight-*.png` in the edit folder across clients, widths and actions. The captures leave the browser at its reading position.

### Edit between and after two links

Add `-t "two links"` to the [edit commands](#compare-edits-to-a-saved-comment). Leave ports 2901–2904 free. Use the plain article URL for a question with one answer and for a direct answer with a response. Both authors start with “Check the route first and the route again.” The first “the route” points to `/maps/`. The second points to `/updates/`.

1. Choose **Edit**. From the end, move left to just after “first”, erase that word and type `today`. Choose **Save** and reload both subscribers’ views.
2. Choose **Edit** again. At the end, replace “again.” with `tomorrow.` and save. Reload both views again.

Check the two underlined labels in order, including the destination of each one. Compare the caret, requests, edited label, replies, denied writes and fresh reads with the [paired results](../../migration/remediation/G15d-two-links.md). Compare `*-two-links-*.png` in the edit folder at both widths. The `writer` capture shows the subscriber who made the edit and `other` shows the other subscriber after reload.

With this filter and `--mode changed`, expect four failures per site at **The first route still points to the map** and four at **The second route still points to updates**. The comparison duplicates the second destination in a copy of the first request and the first destination in a copy of the second request.

To check a line feed inside a saved address, use `-t "newline in its destination"` with ports 2905–2906 free. The question uses `/ma&#10;ps/` for the first link. Open **Edit** and choose **Save** without typing. The link must keep the line feed in its address. In changed mode, replacing the line feed with `<br>` in a copy of the submitted address should fail twice per site at **A newline in the first destination stays inside the link**.

## Report a question or direct answer

Use the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2907–2910 free. Use the disposable publications and loopback mailbox. The [comparison](test/report-comment.test.ts) uses the [same linked messages](#edit-between-and-after-two-links) on separate articles under All members.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/report-comment.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/report-comment.test.ts --mode changed --reporter=verbose
    pnpm parity test/report-comment.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

At both widths, the answering subscriber reports the question. On the second article, the questioner reports the direct answer. Start on **Reply**, press **Tab** and **Space** and tab to **Report comment** or **Report**. Only the packaged client skips **Copy link**. Press **Enter**, tab through to **Cancel** and press **Enter**. Reopen and dismiss with the close button. Check that neither action wrote a report.

Reopen and confirm. Expect **Sending**, **Sent**, automatic dismissal and one new entry in the staff queue. Compare the target ID, public thread and reloads with the [paired results](../../migration/remediation/G15d-report.md). The changed runs substitute the other message’s ID in the observed URL. Expect four failures per site at **Report only the selected**. Actual requests remain unchanged. Compare the three builds in `test-results/report-comment/` under this package.

## Report an answer while commenting is disabled

Use the [local setup and client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2911 and 2912 free. The [comparison](test/suspended-report.test.ts) uses disposable publications, the loopback mailbox and the direct answer from the [report check](#report-a-question-or-direct-answer).

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/suspended-report.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/suspended-report.test.ts --mode changed --reporter=verbose
    pnpm parity test/suspended-report.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Like the linked answer as the questioner. From Admin, disable commenting for the questioner and leave earlier comments visible. Reopen the article. From **Best**, press **Shift+Tab** to inspect **Contact support** without following the link. Tab forward to the answer’s ellipsis and press **Space**. Tab to the report command, press **Enter** and confirm once. Check the staff queue and guest thread. Restore commenting and reopen the article as the same subscriber.

The changed runs append `-other` to a copy of the observed link. Expect **Support destination** failures at both widths. The normal runs should pass. Compare the captures under `test-results/suspended-report/` with the [paired results](../../migration/remediation/G15d-suspended-report.md).

## Hide previous comments across articles

Use the [local client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and leave ports 2969 and 2970 free. The [comparison](test/bulk-suspension.test.ts) uses local mail and two free subscribers under **All members**. The owner signs in only to Admin.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/bulk-suspension.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/bulk-suspension.test.ts --mode changed --reporter=verbose
    pnpm parity test/bulk-suspension.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

At 1280 and 390 pixels, confirm **Disable commenting** on the reported answer with **Hide all previous comments** checked. Then choose **Enable commenting** from that answer. On fresh visits the subscriber regains the editor, the answer stays hidden above a visible response and the earlier article stays at zero comments.

Expect eight deliberate failures per width in changed mode. The comparison alters the checkbox payload, report count, two redacted details, two public counts and both posting permissions in copies of the results. The ordinary runs save captures under `test-results/bulk-suspension/`. Match the `packaged`, `ghost` and `worker` prefixes by viewer, article, stage and width. See [results and limits](../../migration/remediation/G15d-bulk-suspension.md).

## Let a commenting suspension expire

Follow the [local client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2971 and 2972 free. The [comparison](test/suspension-expiry.test.ts) uses two free subscribers under **All members**, a separate owner session and local mail.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/suspension-expiry.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/suspension-expiry.test.ts --mode changed --reporter=verbose
    pnpm parity test/suspension-expiry.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Each width uses a 15-second suspension. The comparison finishes the refusal before the deadline, waits until one second past it and repeats the reads and submission. Expect 403 followed by 201. No clock changes or manual enable are needed.

Changed mode should fail seven assertions per width. It drops the expiry and menu action and reverses the answering subscriber’s permission at both stages, then assigns a parent to the new top-level comment. Only copies change. Match the normal captures under `test-results/suspension-expiry/` by viewer, stage and width across `packaged`, `ghost` and `worker`. See the [observations and limits](../../migration/remediation/G15d-suspension-expiry.md).

## Check the support address for suspended commenters

Follow the [local client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Use the current migrations through [0039](../database/migrations/0039_staff_recommendation_notifications.sql). Leave ports 2973 and 2974 free and keep `$client` available.

The [comparison](test/support-address.test.ts) uses a single public article, two free subscribers and a separate owner session. It checks the default and custom addresses in Admin and the Content API, the staff report, reader controls and fresh visits at both widths. The local publication saves the custom address immediately. The test checks the mailbox for verification mail, tabs to **Contact support**, moves away and returns with Shift+Tab. It reads the destination without activating the link.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/support-address.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/support-address.test.ts --mode changed --reporter=verbose
    pnpm parity test/support-address.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Changed mode should fail 12 assertions on each site. For each address it alters copies of the saved and public fields, then the link and return focus at both widths. The restored runs should pass. Match the `packaged`, `ghost` and `worker` captures under `test-results/support-address/` by viewer, setting and width. See [results and limits](../../migration/remediation/G15d-support-address.md).

## Check the support address in Portal

Follow the [workspace setup](../../docs/workspace.md) and [reference check](../../docs/reference.md). Use the current migrations through [0039](../database/migrations/0039_staff_recommendation_notifications.sql). Keep ports 2975 and 2976 free. The [comparison](test/portal-support.test.ts) supplies Portal 2.72.0 locally on Ghost and uses a separate browser session for the owner. No external mail or payment service is needed.

```powershell
pnpm build
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER -ErrorAction SilentlyContinue
try {
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/portal-support.test.ts --mode changed --reporter=verbose
    pnpm parity test/portal-support.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Expect 28 failures in changed mode and a passing restored run on each site. For each address and width the test alters copies of both destinations, both return-focus results, the visible address and the two sender instructions. It never activates the links. Compare the eight pairs under `packages/parity/test-results/portal-support/` by screen, address and width. See [results and limits](../../migration/remediation/G15d-portal-support.md).

## Check Portal when no paid plans are available

Use the [reference and workspace setup](#check-the-support-address-in-portal) and the [separate Comments UI build](#compare-a-saved-comment-and-its-author-menu). Keep ports 2977 and 2978 free for [empty plans](test/empty-plans.test.ts), plus 2804–2805 and 2975–2976 for the adjacent checks. Use a free subscriber and an owner in separate browser sessions. Keep Stripe unconfigured. The test uses the local mailbox and reads link destinations without opening a mail client or following the Ghost credit.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/empty-plans.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/empty-plans.test.ts --mode changed --reporter=verbose
    pnpm parity test/empty-plans.test.ts --reporter=verbose
    pnpm parity test/discussion-prompts.test.ts test/portal-support.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Expect 24 failures in changed mode on each site. The test changes copies of the message, link list and return focus in eight visits. The restored run also checks Back to the account in eight fresh visits and closes from a second article using each publication’s own permalink. Match the captures in `packages/parity/test-results/empty-plans/` by entry path, support setting and width. See [results and remaining differences](../../migration/remediation/G15d-empty-plans.md).

## Open account settings from newsletter help

Use the [local setup](#check-the-support-address-in-portal) and [pinned Comments UI build](#compare-a-saved-comment-and-its-author-menu). Leave ports 2979 and 2980 free for [the shortcut comparison](test/portal-help.test.ts). The adjacent checks use 2975–2978 and 2590–2593. Use the disposable publications and local mailbox. The test inspects the support link without following it.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/portal-help.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/portal-help.test.ts --mode changed --reporter=verbose
    pnpm parity test/portal-support.test.ts --mode changed --reporter=verbose
    pnpm parity test/portal-help.test.ts test/portal-support.test.ts test/subscription-readers.test.ts test/empty-plans.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Expect 24 deliberate failures for the shortcut and 28 for support on each site. Restore normal mode for the five passing cases. Match images in `packages/parity/test-results/portal-help/` by step, support setting and width. See [Back and dismissal](../../migration/remediation/G15d-portal-help.md) and the [email change comparison](#verify-a-new-member-email-address).

## Verify a new member email address

Use Chrome, Docker, the [frozen workspace and Worker build](../../docs/workspace.md) and available loopback ports 2981 and 2982. Run [the comparison](test/email-change.test.ts) from the workspace root. It starts a fresh publication for each route and width. Only the local mailbox receives the synthetic messages. Keep links, session data and local logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/email-change.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-change.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Each changed run should fail six checks in each of four cases. It swaps the active address after Back, while verification is pending and after confirmation, reverses the request result and clears both notices in copies of the observations. Expect four passes per site in normal mode. Pair the ignored captures in `packages/parity/test-results/email-change/` by step, route and width. The [results and limits](../../migration/remediation/G16a-email-change.md) cover an unnamed free subscriber changing one address. Run the [Worker checks](../../apps/worker/test/member-email.test.ts) separately with `pnpm --filter @ghostflare/worker exec vitest run test/member-email.test.ts`.

## Compare an occupied address with an unused one

Follow the [new address setup](#verify-a-new-member-email-address) with ports 2983 and 2984 available. The [comparison](test/email-occupied.test.ts) starts eight disposable publications per run. In each one the first subscriber keeps only the default newsletter selected. The second selects only **Sunday digest**. Keep local logs and verification links private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/email-occupied.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-occupied.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Expect nine failed comparisons per case in changed mode. It reverses the response check, clears the notice, adds an unexpected message or removes the expected one, shows the notice on both fresh visits and reverses four newsletter selections on copies of the observations. Normal mode should pass all eight cases. Pair the captures in `test-results/email-occupied/` by step, destination, route and width. Repeat the [new address comparison](#verify-a-new-member-email-address) to exercise the [shared Save checks](portal-email.ts) through confirmation. See [results and limits](../../migration/remediation/G16a-email-occupied.md).

## Sign out after confirming a new email

Follow the [new address setup](#verify-a-new-member-email-address) with ports 2985 and 2986 available. The [comparison](test/email-signout.test.ts) uses separate owner and subscriber contexts, an optional newsletter and isolated local inboxes. It tests [return by link](../../migration/remediation/G16a-email-signout.md), [return by code](../../migration/remediation/G16a-email-code.md), [correcting a code](../../migration/remediation/G16a-email-correction.md), [closing the form](../../migration/remediation/G16a-email-dismissal.md) and [first entry after expiry](#compare-first-entry-of-an-expired-sign-in-code) in separate publications. Keep mail, codes, links and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/email-signout.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-signout.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Expect ten deliberate failures for the link and fourteen for the code at each width. Changed mode alters copies of the email change response check, notice, sign-out body, destination, guest account visibility, sign-in mail, return redirect, welcome message and both newsletter selections. The code visit also changes the field properties, recipient, submission count and verification navigation. A separate direct sign-in checks those four code observations again. The live sign-out targets only the current session.

The correction visit adds eight deliberate changes to the fourteen code checks at each width. They cover the refused submission count, response, message, retained entry and controls, message position, inboxes, guest controls and partial edit.

The dismissal visit expects 29 deliberate failures at each width. After the refusal it also checks the close target and label on both forms, the destination, guest navigation, empty email field, absence of stale state, inboxes and lack of further submissions. Expiry and recovery add 28 differences at each width. Expect 210 deliberate failures in total. Normal mode should pass all 11 visits.

Check Account Home on arrival before reopening it. Direct sign-in should return to Source. Pair the seven account states per width in `test-results/email-signout/` for the link and `test-results/email-code/` for the code. The inbox capture precedes code entry. In `test-results/email-correction/` also pair the refusal after Tab and Shift+Tab. The screenshot hides the digits while the test checks the retained value in memory.

For dismissal, follow the Account Home fragment in the same tab without forcing a reload. Compare the seven pairs per width in `test-results/email-dismissal/`, including the refused entry, guest navigation after closing and the reopened sign-in form. Repeat [the adjacent comparisons](../../migration/remediation/G16a-email-dismissal.md#reproduce) for the mail helper, stale controls and membership settings.

## Validate Name before sending another link

Compare [refusal and correction](../../migration/remediation/G16a-signup-name.md) and [retry with Name disabled](../../migration/remediation/G16a-signup-no-name.md) after following an expired first signup link on Source. Check [the confirmation and keyboard dismissal](../../migration/remediation/G16a-signup-confirmation.md#reproduce) with each setting. Compare [spaces in the signup name](../../migration/remediation/G16a-signup-spaces.md#reproduce) with Name enabled. Keep the ordinary immediate retry below as a separate control.

## Recover from an expired first signup

Follow the [expired signup comparison](../../migration/remediation/G16a-source-signup-expiry.md#reproduce) on both Ghost clients and the Worker. The [four visits](test/source-signup-expiry.test.ts) cover Close and retry at both widths. Start with a new reader and a fresh publication. Only the local clock advances. Check the signed-out identity before requesting a replacement and keep both captured inboxes private.

## Check the first signup return on Source

Start with the [local email setup](#verify-a-new-member-email-address) and the [Portal build from the pin](#confirm-an-email-change-after-editing-a-name). Leave ports 3039 and 3040 free. Keep the build directory in `$portal`. Run `pnpm build` from the repository root. The [comparison](test/source-signup.test.ts) uses fresh publications with open signup, a new free reader and a separate owner. Keep all mail, credentials, responses, captures and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/source-signup.test.ts --mode changed --reporter=verbose
    pnpm parity test/source-signup.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

At 1280 and 390 pixels, request signup from the homepage and follow the single captured link once. Check the title in the confirmation. With an unmatched opening tag, Ghost displays the emphasis markers as text too. Click Close and wait for automatic dismissal on separate visits. Check the clean address, Account after reload, default preferences, Admin listing, independent owner and guest access. Compare both inboxes at each step. The [additional owner messages](../../migration/remediation/G16a-source-signup.md#owner-mail) on Ghost remain open.

Expect 28 altered observations per ordinary visit and 27 with an unmatched tag. Expect eight passes per client in normal mode. Match the 24 sets of captures under `test-results/source-signup/` by title, step, dismissal and width. Repeat the [sign-in comparison](#check-the-welcome-after-direct-sign-in) and [direct expiry visits](#recover-from-an-expired-direct-sign-in) to exercise the shared controls.

## Check the welcome after direct sign-in

Use the [local email setup](#verify-a-new-member-email-address) with ports 3035 and 3036 free. Build the [second Portal client](#confirm-an-email-change-after-editing-a-name) in a separate directory and keep `$portal` set to that directory. The [comparison](test/source-welcome.test.ts) creates a separate owner, a free subscriber who selected Sunday digest alone and two local inboxes. Half the visits save a multi-word name before sign-out. Keep links, codes, messages, browser captures and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/source-welcome.test.ts --mode changed --reporter=verbose
    pnpm parity test/source-welcome.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

At 1280 and 390 pixels, sign out and start again from `/#/portal/signin` in a fresh document. Enter the six-digit code once. Expect **Welcome back!** without a name. With a saved name, expect `Welcome back, Niala<b>&"!` as literal text with no child element inside the title. Close it on one visit and let it expire on another. The sign-in flags should disappear in place. Reload and check that Account remains available without a second notice or another message. On phones open Menu to see Account.

For each named visit, use a separate guest context to read the same return URL and the homepage twice, then load the homepage in the browser. Check raw HTML, the guest document, navigation and both identity endpoints. On the Worker, require a cache bypass for the member and a hit on the repeated guest homepage.

Expect 27 altered observations per unnamed visit and 33 per named visit in changed mode. These cover code entry, the return destination, greeting and Close target, dismissal, URL and history cleanup, profile reads, newsletter choice, inboxes, requests, reload and guest isolation. Expect eight passes in normal mode. Match the 24 sets of three captures in `test-results/source-welcome/` by step, name, dismissal and width. See the [unnamed control](../../migration/remediation/G16a-source-welcome.md) and [named comparison](../../migration/remediation/G16a-named-welcome.md). Repeat the [Account Home and expiry checks](#sign-out-after-confirming-a-new-email).

## Recover from an expired direct sign-in

Use the [local email setup](#verify-a-new-member-email-address) and the [pinned Portal build](#confirm-an-email-change-after-editing-a-name) in `$portal`. Keep loopback ports 3037 and 3038 free. The [four visits](test/source-expiry.test.ts) use the [same subscriber and owner setup](direct-signin.ts) as the direct welcome. Keep messages, credentials, codes, links, signed responses, captures and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/source-expiry.test.ts --mode changed --reporter=verbose
    pnpm parity test/source-expiry.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

At 1280 and 390 pixels, sign out and open `/#/portal/signin` in a fresh document. Request a code and advance only the disposable server clock by 25 hours after reading the local message. Enter it once. Source should show a persistent warning with **Click here to retry**. Close leaves the guest at `/?errorCode=TOKEN_EXPIRED` without another page load. Reload should stay quiet. On separate visits follow the retry link, request a new code and use it to return to Source. Reopen Account and Manage to check the identity and Sunday digest.

Expect 25 deliberate failures per Close visit and 35 per retry visit, then four passes per client. The changes cover code entry, guest return, warning and controls, persistence, dismissal, requests, inboxes, identity and recovery. Match 16 sets of three captures by step, route and width in `test-results/source-expiry/`. Repeat the [direct welcome](#check-the-welcome-after-direct-sign-in), [Account Home expiry](#compare-first-entry-of-an-expired-sign-in-code) and [mailbox checks](#check-the-local-mailbox). See [results and limits](../../migration/remediation/G16a-source-expiry.md).

## Confirm an email change after editing a name

Use the [email change setup](#verify-a-new-member-email-address) with ports 2987 and 2988 free. The [comparison](test/email-name.test.ts) creates a free subscriber who receives only Sunday digest and a separate owner. Keep local messages, browser data and logs private.

**Check both Portal 2.72.0 clients.** The packaged client shows a saved name above the address. The pin labels that row **Account**. Build a separate copy from the verified checkout as for the [discussion client](#compare-a-saved-comment-and-its-author-menu). Run in PowerShell from the workspace root.

```powershell
$portal = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
git -C upstream/ghost archive --format=tar --output="$portal/portal.tar" HEAD package.json pnpm-workspace.yaml pnpm-lock.yaml .pnpmfile.mjs patches tools/configs packages/i18n packages/checkout contracts/metafield-types clients/portal
if ($LASTEXITCODE) { throw "Check the Ghost export" }
tar -xf "$portal/portal.tar" -C "$portal"
Push-Location $portal
try {
  pnpm --filter "@tryghost/portal..." install --frozen-lockfile --ignore-scripts
  if ($LASTEXITCODE) { throw "Check Portal dependencies" }
  foreach ($module in "metafield-types", "checkout", "portal") {
    pnpm --config.verifyDepsBeforeRun=false --filter "@tryghost/$module" run build
    if ($LASTEXITCODE) { throw "Check $module" }
  }
} finally {
  Pop-Location
}

Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-name.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-name.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

Expect 16 deliberate failures per unchanged visit and 19 per renamed visit. Changed mode alters copies of the request, notices, inboxes, active name and address, redirect, saved fields, newsletter selections and write count. The three extra checks cover the name-only PUT, the notification close button and whether Account Home shows the name.

All four normal visits should pass on each run. Compare the 28 sets of three captures in `test-results/email-name/` by step, edit and width. Only the renamed visits have `typed` and `saved` frames. The desktop reader closes the name notice. The phone reader waits for automatic dismissal. In both cases the original link must confirm the new address and preserve the saved name. See [results, source differences and limits](../../migration/remediation/G16a-email-name.md). Repeat [sign-out and return](#sign-out-after-confirming-a-new-email) for the shared Sunday digest fixture.

## Confirm an email change after adding a newsletter

Follow the [email change setup](#verify-a-new-member-email-address) and keep `$portal` from the [pinned Portal build](#confirm-an-email-change-after-editing-a-name). Leave loopback ports 2989 and 2990 free. The [browser test](test/email-newsletter.test.ts) uses a new owner and an unnamed free subscriber on each publication. Keep the local inboxes, logs and browser data private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-newsletter.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-newsletter.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

Changed mode should catch 16 deliberate differences on each unchanged visit and 20 on each edited visit. The four extra checks alter the initial choices, submitted IDs, updated switches and availability of Close notification. The [shared steps](pending-email.ts) also check the original verification message, address, name, owner and subscriber identities, writes, redirect and reopened choices. On a normal run all four visits should pass.

Pair the 28 sets of three captures in `test-results/email-newsletter/` by step, edit and width. Only the edited visits have `initial` and `saved` frames. The reader closes the newsletter notice manually on desktop and waits for it to disappear on the phone. After confirmation the control retains Sunday digest alone. The edited account has both switches on. See [results and limits](../../migration/remediation/G16a-email-newsletter.md). Repeat the [name comparison](#confirm-an-email-change-after-editing-a-name) for the shared steps.

## Confirm an email change after turning off comment notifications

Use the [email change setup](#verify-a-new-member-email-address) and the separate [Portal build](#confirm-an-email-change-after-editing-a-name) in `$portal`. Leave loopback ports 2991 and 2992 free. The [comparison](test/email-comments.test.ts) uses fresh publications, synthetic accounts and local inboxes. Keep browser data, messages and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-comments.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-comments.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

Expect 17 deliberate failures per unchanged visit and 22 per edited visit in changed mode. Both alter the reopened Comments switch alongside the [shared checks](pending-email.ts). Only the edited visits change the initial and saved switches, the submitted field, the returned flag and the availability of Close notification. The four normal visits should pass on each client.

Pair the 28 sets of three captures under `test-results/email-comments/` by step, edit and width. On the edited visits, compare the initial switches with the saved choices and notice. Dismiss the notice on desktop and wait for it to disappear on the phone. After confirmation the subscriber should still receive only Sunday digest. Comments should be off only on edited visits. Repeat the [name](#confirm-an-email-change-after-editing-a-name) and [newsletter](#confirm-an-email-change-after-adding-a-newsletter) visits for the shared profile and Admin reads. See [results and limits](../../migration/remediation/G16a-email-comments.md).

## Confirm an email change after unsubscribing from all emails

Use the [local email setup](#verify-a-new-member-email-address) and the [separate Portal build](#confirm-an-email-change-after-editing-a-name) in `$portal`. Leave ports 2993 and 2994 free. The [comparison](test/email-unsubscribe.test.ts) uses a free reader, an independent owner and local mailboxes. Keep logs, browser data and mail private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-unsubscribe.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-unsubscribe.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

Changed mode should detect 19 deliberate differences per unchanged visit and 28 per unsubscribe visit. The latter also changes the initial choices and actions, the combined request and returned preferences, the saved switches and actions and the notice close control. All four normal visits should pass on each client.

Compare the 28 sets of captures under `test-results/email-unsubscribe/` by step, action and width. Start with Sunday digest and Comments on. Choose **Unsubscribe from all emails** before opening the verification link. Check the notice, all three switches, **Get help** and the disabled button. Confirm the original link and reopen **Manage**. The unchanged controls should retain the initial choices. See [results and limits](../../migration/remediation/G16a-email-unsubscribe.md).

## Sign out before confirming a new email

Use the [local email setup](#verify-a-new-member-email-address) and the [pinned Portal build](#confirm-an-email-change-after-editing-a-name) in `$portal`. Keep loopback ports 2995 and 2996 free. Run each client in sequence. The [comparison](test/email-pending-signout.test.ts) starts a new publication for every visit. Keep mail, logs and browser data private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-pending-signout.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-pending-signout.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

Changed mode should detect 45 differences per unchanged visit and 52 per signed-out visit, 194 per client. The [original sign-out comparison](../../migration/remediation/G16a-email-pending-signout.md) contributes 17 and 22 respectively. The [entitlement checks](../../migration/remediation/G16a-email-entitlements.md) add 28 and 30. Each normal run should pass all four visits.

The same browser reads `GET /members/api/entitlements` before requesting the address, while the notice is visible, after it disappears, after sign-out when applicable and after confirmation. The independent owner repeats each read. Expect an empty 204 for a guest or staff-only browser. For the subscriber, verify the 200 response against that publication’s public keys. The address changes only on confirmation. The UUID stays fixed, the scope is read-only, the lifetime is five minutes, `paid` is false and the active tier list stays empty. Neither response has a Content-Type header. Changed mode alters the six subscriber observations and guest body lengths in memory. Never print or save a signed response.

Compare the 26 sets of captures under `test-results/email-pending-signout/` by step, action and width. Only signed-out visits have a `guest` frame. The reader should see **Sign in** and **Subscribe** while Admin still lists the original address. After following the verification link in the same browser, reopen **Edit** and **Manage**. Both visits should show the new address with Sunday digest and Comments on. See [results and limits](../../migration/remediation/G16a-email-pending-signout.md) and repeat [sign-out after confirmation](#sign-out-after-confirming-a-new-email) for the shared controls.

## Compare member sign-out across browsers

Use the [local email setup](#verify-a-new-member-email-address) and [pinned Portal build](#confirm-an-email-change-after-editing-a-name) in `$portal`. Leave loopback ports 2997 and 2998 free. The [comparison](test/member-signout.test.ts) starts a fresh publication for each sign-out choice. Keep all mail, credentials, links, signed responses, captures and logs private.

Run these commands in PowerShell from the workspace root. The three direct requests need no Portal bundle. Repeat the Account Home control with both builds of Portal 2.72.0.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    $filter = @()
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
      $filter = @("-t", "portal")
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/member-signout.test.ts @filter --mode changed --reporter=verbose
    pnpm parity test/member-signout.test.ts @filter --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

Two separate Chrome contexts sign in by local mail as the same subscriber. A third reader has a different account. The owner signs in only to Admin. The second browser visits the warm article before the comparison makes a profile, identity or entitlement request there. Only **all** should sign that browser out. Signing back in on the first browser should leave the second browser in its previous state.

Changed mode should catch 82 differences each for **default** and **single**, 72 for **all** and 84 for **portal**. Expect all four restored visits to pass, plus the separate pinned Portal visit. Pair the 1280 × 720 captures under `test-results/member-signout/` by choice, step and browser. See the [expected states and review](../../migration/remediation/G16a-browser-signout.md). Repeat the [pending confirmation](#sign-out-before-confirming-a-new-email) and [complimentary tier](#compare-paid-tiers-and-access) controls separately.

## Confirm an email change in two browsers

Use the [local email setup](#verify-a-new-member-email-address) and [source-built Portal](#confirm-an-email-change-after-editing-a-name) in `$portal`. Leave ports 3011 and 3012 free. The [comparison](test/email-browsers.test.ts) signs in the same free subscriber twice using separate local mail links. A different subscriber and the staff-only owner have their own browser contexts. Keep links, credentials, signed responses, logs and screenshots private.

Run in PowerShell from the workspace root. Each visit starts a clean publication.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-browsers.test.ts --mode changed --reporter=verbose
    pnpm parity test/email-browsers.test.ts --reporter=verbose
    if ($LASTEXITCODE) { throw "Check the restored visits on $site" }
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

Changed mode should detect 130 differences for **stay**, 127 for **portal** and 112 for **all**. The restored visits should pass. Confirm the original link in the requesting browser. The second browser should see the new address after **stay** and **portal**. After **all** it should still see the guest preview. Compare the 1280 × 720 captures in `test-results/email-browsers/` by choice, step and browser. See [outcomes and review](../../migration/remediation/G16a-email-browsers.md) and rerun [sign-out across browsers](#compare-member-sign-out-across-browsers) and [single-browser confirmation](#sign-out-before-confirming-a-new-email).

## Compare expiry of an unused email-change link

Use the [local publication setup](#verify-a-new-member-email-address) and [source-built Portal](#confirm-an-email-change-after-editing-a-name) in `$portal`. Leave ports 3013 and 3014 free. Run from the workspace root after `pnpm build`. Keep the local mailbox, links, credentials, signed responses, screenshots and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-expiry.test.ts --mode changed --reporter=verbose
    if (!$LASTEXITCODE) { throw "Expected deliberate differences on $site" }
    pnpm parity test/email-expiry.test.ts --reporter=verbose
    if ($LASTEXITCODE) { throw "Check the two restored visits on $site" }
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

The [comparison](test/email-expiry.test.ts) uses separate publications for immediate confirmation and a first visit after 25 hours. Only the disposable server clocks change. The signed-in subscriber follows the original link from the isolated inbox. Expect 37 deliberate differences for **fresh** and 74 for **expired**, then two passes per client in ordinary mode. Compare all 21 views at 1280 × 720 under `test-results/email-expiry/` by visit and step.

After expiry, look for **Could not update email! Invalid link.** on the homepage and the original address on Account Home. Request the same new address again. The new message should lead to **Success! Your email is updated.** and the updated address. See the [results and cleanup limit](../../migration/remediation/G16a-email-expiry.md). Repeat the [two-browser comparison](#confirm-an-email-change-in-two-browsers) separately.

## Compare first entry of an expired sign-in code

Use the [sign-out setup](#sign-out-after-confirming-a-new-email) and [source-built Portal](#confirm-an-email-change-after-editing-a-name) in `$portal`. Keep ports 2985 and 2986 free. Run from the workspace root after `pnpm build`. Keep local messages, codes, links, credentials, signed responses, screenshots and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-signout.test.ts -t '(expiry|code) at' --mode changed --reporter=verbose
    if (!$LASTEXITCODE) { throw "Expected deliberate differences on $site" }
    pnpm parity test/email-signout.test.ts -t '(expiry|code) at' --reporter=verbose
    if ($LASTEXITCODE) { throw "Check sign-in and recovery on $site" }
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

The [comparison](test/email-signout.test.ts) confirms a new address, signs out and opens Account Home. The **code** visit enters the subscriber’s own code immediately. The **expiry** visit advances only the disposable server clock by 25 hours before first entry. The warning should offer **Click here to retry**. Use the new message to sign in and check the address and choices again.

At each width, expect 14 deliberate differences for **code** and 28 for **expiry**, then two restored passes. Pair the seven views in `test-results/email-code/` and ten in `test-results/email-code-expiry/` per width and client. See [outcomes and limits](../../migration/remediation/G16a-code-expiry.md) and retain the separate [email-change expiry checks](#compare-expiry-of-an-unused-email-change-link).

## Compare Account Home with disabled email

Use the [Portal build](#confirm-an-email-change-after-editing-a-name) in `$portal`, run `pnpm build` from the workspace root and leave ports 3015–3018 and 3021–3032 free. Run the two Ghost clients separately because they share fixture ports. Use only the disposable publications and their local mailboxes. Keep credentials, messages, links, signed responses, screenshots and logs private.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($site in "ghost", "pin", "worker") {
    $env:PARITY_WORKER = if ($site -eq "worker") { "1" } else { "0" }
    if ($site -eq "pin") {
      $env:PARITY_PORTAL_BUNDLE = (Resolve-Path "$portal/clients/portal/umd/portal.min.js").Path
    } else {
      Remove-Item Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
    }
    pnpm parity test/email-disabled.test.ts --mode changed --reporter=verbose
    if (!$LASTEXITCODE) { throw "Expected deliberate differences on $site" }
    pnpm parity test/email-disabled.test.ts --reporter=verbose
    if ($LASTEXITCODE) { throw "Check the restored visits on $site" }
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_PORTAL_BUNDLE -ErrorAction SilentlyContinue
}
```

The [comparison](test/email-disabled.test.ts) selects Sunday digest alone. In the disabled visits the fixture changes only the subscriber’s existing email flag. At 1280 and 390 pixels, check **Emails → Manage → Back** and reopen Account Home. Ordinary email opens preferences. Disabled email opens an explanation. In the separate single-newsletter case with comments off, check that the newsletter switch stays on alongside the warning at both widths. These [five visits](../../migration/remediation/G16a-email-disabled.md) make no member writes after setup.

### Restore email delivery

The same commands include two more visits with no mail provider or provider suppression record. To repeat just these visits, add `-t 'restore-'` to each parity command. Choose **Re-enable emails** on the explanation. Expect one bodyless `DELETE /members/api/member/suppression/`, an empty 204 and a fresh account read. **Email preferences** should show a success notice, Sunday digest and Comments on, and the default newsletter off. Dismiss the notice on desktop and wait for it to disappear on mobile. Check the ordinary Emails row after Back and after a fresh visit. Verify both APIs, inboxes, reader identity and separate owner access.

For the seven visits above, expect 17 deliberate differences per ordinary or disabled visit, two in the single-newsletter case and 30 per restoration. That gives 130 differences and 30 views per client. The [results and limits](../../migration/remediation/G16a-email-restore.md) cover the local delivery flag. These visits do not send a newsletter.

### Restore delivery with one newsletter

The [same commands](#compare-account-home-with-disabled-email) include four more visits. To isolate them, add `-t 'single-(back|enable)-'` to both parity commands. Start each visit with one newsletter and comments off. Sign up a free subscriber and set only the local disabled flag. Leave the provider unconfigured and its suppression list empty.

At 1280 and 390 pixels open **Emails → Manage**. On one visit choose **Back**. The warning should remain without a profile refresh or write. On another choose **Re-enable emails**. The comparison holds the profile request briefly to check the success notice on **Emails disabled** after the 204. When the profile returns, expect the same notice on Account Home. Dismiss it on desktop and let it disappear on mobile. Check the switch on hover and reopen the account. The warning and **Manage** should be gone. **Subscribed** and **Not receiving emails?** should remain. Verify both APIs, identities, inboxes and the stored comment preference.

Expect 24 altered results per Back visit and 37 per restoration. Pair the 18 views per client in `test-results/email-disabled/` by action, step and width. The Worker also checks that changing readers on focus transfers neither the action nor the notice. See [results and limits](../../migration/remediation/G16a-single-restore.md).

### Change the sole subscription while delivery is disabled

Use the [delivery commands](#compare-account-home-with-disabled-email). To run just these four visits, add `-t 'single-(rejoin|unselected)-'` to both commands. Each visit starts with a fresh subscriber, one newsletter and comments off. Set only the local disabled flag after signup. Leave the provider unconfigured and the provider suppression list empty.

At both widths click **Email newsletter** and reopen Account Home. The switch should be off, help absent and the warning still present. Continue on separate publications.

- In `single-rejoin`, press Enter at 1280 pixels or Space at 390. The switch should retain visible keyboard focus. Help should reappear with no save notice. Compare the PUT with that publication’s keyed Content newsletter record. Delivery should stay disabled.
- In `single-unselected`, open **Manage** and choose **Re-enable emails**. Verify the confirmation during refresh and on Account Home. The switch should stay off after the warning disappears. Check both APIs and reopen the account.

Expect 41 altered results per keyboard visit and 56 per restoration. Compare the 24 views per client in `test-results/email-disabled/` by step, action and width. See [results and limits](../../migration/remediation/G16a-single-consent.md).

### Retry a refused newsletter change

Use the [delivery commands](#compare-account-home-with-disabled-email). Add `-t 'single-retry-'` to isolate both widths. The fixture intercepts the first opt-out PUT in the browser with a local 500. The retry reaches the disposable publication. Keep one newsletter, comments off and delivery disabled.

1. On Account Home press Enter at 1280 pixels or Space at 390 on **Email newsletter**. Expect **Failed to update newsletter settings** with a close button. The selected row keeps keyboard focus. Check **Subscribed**, **Not receiving emails?**, the delivery warning and **Manage**.
2. Close the error on desktop. On mobile wait for it to disappear and check that the switch retains keyboard focus. Verify both APIs, the reader and owner sessions and both inboxes before retrying.
3. Activate the switch again with the same key. Expect one successful opt-out and no success notice. Reopen Account Home. The switch should stay off, help should be absent and delivery should still be disabled.

Pair the five views per width and client in `test-results/email-disabled/` by step and viewport. Expect 42 deliberately altered results per retry visit. The Worker also checks that a focus refresh cannot transfer the error to a different reader. See [results and limits](../../migration/remediation/G16a-single-retry.md).

### Retry a refused request to re-enable emails

Use the [delivery commands](#compare-account-home-with-disabled-email). Add `-t 'single-recovery-'` for the two new visits. Use one newsletter, comments off, a free subscriber and only the local disabled flag. Leave the provider unconfigured and its suppression list empty.

1. Choose **Emails → Manage → Re-enable emails**. The browser returns a local 500 for the first DELETE. Expect **Your email has failed to resubscribe, please try again** on Account Home. The newsletter stays selected with help, the warning and **Manage** visible.
2. Close the error at 1280 pixels. At 390 pixels let it disappear. No control should take focus and no profile read or retry should follow dismissal.
3. Open **Manage** and choose **Re-enable emails** again. Expect one DELETE at the local publication, a 204 and a fresh profile read. Check the success notice, dismiss it and reopen the account. The warning and **Manage** should disappear. Verify the unchanged selection, help, comment preference, identities and inboxes against both APIs.

Match eight views per width and client by step in `test-results/email-disabled/`. Expect 58 altered observations per visit. The Worker also checks the delivery error when the signed-in reader changes. See [results and limits](../../migration/remediation/G16a-restore-retry.md).

### Reopen after a failed profile refresh

Use the [delivery commands](#compare-account-home-with-disabled-email) with `-t 'single-refresh-'` for these three visits. Start with the same single newsletter, comments off and a free subscriber with delivery disabled. Leave the provider unconfigured and its suppression list empty.

1. Open **Emails → Manage** and choose **Re-enable emails**. Let the local DELETE return 204. When the confirmation appears, intercept the following profile GET with a 500. Expect the confirmation to stay on **Emails disabled**. A spinner replaces the action label. **Back** and **Close popup** are enabled, though the notice covers them on the phone.
2. Close the confirmation at 1280 pixels or wait for it to disappear at 390. The explanation stays open and **Re-enable emails** becomes available again. Focus stays on the document. Verify that delivery is already enabled in the member and Admin APIs.
3. Open the account in a fresh page in the same session. Expect one profile read, no second write, no warning and no **Manage**. Only the source-built Portal also reads the custom field directory on startup. Check the selected newsletter, help, comment preference, identities and both inboxes again.

In the extra desktop visit, click **Back** while the confirmation is visible. Account Home should retain the confirmation and the earlier warning. Dismiss the notice, verify the saved status through both APIs and repeat step 3.

Pair the five captures per ordinary visit and six for Back in `test-results/email-disabled/`. Expect 48 deliberate differences at each width and 49 for Back. See [results and limits](../../migration/remediation/G16a-restore-refresh.md).

### Lose the connection after restoring delivery

Use the [delivery commands](#compare-account-home-with-disabled-email) with `-t 'single-network-'` for these two visits. Use one newsletter with comments off and a free subscriber. Set only the local disabled flag. Leave the provider unconfigured and its suppression list empty.

1. Open **Emails → Manage** and choose **Re-enable emails**. Let the local DELETE return 204. When the confirmation appears, the browser resets the connection for the next profile GET before it receives any response.
2. Expect an automatic return to Account Home with the confirmation, the previous warning, **Manage**, the selected newsletter and help. Focus should remain on the document. Click **Close notification** at 1280 pixels or wait for dismissal at 390. Verify that the warning remains while the member and Admin APIs already show delivery enabled.
3. Reopen the account in a fresh document. Check that the warning and **Manage** disappear without another write. Verify the reader, owner, newsletter, comment preference and both inboxes again.

Pair five views per width and client in `test-results/email-disabled/`. Expect 51 deliberate differences per visit. Across the full file each Ghost client should detect 893 changes and pass 24 visits. The Worker should detect 900 and pass 28 including all four reader changes. See [results and limits](../../migration/remediation/G16a-restore-network.md).

### Open help from the single newsletter

Use the same [three clients](#compare-account-home-with-disabled-email) with ports 3019–3020 free. Substitute `test/newsletter-help.test.ts -t 'Single newsletter help'` for `test/email-disabled.test.ts` in both commands. Each visit uses a separate publication with comments off, one newsletter and a free subscriber. Two visits keep ordinary delivery. The others set the local disabled flag after signup.

At each width, find **Not receiving emails?** under **Subscribed**. Only disabled delivery adds the warning and **Manage**. Click the shortcut, check the address in help and choose **Back**. Tab from the newsletter switch to the shortcut and repeat with Enter on desktop or Space on the phone. Back should return to Account Home both times. Reopen the account and check that nothing changed in either API or inbox.

The [original shortcut comparison](../../migration/remediation/G16a-newsletter-help.md) now follows a direct visit on each publication.

### Open newsletter help directly

Use the [single newsletter setup](#open-help-from-the-single-newsletter) above. Run both modes of [the help comparison](test/newsletter-help.test.ts) on packaged Ghost, source-built Portal and the local Worker in turn. Leave the delivery provider unset. Keep the local inboxes, signed responses, logs and captures private.

1. In a fresh document, open `/#/portal/account/newsletters/help`. Check the fragment and the subscriber address. Compare the contact and mail provider instructions with the configured sender. Verify the support text and link destination without activating the link.
2. Expect **Close popup** without **Back**. At 390 pixels Ghost leaves initial focus on Source. Tab to the first control inside help. On desktop and on the Worker, Tab once from the popup itself. Follow **Close popup → account settings area → support address**. Reverse with Shift+Tab and press Enter on **Close popup**.
3. Check that the fragment clears. Load Account Home in a fresh document. Follow the shortcut by pointer and keyboard. Check the same text, the account fragment and **Back**. Verify no writes, unchanged delivery and preferences, both APIs, the signed member, the separate owner and both inboxes.

At 1280 pixels the heading spans a 504-pixel column on one line, with support in view. At 390 pixels the heading spans a 334-pixel column on two lines. Support starts below the fold and must come fully into view when focused.

Sample initial focus before waiting for the popup entrance. On Ghost, the [visibility check](portal-fixture.ts) waits for the popup’s own animation to finish. It then measures the support link once, before Tab or a screenshot. Both modes require one visible, measurable link. Compare all four edges with the top-level viewport. Changed mode inverts the measured fit. See the [measurements and controlled replay](../../migration/remediation/G16a-support-visibility.md#measurements).

Run `pnpm parity test/fixtures/help-support.test.ts --reporter=verbose` in installed Chrome for the [isolated checks](test/fixtures/help-support.test.ts). A translated link must settle exactly on the bottom edge without scrolling. A permanent one-pixel overhang on any edge must fail the fit check. A missing, hidden, transparent or zero-width link cannot count as below the fold.

Expect 67 deliberate differences per visit and four restored passes per client. Match 36 captures per client in `test-results/newsletter-help/` by step, delivery state and width. See [direct help results and limits](../../migration/remediation/G16a-direct-help.md).

### Open disabled email help directly

Use the [three-client commands](#compare-account-home-with-disabled-email), replacing `test/email-disabled.test.ts` with `test/newsletter-help.test.ts -t 'Disabled email help'` in both runs. Leave ports 3033–3034 free. Run packaged Ghost, source-built Portal and the built Worker in turn. Give each visit its own publication with a free subscriber, one newsletter, comments off, local mail and no configured delivery provider or provider record. Set the local disabled flag only for the disabled visits.

1. Open `/#/portal/account/newsletters/disabled` in a fresh document. Check the fragment, the explanation of spam complaints and permanent bounces and the destination of **Need more help? Contact support**. Leave the link unopened.
2. There is no **Back**, **Close popup** or restoration button. Tab to the first action inside help. On the phone, Ghost starts outside the popup. Tab from support to **Powered by Ghost**, then Shift+Tab back. The phone credit starts below the fold when support has focus. Check that the two outlines have room when focus moves.
3. Press Escape. On desktop, expect the fragment to clear. Open the link again and click the backdrop for a second dismissal. At 390 pixels, Ghost stays on help with support focused. The Worker dismisses its native dialog. Keep [that difference](../../migration/remediation/G16a-disabled-help.md#phone-dismissal) open.
4. Open Account Home in a fresh document. Expect **Subscribed** and **Not receiving emails?** in both states. Only disabled delivery shows the warning and **Manage**. Check both APIs, the signed reader, the independent owner, both inboxes and absence of writes.

Expect 40 altered observations per desktop visit and 39 per phone visit, then four restored passes per client. Pair the private `*-why-*` captures in `test-results/newsletter-help/` by step, state and width. The two Ghost clients also capture the phone state after Escape. To run [both help comparisons](test/newsletter-help.test.ts), omit the name filter and leave both port pairs free. See [results and limits](../../migration/remediation/G16a-disabled-help.md).

## Moderate a reported answer in Admin

Use the [local setup and client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2913 and 2914 free. The [comparison](test/reported-answer.test.ts) uses two free subscribers under All members, an owner and a local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/reported-answer.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/reported-answer.test.ts --mode changed --reporter=verbose
    pnpm parity test/reported-answer.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

As the questioner, report the linked direct answer. As the owner, open that answer’s **Comment actions** menu. Choose **Disable commenting**, check **Hide all previous comments** and cancel. Return to the ellipsis by keyboard, press **Enter**, **ArrowDown** twice and **Enter**. The checkbox should have focus and be clear. Tab through Cancel to **Disable comments** and press **Enter**. Reopen the article as both subscribers. Choose **Enable commenting** on the same row and repeat the visits.

The changed runs substitute the question ID for the answer ID in a copy of the observed reason. Expect **Suspension reason** failures at both widths. The normal runs should pass. Compare the captures under `test-results/reported-answer/` with the [paired results](../../migration/remediation/G15d-reported-answer.md). The report button is covered by the [report comparison](#open-a-report-in-admin-comments). Use the [thread comparison](#open-a-reply-thread-in-admin-comments) for the reply count.

## Open a report in Admin Comments

Follow the [local setup and client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2915 and 2916 free. The [report comparison](test/report-details.test.ts) shares the [reported answer fixture](discussion-fixture.ts) with the suspension check. Both free subscribers can still comment. The publication uses All members and a local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/report-details.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/report-details.test.ts --mode changed --reporter=verbose
    pnpm parity test/report-details.test.ts test/reported-answer.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Report the answer once as the questioner. As the owner, hover over the question’s gray flag and click it. No dialog should open. Click the answer’s red flag and read the author, article title, links, reporter and times. Choose **OK**. From the answer’s **Comment actions**, press **Shift+Tab** and **Enter**. Tab from OK through the two links and back to OK. Dismiss with **Escape**. Reopen by pointer and click outside. The report, public discussion and both subscribers’ controls should remain unchanged.

Changed mode substitutes the answer author’s ID for the observed reporter’s ID in the comparison only. With two successful empty local location replies, expect **Reporter identity** failures at 1280 and 390 and passing restored runs. When both lookups are refused, Ghost stops earlier at the unchanged reporter location assertion. Use the [isolated lookup comparison](../../migration/remediation/G02e-report-location.md#reproduce) to distinguish these outcomes. Inspect `test-results/report-details/` against the [paired results and limits](../../migration/remediation/G15d-report-details.md).

## Open a reply thread in Admin Comments

Follow the [client build and local setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2917 and 2918 free. The [thread check](test/admin-thread.test.ts) uses the [same public discussion](discussion-fixture.ts) as the report check, two free subscribers with commenting enabled under All members, and local mail only.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/admin-thread.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/admin-thread.test.ts --mode changed --reporter=verbose
    pnpm parity test/admin-thread.test.ts test/report-details.test.ts test/reported-answer.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Report the answer once as the questioner. As the owner, click the zero beside “Thank you.”, then the one beside the answer. Read the post, the question snippet, both links and the response. Choose **Close**. Focus the red flag, press **Shift+Tab** then **Enter**, and press **Escape**. Reopen by pointer and click outside. Press **Back**. The panel should remain closed. Check the flag in the main list and reopen the article as both readers.

Changed mode substitutes the question ID for the answer ID in a copy of the response’s reply target. Expect **Direct reply target** failures at both widths. The restored runs should pass. Compare `test-results/admin-thread/` with the [paired results](../../migration/remediation/G15d-admin-thread.md).

## Follow reply context in Admin Comments

Follow the [local setup and client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2919 and 2920 free. The [comparison](test/admin-context.test.ts) uses the [reported answer](discussion-fixture.ts) from the [reply count check](#open-a-reply-thread-in-admin-comments). Both free subscribers can comment under All members. Keep mail local.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/admin-context.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/admin-context.test.ts --mode changed --reporter=verbose
    pnpm parity test/admin-context.test.ts test/admin-thread.test.ts test/report-details.test.ts test/reported-answer.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

As owner, follow **Which pier?** above the reported answer. The panel shows the question and the answer. Choose **Close**. Starting at **Hide** on the same answer, press **Shift+Tab** past both article links to the question. Press **Enter**, then **Back**. Repeat from **Thank you.** using the one-line answer snippet. This time one **Shift+Tab** from **Hide** reaches the link. Check the article, the selected answer and its one response. Verify the report flag in the list and revisit the discussion as both readers.

Changed mode swaps the observed selection with the other message ID in a copy of each result. Expect **Selected question** and **Selected answer** failures at both widths. Restored runs should pass. Compare `test-results/admin-context/` with the [paired results](../../migration/remediation/G15d-admin-context.md).

## Navigate inside the thread panel

Use the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2921 and 2922 free. The [panel comparison](test/admin-panel.test.ts) uses the same [reported answer](discussion-fixture.ts) as the [main list comparison](#follow-reply-context-in-admin-comments). Use All members and local mail.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/admin-panel.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/admin-panel.test.ts --mode changed --reporter=verbose
    pnpm parity test/admin-panel.test.ts test/admin-context.test.ts test/admin-thread.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

As the owner, follow **Which pier?** above the reported answer in the main list. Inside the panel select the answer’s reply count. Check for **Thank you.** and follow **Which pier?** above the selected answer. Press **Back** three times to see the answer, the question and the list in order.

Open the question again with **Enter**. From **Close** press **Tab** seven times to reach the answer’s reply count. Press **Enter**, then **Tab** twice to reach the question link. Press **Enter**, **Escape**, then **Back**. The answer should reopen with **Close** focused. Choose **Close** and check the flag and both subscribers’ discussion controls.

Changed mode substitutes the current thread’s address for each observed destination. Expect **Answer link** and **Question link** failures at both widths. Restored runs should pass. Compare `test-results/admin-panel/` with the [paired results](../../migration/remediation/G15d-admin-panel.md).

## Open an Admin reply on Source

Follow the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2923 and 2924 free. The [comparison](test/view-on-post.test.ts) uses the [reported answer](discussion-fixture.ts) under All members, two free subscribers, local mail and an owner signed in only to Admin.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/view-on-post.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/view-on-post.test.ts --mode changed --reporter=verbose
    pnpm parity test/view-on-post.test.ts --reporter=verbose
    pnpm parity test/admin-panel.test.ts --mode changed --reporter=verbose
    pnpm parity test/admin-panel.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Choose the reply count beside the reported answer. From **Close**, press **Tab** six times to reach **Comment actions**. Press **Enter** twice. Check the new article tab, the address ending in `#ghost-comments-{answer-id}` and the temporary highlight over the two links. Check the signup prompt and the author’s text after the highlight fades. Open the reply’s menu without choosing a command.

Close the tab. Focus should return to the same button. Press **Tab** twice and repeat for **Thank you.** Check its own ID and highlight. Repeat both trips by pointer. Visit the answer link as a guest and check that no staff menu appears.

Changed mode swaps the two observed fragments without changing navigation. Expect eight **fragment at** failures across both widths. The [panel comparison](#navigate-inside-the-thread-panel) should still detect four changed links. Run both checks again without changed mode. See [paired results and limits](../../migration/remediation/G15d-view-on-post.md) and the captures under `test-results/view-on-post/`.

## Hide and restore a reply on Source

Use the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and ports 2925 and 2926 free. The [browser comparison](test/source-moderation.test.ts) uses the same [reported answer](discussion-fixture.ts) as [View on post](#open-an-admin-reply-on-source). The owner has no reader session. Mail stays local.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/source-moderation.test.ts -t "Hide and restore" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t "Hide and restore" --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t "Hide and restore" --reporter=verbose
    pnpm parity test/view-on-post.test.ts --mode changed --reporter=verbose
    pnpm parity test/view-on-post.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

From the Admin answer panel, run the same sequence twice on separate articles. Choose **View on post** beside “Thank you.” for the [last reply](../../migration/remediation/G15d-source-moderation.md). Choose it beside the two links for the [reported answer](../../migration/remediation/G15d-answer-moderation.md). Wait for the highlight to clear. On the selected message choose **Hide comment**, check **Hidden for members** and choose **Show comment** in the same tab. The count falls from three to two and returns to three. Only the selected message dims.

Revisit as a guest and both subscribers at every stage. Hiding the last reply leaves the linked answer visible. Hiding the answer leaves a placeholder above “Thank you.” The surviving response’s snippet reads `[removed]`. Check the original links and report again after Show.

Changed mode substitutes three for the owner’s hidden count. Expect four **Owner count** failures across the two cases and eight **fragment at** failures in the preceding comparison. Both restored runs should pass. Compare captures under `test-results/source-moderation/` and `test-results/answer-moderation/` by role, state and width.

## Return to Admin from a Source reply

Use the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2927 and 2928 free. The [comparison](test/view-in-admin.test.ts) uses the [same reported answer](discussion-fixture.ts), two free subscribers, a staff-only owner and a local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/view-in-admin.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/view-in-admin.test.ts --mode changed --reporter=verbose
    pnpm parity test/view-in-admin.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

In the answer panel choose **View on post** beside the two links. Once the highlight clears, open that message’s menu and follow **View in admin**. Check the new tab for one answer with a report and one reply. Choose **Show all comments**, then use browser Back. The same answer should return without a third list request. Repeat on “Thank you.” and check for zero reports and replies. Use a pointer at 1280 pixels and Enter on the Source link and Show all comments at 390 pixels.

Changed mode substitutes the other reply’s ID in each observation. Expect four **selected ID** failures, then a pass on each restored run. Compare the captures under `test-results/view-in-admin/` by message, stage and width. See [results and limits](../../migration/remediation/G15d-view-in-admin.md).

## Open a hidden reply in Admin

Use the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2929 and 2930 free. The [two cases](test/source-moderation.test.ts) use separate publications with the same reported answer, local mail and an owner signed in only as staff.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/source-moderation.test.ts -t "View in admin" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t "View in admin" --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t "View in admin" --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

[Hide the answer or its response](#hide-and-restore-a-reply-on-source). Before restoring it, choose **View in admin** on the hidden reply. Check the dimmed message, full-strength Hidden badge, Show button, parent link and counts. Choose **Show all comments** and use Back. Close the new tab and restore the reply in the original article. Compare the reader views, report and permissions at each stage.

Changed mode substitutes the published count and the other reply’s ID in the observations. Expect four **Owner count** and four **selected ID** failures per site. Compare the menu, selection, full list and Back captures by width and reply in `test-results/hidden-in-admin/`. See the [shared selection checks](admin-selection.ts) and [results](../../migration/remediation/G15d-hidden-in-admin.md).

## Open the hidden answer thread

Follow the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2931 and 2932 free. The [comparison](test/source-moderation.test.ts) uses a fresh public discussion for each width, two free subscribers, a staff owner and local mail.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/source-moderation.test.ts -t "hidden answer thread" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t "hidden answer thread" --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t "hidden answer thread" --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

After [opening the hidden answer in Admin](#open-a-hidden-reply-in-admin), follow its reply count. Check the dimmed answer, its question link and the visible response. Close the panel by button at 1280 pixels and by Escape at 390 pixels. Use Back, close the tab and restore the answer in the original article.

Changed mode substitutes the published response’s measured opacity for the hidden answer’s, the other reply’s ID for the selection and the published count for the owner’s reduced count. Expect two failures each for **Hidden thread body**, **selected ID** and **Owner count** per site. Compare the menu, selection, thread, closed panel and Back captures by width in `test-results/hidden-thread/`. See the [results and limits](../../migration/remediation/G15d-hidden-thread.md).

## Restore a hidden answer from the Admin thread

Follow the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2933 and 2934 free. The [browser case](test/source-moderation.test.ts) uses a fresh discussion per width, two free subscribers, a staff-only owner and loopback mail.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Restore a hidden answer from the Admin thread"
pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

After [opening the hidden answer’s thread](#open-the-hidden-answer-thread), choose **Show** on the answer. Check focus, the three refreshed reads, the answer and its response. Close the panel, use Back and compare the selected row with the original report. Check the fresh reader views before returning to the open article. Compare the count, moderation menu and reply after reload.

The final reload simulates a 500 response for the first staff discussion page after a successful role lookup. The owner should still see the three published messages and their menus. Changed mode repeats the three substitutions from the hidden thread case and substitutes the count from the open article for the count after reload. Expect four **Owner count** failures, two **selected ID** failures and two **Hidden thread body** failures per site. Compare matching states in `test-results/restore-thread/`. See the [paired results and limits](../../migration/remediation/G15d-restore-thread.md).

## Revisit a hidden Source answer

Follow the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2935 and 2936 free. The [comparison](test/source-moderation.test.ts) uses the [reported answer](#restore-a-hidden-answer-from-the-admin-thread) on a fresh public article per width. Use the staff-only owner, two free subscribers and local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Revisit a hidden Source answer"
pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

After hiding the answer on Source, open the plain article as staff. Check both links. Reload with a simulated 500 on the staff discussion read. The answer body should disappear while the owner keeps the menu. Reload the original answer link without the simulation. The unavailable notice should appear above the discussion. Use **View in admin** from that answer and restore it in the thread.

Changed mode should fail nine comparisons per width. It flips the notice and swaps the visible text for each of the three visits. It also changes the count after hiding, the selected ID and the hidden thread body’s opacity. Vitest can group identical failures across widths. Compare matching names under `test-results/revisit-answer/` and see the [paired results and limits](../../migration/remediation/G15d-revisit-answer.md).

## Show a hidden answer from its reloaded Source link

Use the [local build and client setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2937 and 2938 free. The [comparison](test/source-moderation.test.ts) uses the same reported answer and published response as [the staff visit](#revisit-a-hidden-source-answer). Sign in as the owner only in Admin. Use the loopback mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Show a hidden answer from its reloaded Source link"
pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Hide the answer on Source and reload its link. Open the menu on the row with **Hidden for members** and no answer text. Choose **Show comment** there. Check the two links and the notice before reloading again. Compare the mark during reload and the settled discussion. Match captures under `test-results/show-answer/` by viewer, stage and width.

Changed mode flips the count after Hide, the notice and text on the hidden link, then the notice and highlight both after Show and on reload. Expect seven failures per width. Vitest can group identical failures. See the [paired results and limits](../../migration/remediation/G15d-show-answer.md).

## Compare discussion sorting

Use the [local setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and leave ports 2810 and 2811 free. The [sorting comparison](test/comment-sorting.test.ts) publishes a fresh public article per width under All members. Two named subscribers use the loopback mailbox. The second replies to the first question, likes the middle question and dislikes the newest.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/comment-sorting.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/comment-sorting.test.ts --mode changed --reporter=verbose
    pnpm parity test/comment-sorting.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They subtract 32px from a copy of the measured **Gap from composer to first question with sorting**. Each restored run checks the closed and open menu, keyboard and pointer actions, requests, response IDs, displayed order, retained drafts and reload. During each selection the comparison pauses the real list request to check the pending state. A Worker-only check also refuses the first of two queued reads. Compare the `ghost` and `worker` captures under ignored `packages/parity/test-results/comment-sorting/` by action and width. See the [paired results and limits](../../migration/remediation/G15d-comment-sorting.md).

## Compare discussion prompts

Use the [discussion prerequisites](#compare-post-discussion-and-moderation) and free ports 2804 and 2805. The [comparison](test/discussion-prompts.test.ts) serves Comments UI 1.6.0 and Portal 2.72.0 locally on Ghost. Each publication has one guest, one free subscriber, a public article and a related post. Only the fixture mailbox receives a sign-in link. Leave payment providers disconnected.

```powershell
node reference/checkout.mjs
pnpm build
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/discussion-prompts.test.ts --mode changed --reporter=verbose
    pnpm parity test/discussion-prompts.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Only changed runs should fail. They substitute signup for a copy of the free reader’s upgrade destination at **paid-free-empty-1280 Portal destination**. The restored runs check both commenting policies before and after the subscriber posts once. Compare the focused controls and destinations at 1280 × 800 and 390 × 844 under ignored `packages/parity/test-results/discussion-prompts/`. Match the viewer, policy, count, width and action in each filename. The [results](../../migration/remediation/G15d-discussion-prompts.md) distinguish discussion placement from saved row height and Portal navigation.

## Compare a first reply

Follow the [discussion setup and pinned build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` available and leave ports 2812 and 2813 free. The [first reply comparison](test/first-reply.test.ts) creates four public articles under All members. A named subscriber asks one question per article. A second subscriber replies using the button or Ctrl+Enter at each width. Both readers sign in with the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/first-reply.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/first-reply.test.ts --mode changed --reporter=verbose
    pnpm parity test/first-reply.test.ts --reporter=verbose
    pnpm parity test/comment-sorting.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They invert the observed empty submit state at **An empty reply has an inactive submit button**. The restored comparison checks entry focus, cancellation, a paused POST, saved HTML, reply placement, temporary highlighting and both subscribers’ views after reload. Pair `ghost` and `worker` images by state and width under ignored `packages/parity/test-results/first-reply/`. The [sorting comparison](#compare-discussion-sorting) checks an unsent reply while moving its question. See the [results and limits](../../migration/remediation/G15d-first-reply.md).

## Compare reads after posting a reply

Follow the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2858 and 2859 free. The [comparison](test/reply-reads.test.ts) opens a public Source article with two questions as a second subscriber. The subscriber answers the older question, reopens the reply editor and cancels before reloading.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/reply-reads.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/reply-reads.test.ts --mode changed --reporter=verbose
    pnpm parity test/reply-reads.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only changed runs should fail. They add a second POST to a copy of the recorded requests at **Only the parent’s replies follow the POST**. To run one pair, add the corresponding filter after the test filename in each command.

- With `-t "unchanged|edited"`, the older question starts without replies. In the edited case the author revises the other question after the subscriber opens the article. Check for the revision only in `reload` and `guest`. See [reads after posting](../../migration/remediation/G15d-reply-reads.md).
- With `-t "current|stale"`, the older question already has one answer. In the stale case the browser receives the subscriber’s actual pre-submit list once after the POST. Check for both answers in order in `saved`, `reload` and `guest`. Only the new answer in `saved` should be marked. See [stale reply lists](../../migration/remediation/G15d-stale-replies.md).

Compare the `packaged`, `ghost` and `worker` captures in the ignored `packages/parity/test-results/reply-reads/` by case, stage and width.

## Follow deep replies

Use the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2860–2883 free. The [comparison](test/deep-replies.test.ts) alternates two subscribers on a public Source article under **All members**. The focused discussion has six replies in a chain. The full discussion tests cover editing with a child and editing while another answer to the same question loads.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$test = "test/deep-replies.test.ts"
pnpm parity $test --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity $test --mode changed --reporter=verbose
    pnpm parity $test --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. Expect fourteen failed tests on each site. The 48 altered observations include the same four saved vote assertions in the light and dark runs.

The continuation check substitutes the last visible reply for the first hidden one in a copy of the destination. Expect **Continue at the first hidden reply** once per width. The direct link check substitutes the focused ancestor for reply 5 in the observed highlights. Expect **Mark only the fifth reply** on entry and reload at each width. The guest comparison under All members adds eight failures, the paid-only invitations add twelve and the saved votes add eight. Posting and editing from the focused thread add two each. Editing in the full discussion adds two. Changing the first answer in the two reply lists adds four. Shifting the observed caret before continued typing adds four. The browser follows the real links throughout.

Compare `packaged`, `ghost` and `worker` in the ignored `packages/parity/test-results/deep-replies/` directory. Match the viewport and step. The test centers **Read more replies** before the first click. Browser Back, the parent link and **See full discussion** each have their own landing check. Keep the desktop article first so it has no related reading below the discussion. See [navigation results and limits](../../migration/remediation/G15d-deep-replies.md).

For the [direct link comparison](../../migration/remediation/G15d-direct-reply.md), open the same folder and compare `direct`, `direct-faded`, `reload`, `reload-faded` and `direct-parent`. The subscriber opens the fifth reply in a fresh discussion at each width. Entry and reload should center and briefly mark only that reply. **← Back** should center the earlier message without a mark. To run just this comparison, add `-t 'Open a direct link'` to the commands above. The changed runs then report only the four highlight failures.

### Guest actions in a focused thread

Add `-t 'guest can'` to the commands above to run only the [guest comparison](../../migration/remediation/G15d-guest-actions.md). On separate visits, follow **Read more replies** and choose **Reply**, **Like** or **Dislike** on the final answer. Dismiss with **Escape**, reopen and click the close icon, then reopen and choose **Sign in**. Check the selected answer in the Portal address without submitting the sign-in form. On another visit activate the preceding **Reply** by keyboard while the first prompt is open. The generic inline invitation should omit the return address.

Compare `Reply`, `Like`, `Dislike`, `escape` and `close` in `packages/parity/test-results/guest-actions/` by client and width. Changed runs substitute the thread’s entry address for the selected answer and keep the old selection after the keyboard change. Expect four **sign-in destination** failures per width. The fresh discussion and staff vote checks still use the original data.

### Paid-only actions in a focused thread

Add `-t 'Paid-only actions'` to the [deep reply commands](#follow-deep-replies) for the [two invitation cases](../../migration/remediation/G15d-paid-actions.md). After saving the six answers, select **Paid-members only** for comments. Leave the article public and the payment provider unset. Follow **Read more replies** as a guest and a free member. On separate visits choose **Reply**, **Like** and **Dislike** on the last answer. Dismiss with Escape and the close icon before reopening to check the destination. Stop at sign-in or the empty plans screen.

Compare `Reply`, `Like`, `Dislike`, `escape` and `close` in `packages/parity/test-results/paid-guest-actions/` and `packages/parity/test-results/paid-free-actions/` by client and width. Changed mode substitutes the thread’s entry address for the selected answer on guest sign-in and signup for the free member’s plans screen. Expect three **sign-in destination** and three **upgrade destination** failures at each width. Verify the original discussion and zero votes on fresh reads.

### Saved votes after a policy change

Add `-t 'Saved votes'` to the [deep reply commands](#follow-deep-replies) for the [light and dark cases](../../migration/remediation/G15d-saved-votes.md). Under **All members**, the free subscriber who wrote reply 5 likes reply 6 on one public article and dislikes it on another. The Owner switches comments to **Paid-members only**. At each width, open both articles afresh, follow **Read more replies** and choose **Remove like** or **Remove dislike** twice. Dismiss the invitation with Escape and then the close icon. Check the selected control after reload and compare fresh member and staff reads.

Compare `selected`, `invitation`, `escape` and `close` in `packages/parity/test-results/saved-like-actions/`, `saved-dislike-actions/` and their `-dark-actions` counterparts by width and client. Changed mode adds a DELETE to a copy of the observed requests without issuing it. Expect **Keep the saved like** and **Keep the saved dislike** to fail at each width on each background.

### Answer a deep reply

Add `-t 'Answer the last'` to the [deep reply commands](#follow-deep-replies) for the [focused submission](../../migration/remediation/G15d-focused-reply.md). Under **All members**, open the plain article as the subscriber who wrote reply 5. Follow **Read more replies**, answer reply 6 and check that only a read of the original question’s replies follows the write. Verify all eight messages as the questioner. Open the new answer’s address afresh using its timestamp on desktop or the new continuation link on a phone.

Compare `editor`, `saved`, `direct` and `faded` in `packages/parity/test-results/focused-reply/` by client and width. Changed mode adds a count read to the recorded sequence without sending it. Expect **Read only the question’s replies** to fail at both widths.

### Edit a deep reply

Add `-t 'Edit the fifth'` to the [deep reply commands](#follow-deep-replies) for the [focused edit](../../migration/remediation/G15d-focused-edit.md). Follow **Read more replies** as the author of reply 5, change “The west pier.” to “The east pier.” and save. Check that the editor opens with the caret at the end, reply 6 stays visible and only one PUT occurs. Verify the seven messages as the questioner. Return to the full discussion and follow the same link again to check the saved answer.

Compare `open`, `editor`, `revised`, `saved` and `reopened` under `packages/parity/test-results/focused-edit/` by client and width. Changed mode appends a count read to the recorded sequence. Expect **Edit without reloading the discussion** to fail at both widths. The browser sends no such request.

### Edit an answer in the full discussion

Add `-t 'Edit a visible'` to each of the [deep reply commands](#follow-deep-replies) for the [three-message comparison](../../migration/remediation/G15d-full-edit.md). As the author of the answer to “Which pier?”, open the article without a fragment. Choose **Edit**, replace “The west pier.” with “The east pier.” and save. Verify one PUT, no further discussion requests and the original nesting. The questioner reads the three saved messages separately.

Compare `open`, `editor`, `revised` and `saved` under `packages/parity/test-results/full-edit/` by client and width. Changed mode adds a count request to the observed sequence only. Expect **Edit without reloading the discussion** to fail at each width.

### Edit while a reply list loads

Add `-t 'Edit an answer with a'` to the [deep reply commands](#follow-deep-replies) for the [two response orders](../../migration/remediation/G15d-reply-edit.md). Use ports 2880 and 2881. Post “Board at eight.” under the same question as “The west pier.” Hold the resulting list after reading it. Change the first answer to “The east pier.” either before releasing the list or after the new answer’s highlight fades.

Compare `pending`, `editing`, `put`, `list` and `reload` by client and width under `packages/parity/test-results/reply-edit-pending/` and `reply-edit-settled/`. The list capture precedes editing in the settled case. The questioner reads the saved discussion independently at each response. Changed mode alters the observed first answer after the list arrives. Expect four **First answer after** failures per site.

With the Worker selected, use `-t 'A refresh cannot'` on ports 2882 and 2883 to check sorting while the list is pending. A new draft must survive delivery of the old list. This regression uses the real posted reply and leaves the new draft unsent.

### Keep typing when replies arrive

Add `-t 'Keep typing'` to the [deep reply commands](#follow-deep-replies). Reuse ports 2880 and 2881 after the other edit cases finish. In [the same conversation](#edit-while-a-reply-list-loads), type “The east pier.” in the first answer and put the caret just before “east”. Let the list arrive, wait for the new reply’s highlight to fade and type `north` without clicking the editor. Choose **Save** and reload. Repeat with the list delivered before opening **Edit**.

Compare `pending`, `editing`, `list`, `typed`, `put` and `reload` under `packages/parity/test-results/reply-draft-pending/` and `reply-draft-settled/`. In the settled case `list` precedes `editing`. Changed mode adds one to the observed caret offset, giving four **Caret before continued typing** failures per site. The [mid-edit difference](../../migration/remediation/G15d-reply-draft.md#draft-loss-decision) remains open even when both runs pass.

For the [linked answer regression](../../migration/remediation/G15d-further-edits.md#keeping-the-caret), run the restored Worker command with `-t 'keeps the caret in a linked answer'`. The test holds the same list and types without refocusing in two places, inside a revised answer and on an empty line after a saved break. It checks the link and insertion point in the submitted HTML. This Worker check preserves the existing draft behavior while the decision on #169 is pending.

On the Worker, add `-t 'A reply list leaves'` to the regular run on ports 2882 and 2883. Move into the main comment field before releasing the list. The next keystroke should go to that field and the unsaved edit should remain available.

## Compare a reply to a reply

Follow the [discussion setup and pinned build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2812–2815 free. The [nested comparison](test/nested-reply.test.ts) starts with a question and a saved answer. The questioner replies to a short answer by button and a longer answer by keyboard. The [shared steps](reply-comparison.ts) exercise both widths and reload as each reader. Sign-in messages stay in the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/nested-reply.test.ts test/first-reply.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/nested-reply.test.ts --mode changed --reporter=verbose
    pnpm parity test/nested-reply.test.ts test/first-reply.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They substitute the original question for the answer in a copy of the preview. The restored runs check the single line, its 100-character limit, cancellation, pending controls, the submission and both IDs. The saved API snippet retains the full answer. Compare the `ghost` and `worker` images by width and state under ignored `packages/parity/test-results/nested-reply/`. See the [results and limits](../../migration/remediation/G15d-nested-reply.md).

## Compare replies from comment links

Follow the [discussion setup and pinned build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2812–2819 free. The [comparison](test/permalink-reply.test.ts) uses the [same two subscribers](reply-comparison.ts) as the first and nested reply checks. It publishes one article for timestamp links and one for plain addresses at each width. A second test holds back a local image on a separate publication until the subscriber has saved an answer. Releasing the image must leave that answer in view. All sign-in messages stay in the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/permalink-reply.test.ts test/first-reply.test.ts test/nested-reply.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/permalink-reply.test.ts --mode changed --reporter=verbose
    pnpm parity test/permalink-reply.test.ts test/first-reply.test.ts test/nested-reply.test.ts --reporter=verbose
    pnpm parity test/permalink-reply.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only changed runs should fail. They report the linked question as highlighted after a save in a copy of the observation. The restored runs check both timestamp links, the plain address and each reload without scrolling to arrange the captures. Compare `ghost` and `worker` under ignored `packages/parity/test-results/permalink-reply/` by address, question or answer, action and width. See the [results and limits](../../migration/remediation/G15d-permalink-reply.md).

## Compare unavailable comment links

Follow the [discussion setup and pinned build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2820 and 2821 free. The [comparison](test/unavailable-comment.test.ts) uses a guest and a free subscriber. A separate author posts a question and a second comment without replies. Staff hide and restore the second comment before its author deletes it. All sign-in messages go to the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/unavailable-comment.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/unavailable-comment.test.ts --mode changed --reporter=verbose
    pnpm parity test/unavailable-comment.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only changed runs should fail. They invert the observed notice visibility at **Unavailable links show the notice**. Compare `ghost` and `worker` in ignored `packages/parity/test-results/unavailable-comment/` by reader, state, visit and width. The test records the untouched landing and reload. After both captures for an absent ID, it scrolls down 150 pixels and reloads again to check the reader’s position. See the [results and limits](../../migration/remediation/G15d-unavailable-comment.md).

## Compare links to questions with visible answers

Follow the [discussion setup and pinned build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2822 and 2823 free. In the [comparison](test/parent-link.test.ts) a second subscriber answers a question on a tall public Source article. A guest and the answering subscriber open and reload both links before and after staff hide and restore the question and after its author deletes it. After reloading the answer with the question hidden or deleted, each reader also changes just the fragment to the unavailable question. The [shared fixture](comment-links.ts) uses All members and a local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/parent-link.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/parent-link.test.ts --mode changed --reporter=verbose
    pnpm parity test/parent-link.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They invert the observed notice visibility at **Only a link to an unavailable question shows the notice**. In the ignored `packages/parity/test-results/parent-link/` directory, pair the `ghost` and `worker` captures by reader, question status, link, visit and width. The browser measures the landing before capturing the viewport. See the [results and limitations](../../migration/remediation/G15d-parent-link.md).

## Compare links to answers with a visible response

Follow the [discussion setup and pinned build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2824 and 2825 free. The [comparison](test/middle-reply.test.ts) uses the [same tall article and two subscribers](comment-links.ts) as the parent link test. The questioner responds to the second subscriber’s answer. A guest and the answering subscriber open and reload both reply links before and after staff hide and restore the answer, then after its author deletes it.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/middle-reply.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/middle-reply.test.ts --mode changed --reporter=verbose
    pnpm parity test/middle-reply.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They substitute the answer text for `[removed]` at **Redact the unavailable answer in the response snippet**. Pair captures from the ignored `packages/parity/test-results/middle-reply/` directory by reader, answer state, destination, visit and width. See the [results and limitations](../../migration/remediation/G15d-middle-reply.md).

## Follow an answer from an unavailable question

Follow the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2826 and 2827 free. The [comparison](test/answer-fragment.test.ts) opens a staff-hidden or author-deleted question on a tall public article. A guest and the answering subscriber change just the fragment to the published answer. Both wait for the highlight to clear and reload that address.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/answer-fragment.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/answer-fragment.test.ts --mode changed --reporter=verbose
    pnpm parity test/answer-fragment.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They invert the observation on the fragment change at **Keep the initial notice until the answer reloads**. The normal Worker run also checks keyboard focus after deleting an answer with a published response. Compare `packaged`, `ghost` and `worker` captures in the ignored `packages/parity/test-results/answer-fragment/` directory by viewer, question state, step and width. See the [results and limits](../../migration/remediation/G15d-answer-fragment.md).

## Follow a link to an unloaded thread on the same page

Follow the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2838 and 2839 free. The [comparison](test/unloaded-fragment.test.ts) checks question 22 of 41 and its answer as a guest and the questioner at both widths. It uses two free subscribers and a local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/unloaded-fragment.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/unloaded-fragment.test.ts --mode changed --reporter=verbose
    pnpm parity test/unloaded-fragment.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Run one sequence by appending `-t fragment` for the link before the click, `-t pending` for the link while page two is loading, or `-t sorted` for the direct visit followed by Newest. In the pending case Playwright holds the real page-two response until the address changes and the test checks the first page. It then releases the response and reloads after the linked message comes into view.

Only the changed runs should fail. The pending case adds a target lookup to a copy of the requests at **Changing the fragment during Load more needs only the pending page**. The other two cases remove or add a highlight in a copy of the observation at **Only a new link highlights on Load more**.

Compare the `packaged`, `ghost` and `worker` screenshots under the ignored `packages/parity/test-results/unloaded-fragment/` by viewer, link, step and width. The test places Load more 300 pixels below the top of the viewport before the click. It records the resulting position without adjusting the view. Compare `pending`, `pending-loaded` and `pending-reload` with `fragment`, `fragment-loaded` and `reload`. See the results for [a link before Load more](../../migration/remediation/G15d-unloaded-fragment.md) and [a link during Load more](../../migration/remediation/G15d-pending-fragment.md).

## Repeat Load more while waiting for a discussion page

Follow the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2854 and 2855 free. The [comparison](test/repeated-pagination.test.ts) opens a public Source article in Best order as a guest and the questioner. At both widths it holds the real response to each click until the first page and button have been checked.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/repeated-pagination.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/repeated-pagination.test.ts --mode changed --reporter=verbose
    pnpm parity test/repeated-pagination.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Append `-t single` for one click, `-t repeated` for two responses released in click order or `-t reversed` for the second response first. Only changed runs should fail. They add another page-two request to a copy of the observation at **One pending page-two read per click**.

Compare the `packaged`, `ghost` and `worker` screenshots under the ignored `packages/parity/test-results/repeated-pagination/` by viewer, sequence and width. The test positions **Load more** 300 pixels below the top before requesting each new page. Compare `pending` with `loaded` for the second page and `more` with `last` for the third. See [results and limits](../../migration/remediation/G15d-repeated-pagination.md).

## Sort while Load more is pending

Follow the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2856 and 2857 free. The [comparison](test/pending-sort.test.ts) starts with 41 questions and an answer to question 22. As a guest and the questioner at both widths, it holds the real responses to **Load more** in Best order and **Oldest** separately.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/pending-sort.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/pending-sort.test.ts --mode changed --reporter=verbose
    pnpm parity test/pending-sort.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Append `-t settled` to finish page two before choosing Oldest. Use `-t page-first` or `-t sort-first` to release that response first with both requests pending. Only changed runs should fail. They add a page-one request to the recorded sequence at **One Best append and one Oldest sort**.

Compare `packaged`, `ghost` and `worker` captures under the ignored `packages/parity/test-results/pending-sort/`. Match viewer, sequence and width. Check `pending`, `intermediate` (when both reads overlapped) and `both` at the sorting menu. Compare `more` with `next` at the button, then `last` if there was a further page. **A passing sort-first check records an open difference.** On Ghost the button disappears one question short. The Worker keeps the sorted pages available. See the [late page decision](../../migration/remediation/G15d-pending-sort.md#late-page-decision).

## Post a question after following a comment link

Use the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2840 and 2841 free. The [comparison](test/linked-submission.test.ts) uses two free subscribers and a local mailbox. At each width the author posts a new question after following a link to question 22 of 41 or its answer. A third article has no fragment.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/linked-submission.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/linked-submission.test.ts --mode changed --reporter=verbose
    pnpm parity test/linked-submission.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They add one to the observed request count at **Saving makes only one discussion request**. To run just the answer link or the plain control append `-t answer` or `-t plain`.

Compare the `packaged`, `ghost` and `worker` screenshots under the ignored `packages/parity/test-results/linked-submission/` by link, step and width. On the plain article the test aligns the count 100 pixels from the top after the discussion loads. Before submission it waits for any initial mark to disappear and the editor to expand. It positions the button 340 pixels below the top of the viewport before clicking. The saved and reloaded views show the resulting positions without further adjustment. See [results and measurements](../../migration/remediation/G15d-linked-submission.md).

## Post a question from an unavailable link

Use the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2846, 2847, 2850 and 2851 free. The [comparison](test/unavailable-submission.test.ts) uses two free subscribers, a guest and a local mailbox. On separate public articles the second subscriber opens an absent, hidden, deleted or published question by link and adds a new question. In the first sequence another subscriber’s ferry question stays visible. In the second the visitor owns the ferry question and saves an edit to it before posting.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$test = "test/unavailable-submission.test.ts"
pnpm parity $test --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity $test --mode changed --reporter=verbose
    pnpm parity $test --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. Each adds the ferry question to the observed highlights after submission. All eight cases should fail at **Only a missing destination lets the saved question take the highlight**. Use `-t "edits then posts"` to isolate the four edit cases, `-t "subscriber posts"` for the original four or `-t hidden` for both staff-hidden cases.

Compare the `packaged`, `ghost` and `worker` images by state, step and width under the ignored `packages/parity/test-results/` directory. Use `unavailable-submission/` for the [original visits](../../migration/remediation/G15d-unavailable-submission.md) and `edit-submission/` for the [visits with an edit](../../migration/remediation/G15d-edit-submission.md). The [shared submission check](submit-question.ts) waits for the expanded header and positions the submit button 340 pixels from the top before clicking. It leaves the landing and reload alone.

## Load more questions after posting

Follow [the discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2848 and 2849 free. The [comparison](test/submission-pagination.test.ts) uses the two local subscribers from [the linked submission check](#post-a-question-after-following-a-comment-link). The questioner starts on a plain article, a link to question 22 or a link to its answer. After posting a new question, the reader selects **Load more** once for each remaining page.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$test = "test/submission-pagination.test.ts"
pnpm parity $test --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity $test --mode changed --reporter=verbose
    pnpm parity $test --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. Each repeats one timestamp link in the observation. Expect three failures at **Each question and answer has exactly one timestamp link in order**. Append `-t plain` to check the two manual reads and the Worker’s extra reload with a delayed first page.

Compare the `packaged`, `ghost` and `worker` images in the ignored `packages/parity/test-results/submission-pagination/` directory by visit, page and viewport. The test puts the button 400 pixels from the top before each click. It measures the resulting scroll and reload without adjusting either. See [the returned IDs, visible questions and reload results](../../migration/remediation/G15d-submission-pagination.md).

## Sort a discussion after following a link

Use the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2836 and 2837 free. The [comparison](test/linked-sorting.test.ts) uses two free subscribers, a guest and loopback mail. A guest and the questioner follow direct links to question 22 of 41 and its answer at both widths.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/linked-sorting.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/linked-sorting.test.ts --mode changed --reporter=verbose
    pnpm parity test/linked-sorting.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Newest and Oldest run on separate publications. Append `-t Newest` or `-t Oldest` to run one choice. Only the changed runs should fail. They add a second page to a copy of the observed requests at **Sorting requests only the first page**.

Compare `packaged`, `ghost` and `worker` screenshots in the ignored `packages/parity/test-results/linked-sorting/` directory by viewer, link, order, step and width. After the initial highlight fades, the test scrolls to the sorting menu. It measures the position before the selection and after the results arrive. Reload should return to Best and mark the linked text. See the [paired results](../../migration/remediation/G15d-linked-sorting.md).

## Follow a question beyond the first page

Follow the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2834 and 2835 free. The [comparison](test/paged-question.test.ts) uses a guest and the questioner. A second subscriber answers question 22 of 41 on a tall public article. Mail stays on loopback.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/paged-question.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/paged-question.test.ts --mode changed --reporter=verbose
    pnpm parity test/paged-question.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They move question 22 to the front of the observed list at **Keep the linked question in Best order**. Compare the `packaged`, `ghost` and `worker` captures under the ignored `packages/parity/test-results/paged-question/` by viewer, link, step and width. Entry and reload keep the browser’s landing position. After the highlight fades the check scrolls to **Load more (1)** and clicks it. The last capture should show question 41. See the [paired results](../../migration/remediation/G15d-paged-question.md).

## Follow an answer beyond the first page

Use the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2832 and 2833 free. The [comparison](test/paged-answer.test.ts) uses a tall public article and 24 dated questions per width. A second subscriber answers question 22. Both subscribers use the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/paged-answer.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/paged-answer.test.ts --mode changed --reporter=verbose
    pnpm parity test/paged-answer.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They move the question to the front of the observed list at **Keep the linked thread in Best order across pages**. Compare the `packaged`, `ghost` and `worker` captures in the ignored `packages/parity/test-results/paged-answer/` directory by step and width. The browser keeps its own scroll position during capture. See the [results and limits](../../migration/remediation/G15d-paged-answer.md).

The restored Worker run also holds page two while the reader follows the same link again. Check for one page request and one highlighted answer. This extra check exercises the Worker’s loading sequence and skips both Ghost builds.

### Wait for a linked answer on page two

Use the [answer link commands](#follow-an-answer-beyond-the-first-page) with `-t 'A linked answer waits'`. The second subscriber opens their answer on question 22 of 24. While page two is held, check the spinner below the article without moving the reader. No messages, heading, count, editor, sort or pagination controls should be visible. After release, check the four discussion reads, 25 messages in Best order, temporary highlight, landing within six pixels of center and the questioner’s fresh reads.

Compare `loading` and `direct` in `packages/parity/test-results/pending-answer/` by client and viewport. The first image clips the full page around the spinner. The second shows the viewport after landing. Changed mode adds 20 to the visible message count. Expect **Hide page one while the answer loads** to fail at both widths. See the [measurements and review](../../migration/remediation/G15d-loading-answer.md).

### Return to a linked answer while page two loads

Use the [same commands](#follow-an-answer-beyond-the-first-page) with `-t 'initial answer survives'` to isolate the [three visits](../../migration/remediation/G15d-pending-answer.md). Start at the answer on question 22. Hold the automatic second page and switch to `#ghost-comments`. Return immediately, return during a smooth scroll toward the discussion, then try staying at the discussion address. The test starts the scroll explicitly on both sites for the second visit. Ghost waits for page two before handling fragment changes.

Compare `quick`, `moving` and `stay` under `packages/parity/test-results/pending-answer/` by client and width. Each capture shows the answer before the mark fades. Check for one second-page request, all 25 messages and a final distance under six pixels from center at both widths. Changed mode adds 12 pixels to the observed offset after the mark fades. Expect six failures at **Keep the answer centered after the mark fades**. The unfiltered Worker run also exercises the original quick return and its second answer lookup.

## Edit an answer after following its link

Follow the [discussion setup and pinned client build](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2830 and 2831 free. In the [comparison](test/edit-answer.test.ts), the answering subscriber opens a hidden or deleted question, changes just the fragment to the answer and waits for the highlight to fade. The subscriber edits that answer, saves and reloads. A guest and the subscriber then read the thread through the member API.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/edit-answer.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/edit-answer.test.ts --mode changed --reporter=verbose
    pnpm parity test/edit-answer.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They invert notice visibility at **Saving keeps the notice without highlighting the answer again**. Compare the `packaged`, `ghost` and `worker` captures in the ignored `packages/parity/test-results/edit-answer/` directory by question state, step and width. See the [results and limits](../../migration/remediation/G15d-edit-answer.md).

## Compare staff reply counts

Follow the [discussion prerequisites](#compare-post-discussion-and-moderation) with ports 2828 and 2829 free. The [HTTP comparison](test/staff-replies.test.ts) uses one public article under **All members**. Two free subscribers use the local mailbox. The questioner likes the answer. The answering subscriber dislikes and reports the response. The Owner hides and restores the answer before its author deletes it.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/staff-replies.test.ts --reporter=verbose
    pnpm parity test/staff-replies.test.ts --mode changed --reporter=verbose
    pnpm parity test/staff-replies.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Only changed runs should fail. They add `replies: 0` to a copy of the first default Admin count at **staff / published default reply counts**. The [results](../../migration/remediation/G15d-staff-replies.md) compare both lists and three individual reads as Owner, guest and answering subscriber at each step. Run the [reader link comparison](#compare-links-to-answers-with-a-visible-response) separately for the thread on Source.

## Compare the first comment

Use the [discussion prerequisites](#compare-post-discussion-and-moderation) and free ports 2724 and 2725. The [first comment test](test/first-comment.test.ts) uses Chrome, the local Comments UI 1.6.0 bundle on Ghost, a synthetic subscriber and six public posts. Set commenting to All members through the fixture. Each target gets its own disposable publication.

```powershell
node reference/checkout.mjs
pnpm build
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/first-comment.test.ts --mode changed --reporter=verbose
    pnpm parity test/first-comment.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Only the changed runs should fail. They invert a copy of the button’s disabled state at **Empty first comment has an inactive button**. Match the 1280 × 800 and 390 × 844 pairs under ignored `packages/parity/test-results/first-comment/`. The test holds each outgoing POST until it has checked the busy controls. Every request reaches the real local endpoint.

Check the stored HTML as well as the text. Ctrl+Enter inserts a break before submission on the tested browser. Pressing it in an empty editor publishes a break-only comment. Clicking the button with three spaces returns 422 and saves nothing. The test records the [different recovery states](../../migration/remediation/G15d-first-comment.md#whitespace-refusal) independently, then reloads before the successful button submission. A passing run does not resolve that difference.

## Compare post discussion and moderation

Use the owner-session prerequisites and leave ports 2422–2423, 2528–2529 and 2685–2686 free. The tests create fresh loopback publications, use separate staff, member and anonymous sessions, and capture mail locally. The browser serves the pinned Comments UI 1.6.0 bundle and empty Ghost Admin font CSS from the test harness. Browser requests otherwise stay on the local publication. The complimentary tier fixture uses local member records and requires no Stripe account. Each changed run below should fail four assertions. Restore the comparison by dropping `--mode changed`.

```powershell
node reference/checkout.mjs
Remove-Item Env:PARITY_WORKER, Env:PARITY_TARGET -ErrorAction SilentlyContinue
pnpm parity comments-api comments-browser comment-access comment-post --mode changed --reporter=verbose
$env:PARITY_COMMENT_SCREENSHOTS = '1'
pnpm parity comments-api comments-browser comment-access comment-post --reporter=verbose
pnpm build
$env:PARITY_WORKER = '1'
try {
  pnpm parity comments-api comments-browser comment-access comment-post --mode changed --reporter=verbose
  pnpm parity comments-api comments-browser comment-access comment-post --reporter=verbose
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENT_SCREENSHOTS
}
```

- [HTTP comparison](test/comments-api.test.ts) follows `ghost/test/e2e-api/members-comments/comments.test.js` and `ghost/test/e2e-api/admin/comments.test.js`. Check off, paid-only and all-member settings, top-level comments, replies, editing, voting, reporting and filtered moderation. Owner and member share an email and use different sessions. A separate Editor has no access to moderation. Repeated public and member reads keep anonymous vote state separate and withhold hidden comment text. A hidden parent with a visible reply stays in the thread, and a hidden leaf is omitted. The changed run inserts the original text into a copy of the API comparison value and should fail at `Public response redacts the hidden parent`.
- [Browser comparison](test/comments-browser.test.ts) follows `e2e/tests/public/comments-permissions.test.ts`, `e2e/tests/public/comment-replies.test.ts` and `clients/admin/src/comments/comments.acceptance.test.tsx`. Change visibility of the discussion through Settings, submit a comment and reply, then hide and restore the thread from Comments. Check each fresh reader view after moderation. The changed run substitutes the hidden text for the moderation placeholder in the comparison and should fail at `Hidden comment is replaced by a moderation placeholder`.
- The same checks cover staff imports, pinning, nested replies, disabling and restoring participation, and hiding earlier comments. Verify that the suspended reader sees a read-only like count, has no composer and can still report another member. The Worker browser also follows a link to a reply beyond the first 20 roots and checks for duplicates after pagination.
- [Post relation comparison](test/comment-post.test.ts) checks the UUID with Admin for anonymous, signed-in and staff reads. Check the site-wide list, thread, reply list, detail and moderation queue. Compare selected fields and article access before and after restriction and withdrawal. The [withdrawn discussion difference](../../migration/remediation/G06c-comments.md#withdrawn-discussions) remains open. The changed check removes the UUID from a copy of the public thread and should fail at `public anonymous thread post UUID`.
- [Access comparison](test/comment-access.test.ts) follows `ghost/test/e2e-api/members-comments/post-access.test.js`. Revoke complimentary access without signing out. The API keeps the discussion public, returns the same published UUID to both readers and omits the protected excerpt. Source withholds the article and discussion mount. The former subscriber can remove a vote, edit or delete a previous comment, and receives 403 on a new vote or comment. The changed check adds the paid paragraph to the inspected value and should fail at `Discussion must omit the paid paragraph`.
- With screenshots enabled, compare matching `ghost-` and `worker-` captures under ignored `packages/parity/test-results/comments/`. Five pairs at 1280 × 800 cover Settings, the live thread, its hidden parent, the moderation queue and the suspended reader. Fonts use local fallbacks. Captures may show different generated times and avatar treatments.

## Compare paid tiers and access

The [trial edit comparison](../../migration/remediation/G16d-clear-trial.md#reproduce) uses a separate disposable tier and ports 28461–28462. It checks the difference between omitting `trial_days` and sending null, then checks a numeric zero, both refusal paths and fresh Owner reads. No payment provider is connected.

The [creation comparison](../../migration/remediation/G16d-null-trial-create.md#reproduce) uses 28379–28380. Both targets return 201 and numeric zero for omission, zero and explicit null. Both retain seven. The [original comparison](../../migration/remediation/G16d-trial-create.md) records the earlier Worker refusal.

Run from the workspace root with Chrome, Docker and frozen dependencies. Leave loopback ports 2372–2373, 2396–2397 and 2490–2491 free. Use disposable publications and the loopback mailbox. No external payment account or keys are needed.

```powershell
pnpm parity tier-access tier-admin editorial-permissions --reporter=verbose
pnpm parity tier-access -t "Selected and paid" --mode changed --reporter=verbose
pnpm parity tier-access -t "Selected and paid" --reporter=verbose
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity tier-access -t "Selected and paid" --mode changed --reporter=verbose
  pnpm parity tier-access tier-admin editorial-permissions --reporter=verbose
} finally {
  Remove-Item Env:PARITY_WORKER
}
```

- [Admin](test/tier-admin.test.ts) saves an $8 monthly and $80 yearly tier, restricts a draft, reloads the selection and checks UUID previews as free, paid, matching, different and unknown tiers. The slug stays private. Worker checks also edit a price without changing benefits and add and remove a complimentary subscription without changing newsletters. [Role checks](test/editorial-permissions.test.ts) use one staff cookie across role changes.
- [Access](test/tier-access.test.ts) compares raw Source HTML, rendered paragraphs, upgrade links, related cards, the member and Admin APIs and keyed Content API projections. Compare anonymous, free, matching and other-tier readers on both paid and selected-tier posts. Two readers share a tier briefly. Switch, revoke and grant without signing in again. On the Worker, check anonymous cache hits and personalized bypasses from a second instance. A separate test warms a public article before restricting it. Check metadata, home, RSS and API output for the withdrawn paragraph and rename the tier.
- [Entitlements](../../migration/remediation/G16a-tier-entitlements.md) checks the same five sessions before any edits and after each grant, removal, switch, revocation and new grant. At each step compare the three signed responses with the owner’s selection, the Admin listing and each reader’s profile. Verify the publication signature, current address, UUID, read-only scope, five-minute lifetime, paid flag and exact active tier IDs. The guest and owner should each receive an empty 204. Keep responses and local mail private.
- Both changed runs should report **121 differences**. The harness changes six observations on each of 18 signed reads and the body length on 12 empty reads. It also injects a stale paragraph into the revoked reader’s raw HTML comparison. Run ordinary mode again before inspecting the matching captures under the ignored `test-results/tier-access/` and `test-results/tier-admin/` directories. Check the Source article at 1280 × 800 and 390 × 844 and the desktop Admin selections. Repeat [sign-out before email confirmation](#sign-out-before-confirming-a-new-email) for the shared verifier.

In Ghost 6.85.0 the member repository can leave status stale on a tier update without a configured provider. The [test preload](ghost-complimentary-tiers.cjs) reports provider readiness only in the async context of a product update when no Stripe client exists. Ghost computes the member status, stores the grant and serves the article. Separately, the Admin browser substitutes local placeholders on settings reads so Ghost offers **Add tier** and serves empty CSS for a blocked font preload. All tier and post writes use the real local APIs. This comparison excludes checkout, actual subscription billing and webhooks. See [G16](../../migration/gaps.md#g16).

## Compare readers of a shared draft

Use the [tier setup](#compare-paid-tiers-and-access) with loopback ports 37810 and 37811 free. Run from the repository root with `PARITY_TARGET` unset. The [shared preview comparison](test/preview-readers.test.ts) uses two signed-in readers, a guest and a tiered draft. One reader holds Harbor Pass. The other starts free, gains the same pass and loses it without signing out.

```powershell
pnpm build
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/preview-readers.test.ts --reporter=verbose
    pnpm parity test/preview-readers.test.ts --mode changed --reporter=verbose
    pnpm parity test/preview-readers.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Changed mode substitutes the upgrade destination for the first signup link in a copy of the observed actions. Expect **before-guest-free reader actions** to fail on both targets, then check the restored runs. Compare the matching `ghost-` and `worker-` files under the ignored `packages/parity/test-results/preview-readers/` directory. The names give the grant stage, actual reader, simulated audience and width.

Only paid and Harbor Pass previews show the second paragraph. Check the prompt and the three related cards independently. A guest sees Subscribe now and Sign in on a restricted preview, even when the link simulates a free member. A member sees Upgrade your account even when simulating a public visitor. The paid card follows the real grant. See [results and limits](../../migration/remediation/G06b-preview-readers.md).

## Compare Read more placement

Use Chrome, Docker and frozen dependencies with loopback ports 37820 and 37821 free. Leave `PARITY_TARGET` unset. The [Source comparison](test/source-read-more.test.ts) removes Ghost’s starter post and supplies four related posts, a local image, a Harbor Pass draft, a guest and a complimentary subscriber. It checks the saved commenting policy and uses the [local comments app](comment-fixture.ts) for the loaded views.

```powershell
pnpm build
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/source-read-more.test.ts --reporter=verbose
    pnpm parity test/source-read-more.test.ts --mode changed --reporter=verbose
    pnpm parity test/source-read-more.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Changed mode subtracts 48 pixels from a copy of one measurement. Expect **full-all-guest-1280 Read more spacing** to fail on each site. Both restored runs should pass. When discussion appears, the test checks 48 pixels before it and 120 after it. See the [results](../../migration/remediation/G05f-read-more.md) for the widget heights.

In the ignored `packages/parity/test-results/read-more/` directory, compare matching `ghost-` and `worker-` files at both widths. The first draft visits block the external script. Compare `full` with `local` for the same paid preview after supplying Ghost’s app. Compare `public` with `blocked` for the published guest view without that app. The Worker bundles its own live controls. Paid-only commenting runs without captures.

## Compare subscription changes

Use Chrome, Docker and frozen dependencies from the workspace root. Leave loopback ports 2372–2374 free. The [comparison](test/billing-access.test.ts) starts a disposable publication, a mailbox and a [local Stripe substitute](stripe-provider.ts). It generates a new signing secret per run. No provider credentials or payment method are needed.

```powershell
pnpm parity billing-access.test.ts --mode changed --reporter=verbose
pnpm parity billing-access.test.ts --reporter=verbose
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity billing-access.test.ts --mode changed --reporter=verbose
  pnpm parity billing-access.test.ts --reporter=verbose
} finally {
  Remove-Item Env:PARITY_WORKER
}
```

The [Ghost fixture](ghost-stripe.cjs) and Worker setup link the existing reader and provider products directly in each disposable database. The fixture supplies synthetic settings to Ghost's Stripe client. The harness sets the provider's current subscription separately from each signed delivery. Both publications process the original webhook and fetch the current subscription over HTTP. The substitute has no payment or checkout API.

- Check rejection of missing, incorrect, modified and expired signatures, acceptance of a rotated signature and unchanged access for unlinked customers and multiple items.
- Follow an incomplete subscription through activation, renewal, a new weekly product, a complimentary price, a tier change, scheduled cancellation, continuation on an annual price and final cancellation. Retry deliveries and send older events after renewal and cancellation. Check member and Admin fields plus the raw paid and Harbor-only pages with the original cookies. Check anonymous reads before and after the reader.
- Each changed run inserts a stale private paragraph into the compared HTML and must fail at `ended subscriber paid-ferry-dispatch access`. Restore ordinary mode to capture [the views](billing-views.ts) under the ignored `test-results/billing/` directory. Compare active, canceling and ended states in desktop Admin and in Account at 1280 × 800 and 390 × 844.

For browser checks, Ghost serves the matching local Portal bundle, receives empty CSS for a blocked font preload and sees the paid-members flag on Admin settings reads. Member responses stay intact. [G09](../../migration/gaps.md#g09) and [G16](../../migration/gaps.md#g16) describe the remaining limits.

## Compare responsive images

Use the [workspace prerequisites](../../docs/workspace.md), Chrome and disposable local publications. Leave ports 2372–2373, 2385–2386, 2400 and 2410 free. Clear `PARITY_WORKER` and `PARITY_TARGET` first. Each changed run should exit 1 at **Chrome selects the desktop and mobile responsive URLs**. It replaces the desktop `w1000` URL in a copy of the observations with the bare upload. The stored post, image and mobile selection stay unchanged.

```powershell
$cases = @("responsive-images.test.ts", "image-variants.test.ts", "feature-images.test.ts", "authors.test.ts", "image.test.ts")
pnpm parity @cases
pnpm parity responsive-images.test.ts --mode changed
pnpm parity responsive-images.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity responsive-images.test.ts --mode changed
  pnpm parity @cases
} finally { Remove-Item Env:PARITY_WORKER }
```

- [Koenig cards](test/responsive-images.test.ts) use a [browser-rendered ferry PNG](responsive-fixture.ts). Compare the public HTML and selected network responses in fresh anonymous Chrome contexts at 1280 × 800 and 390 × 844 with a device pixel ratio of one. The regular 1800 × 700 card offers 600, 1000, 1600 and the original 1800 pixels. Expect 1000 × 389 and 600 × 233 files respectively. The direct 1600 × 622 read, original bytes, decoded color samples, CSS proportions and repeated 404s are separate assertions.
- [JPEG orientation](../../migration/remediation/G04a-jpeg-orientation.md) compares stored bytes and encoded frames with the rotated browser display, a fresh w320 variant and a smaller-file fallback.
- [Media requests](test/image-variants.test.ts) compare original and optimized PNGs, a reserved suffix, duplicate names, a 2400-pixel variant from a 2700-pixel original, a square WebP crop, cache validators and redirects. A truncated GIF must fail and the tiny two-frame WebP must survive. The [existing editor comparison](test/image.test.ts) uses a pre-optimized PNG. Compare these cases with `packages/image-transform/test/unit/transform.test.ts` and `ghost/test/unit/frontend/web/middleware/handle-image-sizes.test.js` in the pinned checkout.
- [Source feature images](test/feature-images.test.ts) set the uploaded URL and alt text through the Admin API. Check paths, sizes, WebP responses and layout on the feed, article and standalone page. Verify the page display flag, restricted metadata and clearing a cover. [Author bylines and archives](test/authors.test.ts) use the 160 and 320 pixel WebP paths.
- Pair the ignored captures under `test-results/responsive-images/` and `test-results/responsive/` by surface and width. The feed uses a full-page capture. The remote site cover is blocked. Compare the uploaded images independently of that placeholder. Local Miniflare supplies R2 and Images. [G04](../../migration/gaps.md#g04) records format and hosting limits.

## Compare file, audio and video cards

Use Chrome and the [local workspace](../../docs/workspace.md). Clear `PARITY_TARGET` and `PARITY_WORKER` and leave ports 2411, 2440–2441, 2450–2451, 2658–2661 and 2672–2673 free for the disposable Ghost publications. Expect exit 1 for each deliberate change. On the published post, `changed` removes the thumbnail URL from a copy of the Source response and `changed-layout` reduces the mobile file card’s bottom margin by 2px. On previews and the standalone page, `changed` removes that margin. Run without a mode to restore each comparison.

```powershell
$cases = @("media-cards.test.ts", "file-card-layout.test.ts", "media-api.test.ts", "media-recovery.test.ts", "media-cancellation.test.ts", "media-selection.test.ts")
pnpm parity media-cards.test.ts --mode changed
pnpm parity media-cards.test.ts --mode changed-layout
pnpm parity file-card-layout.test.ts --mode changed --testTimeout=180000
pnpm parity media-recovery.test.ts media-cancellation.test.ts media-selection.test.ts --mode changed --testTimeout=240000
pnpm parity @cases --testTimeout=240000
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity media-cards.test.ts --mode changed
  pnpm parity media-cards.test.ts --mode changed-layout
  pnpm parity file-card-layout.test.ts --mode changed --testTimeout=180000
  pnpm parity media-recovery.test.ts media-cancellation.test.ts media-selection.test.ts --mode changed --testTimeout=240000
  pnpm parity @cases --testTimeout=240000
} finally { Remove-Item Env:PARITY_WORKER }
```

- The browser waits for the caret at the end of each paragraph before inserting the next marker. It checks automatic selection and edit mode at the chooser and after upload without clicking to enter edit mode. Capture the public cards after fonts load. Width and height failures keep the test red while allowing download and playback checks to finish.
- [Koenig and Source](test/media-cards.test.ts) use the [local fixtures](media-fixture.ts) and a synthetic [160 × 90 video](fixtures/harbor-crossing.mp4). Reject an executable, retry with a text file, add a WAV and MP4, reopen the draft and publish. Check the card order, fields, thumbnail, downloaded bytes and playback. Pair ignored `test-results/media-cards/` captures by surface and width at 1280 × 800 and 390 × 844.
- [File cards](test/file-card-layout.test.ts) use the same file and caption in post and page draft previews and on the published page. Pair the captures in `test-results/file-card-layout/`. [G04d](../../migration/remediation/G04d.md) explains why the two-line mobile caption needs a taller card than the single-line desktop caption.
- [HTTP comparisons](test/media-api.test.ts) exercise authenticated multipart requests, invalid requests, duplicate names, artwork and thumbnails, public downloads, ranges and cache validators. The Worker uses a second reader on the same local R2 bucket. Compare warm Source, Content API and RSS reads before and after restricting the post. A known asset URL stays public.
- [Automatic editing](test/media-selection.test.ts) compares the focus, selection outline, metadata fields and visibility groups on posts and pages before and after a failed upload and retry. Match the full-window captures in `test-results/media-selection/` by document, card and step. In `changed` mode the observed audio title becomes read-only and the page video loses its visibility options. Both checks must fail. See [G04d](../../migration/remediation/G04d-selection.md).
- [Post recovery](test/media-recovery.test.ts) supplies a truncated WAV and intercepts one thumbnail PUT with a 415 response. Compare the original and replacement bytes, saved Lexical, HTML and reopened cards. Pair the four captures in `test-results/media-recovery/`. The Worker also checks pending frame extraction, deletion before upload and playback metadata in a scriptless preview.
- [Page recovery](test/media-cancellation.test.ts) returns from the replacement picker with no file selected, reopens the draft and checks the video in preview before and after retry. In the two recovery tests, `changed` shortens the observed WAV, clears the saved video source and substitutes the old source after retry. Expect all three checks to fail. See [G04d](../../migration/remediation/G04d-recovery.md) for results and limits.

## Compare images and web publishing

Leave ports 2370, 2372 and 2373 free. The local Worker uses disposable D1 and R2 bindings. Run these commands from the repository root.

```powershell
pnpm parity image.test.ts publishing.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try { pnpm parity image.test.ts publishing.test.ts } finally { Remove-Item Env:PARITY_WORKER }
```

- [Image](test/image.test.ts) checks duplicate naming, invalid media, typing after failure and retry on the same card. Reopen the editor, edit the paragraph, compare the entire persisted image node, decode both preview and public images and compare original PNG bytes. The [fixed PNG](ferry.png) is a 288 × 112 losslessly optimized image. Both publications must return all 1,622 bytes. See [G04](../../migration/gaps.md#g04) for different behavior with larger encodings. The pilot accepts PNG, JPEG, GIF and WebP with at most 10 MiB per request and 100 megapixels per image. Resizing, SVG and rich captions remain open.
- [Publishing](test/publishing.test.ts) removes the seeded Coming soon article only from its own disposable Ghost. It compares one published article through Admin, the public site, raw Content API reads and unmodified `@tryghost/content-api` read and browse calls with authors. For visual review, compare each pair in ignored `packages/parity/test-results/source/` at 1280 × 800 and 390 × 844. Both viewers block external requests. The Worker uses locally served Inter and a neutral background when the reference cover is unavailable. Keep the images local.

## Compare withdrawal and restricted reads

Start with both target variables unset. Use the same loopback resources as the member tests plus ports 2377 and 2378.

```powershell
pnpm parity withdrawal.test.ts restricted.test.ts cache.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try { pnpm parity withdrawal.test.ts restricted.test.ts cache.test.ts } finally { Remove-Item Env:PARITY_WORKER }
```

- [Withdrawal](test/withdrawal.test.ts) warms the listing, article, Content API browse and slug read. Confirm Unpublish in Admin. Reopen and edit the draft while checking the withdrawn article stays absent and the control article remains. Run with `--mode changed` to inject a stale listing title into the comparison and require a failure.
- [Restricted](test/restricted.test.ts) publishes two posts without a public preview divider. Anonymous readers see the title and subscription prompt. A verified free member sees the paragraph and listing excerpt. The keyed API returns no protected text even with member cookies or projections omitting `access`. The Members identity token is rejected by the reference Content API. The test alternates both orders, checks raw responses, DOM and logout, and exercises the Worker access selector. Changed mode injects protected text into a copy of the response.
- [Cache](test/cache.test.ts) follows a public article through restriction and withdrawal. Ghost uses repeated reads on its standard local configuration. A second local Worker reads from the same D1 as the writer. On successful anonymous reads expect `X-Ghostflare-Cache` to change from `MISS` to `HIT`. Cookie and authorization requests bypass this cache. Responses delivered to clients carry `private, no-store`. No distributed cache is required.
- The image scenario also withdraws and republishes the same card for members, decodes it as a free member and checks that anonymous responses omit its URL. A known original media URL remains public after withdrawal.

## Review the image post

[image.test.ts](test/image.test.ts) runs the six pilot steps on one disposable publication per target. Leave ports 2372 and 2373 free. The two changed runs below should exit 1 with `Protected image or text in /ghost/api/content/posts/ JSON`. They append the image URL to a copy of a warm restricted response. The stored post stays unchanged.

```powershell
pnpm parity image.test.ts --mode changed
pnpm parity image.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try {
  pnpm parity image.test.ts --mode changed
  pnpm parity image.test.ts
} finally { Remove-Item Env:PARITY_WORKER }
```

1. Set up the owner, reject an upload, retry and edit the reopened image post. Compare the preview with fresh media reads. Check the hidden draft, publish in Chrome and [switch themes](theme-helpers.ts) on the article. Both sides activate the minimal Sunrise fixture and return to Source. Only the disposable Ghost loses its seed article.
2. In Worker Admin, upload and activate the Liquid port without rebuilding. The ZIP contains a manifest and the five exact [Source templates](../../apps/worker/src/source/) including `page.liquid`. CSS, font and script ship with the Worker. Upload alone leaves a cache hit on bundled Source. Activation changes the HTML theme marker and starts with a cache miss. Replacing any template with arbitrary raw output or omitting the page must fail with 422. Keep [G05](../../migration/gaps.md#g05) open for other packages and upgrades.
3. [Compare all reader surfaces](image-views.ts) with the same image, title, paragraph, author, canonical link and unmodified Content API client. Warm listing, article, API browse and slug reads before withdrawing. Republish for members twice, alternating the first viewer. The same-email member can read the article and image. Neither a member cookie at the keyed API nor an anonymous browser may see the protected paragraph or image URL. Check the [published UUID](../../migration/gaps.md#g06) against the Admin post and keep the saved preview link out of reports.
4. Withdraw in Admin after each publication. Both lists omit the post and both direct reads return 404. Compare the anonymous, free and invalid UUID preview audiences separately. In the Worker preview, following the publication link must send no referrer. Reopen and edit the draft, compare the whole Lexical document and verify that a previously saved media URL still works.

Compare the 12 pairs in ignored `packages/parity/test-results/pilot/`. Match `ghost` and `worker` by viewer (public, denied or member), page (home or post) and viewport width (1280 or 390). The corresponding heights are 800 and 844. Check the image or subscription prompt, listing order, controls, byline, wrapping and footer. Bounding boxes use CSS pixels measured on pinned Ghost with a tolerance below two pixels. External resources are blocked.

## Compare newsletter delivery

The [scheduled newsletter checks](../../migration/remediation/G15h-scheduled.md) use ports 37480 and 37481. Run `pnpm parity newsletter-delivery -t 'Scheduled newsletter'` for the three focused cases. The manual publication uses the usual Ghost SQLite setup. The two timed cases use Ghost’s pinned MySQL 8.4.13 image on a private Compose network with temporary storage. The scheduler needs a second connection to count subscribers. Set `PARITY_SCHEDULE_SQLITE=1` to reproduce the timeout on the default SQLite reference. Leave it unset for the comparison. Changed mode adds an unsubscribed reader to the observed recipients under Nobody.

Run `pnpm parity newsletter-delivery -t 'Cancel and reschedule a newsletter'` for the [two cancellation cases](../../migration/remediation/G08f-reschedule.md) using the same ports and MySQL fixture. With Public or Nobody saved, the Owner cancels a scheduled article, checks the former deadline and schedules the draft on another list. Changed mode adds one to the observed post count on the canceled list under Nobody.

Run `pnpm parity newsletter-delivery -t 'Move a newsletter deadline'` for the [date change and retry cases](../../migration/remediation/G08f-deadline.md) with the same fixture. Under Public and Nobody, the Owner moves the deadline 25 minutes later and keeps the list. The receiver refuses one of two submissions. Changed mode substitutes the already successful reader for the retry recipient in the observation, preserving the request count.

Run `pnpm parity newsletter-delivery -t 'Overlapping newsletter triggers'` for the [concurrent cases](../../migration/remediation/G08f-overlap.md) using the same ports and MySQL fixture. Under Public and Nobody, deliver two triggers at once and replay after submission. Compare both Ghost callback results, the Worker’s published revisions, every edition ID for the post and the exact local attempts. Changed mode adds a second edition ID to the observed list after replay.

Run `pnpm parity newsletter-delivery -t 'Newsletter restart'` for the [restart comparison](../../migration/remediation/G08f-restart.md) with ports 37490 and 37491 free. Compose replaces only Ghost. The receiver owns the shared network namespace and MySQL keeps running. The clock checks for one active job at the saved deadline before delivering any callback. Miniflare reopens the same temporary D1 storage on the original port. Both policies must keep the article private until the deadline and submit only once to each selected reader. Changed mode adds an extra observed edition after replay.

```powershell
node reference/checkout.mjs
pnpm parity newsletter-delivery
pnpm parity newsletter-delivery --mode changed
pnpm parity newsletter-delivery
pnpm build
$env:PARITY_WORKER = '1'
try {
    pnpm parity newsletter-delivery
    pnpm parity newsletter-delivery --mode changed
    pnpm parity newsletter-delivery
} finally {
    Remove-Item Env:PARITY_WORKER
}
```

- [Shared browser and HTTP check](test/newsletter-delivery.test.ts) selects a second newsletter as Owner and confirms two subscribers. The [loopback provider](staff-mail.ts) captures the actual Mailgun form on Ghost and the bulk submission request on the Worker. It holds and rejects one address. The post is public while the newsletter is sending. Staff sees the failure and one of two recipients processed, retries from the staff screen and sees two submitted. The provider records one acceptance per address. An anonymous session cannot read or retry the job. A second retry during submission, a retry after submission, and republishing the same post leave the original delivery intact.
- The [subscription policy check](../../migration/remediation/G15h-delivery.md) uses ports 37400 and 37401 on Ghost. It publishes directly through the Admin API under Public, Nobody and restored Public. Expect two local submissions per selected edition and none for web-only publication. Changed mode adds an unsubscribed address to the observed list under Nobody.
- The [in-flight comparison](../../migration/remediation/G15h-in-flight.md) uses ports 37460 and 37461 on Ghost. Run `pnpm parity newsletter-delivery -t 'Owner saves Nobody'` per target. With one response held, the Owner saves Nobody. Acceptance completes the first edition. Refusal on the second edition leaves one retryable recipient. Expect five local requests across both editions. Changed mode adds a duplicate acceptance to the observation after the retry.
- The [editor comparison](../../migration/remediation/G15h-editor.md) uses ports 37420–37421 and 37430–37431 on Ghost. Expect two submissions, then none under Nobody and two after restoring Public. A second fixture tests clearing Free, returning from review, reselecting Free and restoring a saved free-only filter. Both editions reach the free reader alone. Changed mode inserts an unsubscribed reader in the first comparison and a complimentary reader in the second. Compare the 20 private pairs for Morning, Midday and Evening in `test-results/newsletter-delivery/`. The Worker also exercises recovery from failed publication settings and newsletter reads.
- The [republication comparison](../../migration/remediation/G15h-republication.md) uses ports 37450 and 37451 on Ghost. Run `pnpm parity newsletter-delivery -t 'Owner republishes'` on each site. The Owner withdraws and republishes the same emailed post under Public and Nobody at both widths. Check the original two recipients after another reader subscribes. Changed mode adds an unsubscribed address to the observation. Compare the 16 private `republish-*` pairs for options, review, completion and Post analytics.
- Follow the accepted message's one-click link as an anonymous viewer. Admin shows that the reader keeps their default newsletter subscription. Send a subsequent free-only edition and verify the provider receives just the remaining free member on the selected newsletter. Addresses on the other newsletter, the reader who unsubscribed, the original opt-out and a complimentary subscriber are excluded. Changed mode inserts a stale recipient into the compared result and must fail at the provider-recipient assertion.
- The Author can read the failure but gets 403 on retry. The final tier-restricted edition reaches both remaining subscribers. Inspect the HTML and plaintext for each address. Both should include the opening paragraph. Only the Harbor Pass reader should see the text beyond the divider.
- The Worker-only check returns a controlled 429, verifies reuse of the submission identity on the automatic retry, then drops a provider response after recording the attempt. It verifies the unknown outcome blocks manual retry, shows a duplicate warning in the editor and remains unchanged when the job is replayed through Miniflare's Queue. The [Worker test](../../apps/worker/test/delivery.test.ts) interrupts the enqueue and awaits overlapping and repeated consumer calls.
- Compare four screenshot pairs at 1280 × 800 in ignored `packages/parity/test-results/newsletter-delivery/`. Compare the final review, active submission, partial failure and settled status. The Worker reports delivery from the editor. Ghost's publish flow hands off to Post analytics. Keep unsubscribe credentials and captures local. The test provider records submission and never sends mail.
- Source checks include `EmailService.retryEmail`, `BatchSendingService.sendBatch`, `MailgunClient.send`, `EmailRenderer.createUnsubscribeUrl` and `SendingStatusService.statusFor`. The scenarios reuse the retry and republish assertions in `ghost/test/e2e-api/admin/email-retry.test.ts`, the submit-failure and progress assertions in `clients/admin/src/posts/analytics/post-analytics.acceptance.test.tsx` and the one-click response in `ghost/test/e2e-frontend/members.test.js`.

## Compare newsletter audience and email preview

Run from the repository root with the [owner-session prerequisites](#compare-owner-sessions). Leave ports 2500–2502, 2510–2512 and 2520–2521 free and unset `PARITY_TARGET` and `PARITY_WORKER` for the reference runs. Each run creates a disposable local publication. The Ghost fixture uses complimentary tiers, synthetic Stripe keys routed to the existing loopback fake and a local Mailgun endpoint that counts and rejects delivery requests.

```powershell
pnpm parity test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts
pnpm parity test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts --mode changed
pnpm parity test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts
pnpm build
$env:PARITY_WORKER = "1"
try {
    pnpm parity test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts
    pnpm parity test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts --mode changed
    pnpm parity test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts
} finally { Remove-Item Env:PARITY_WORKER }
```

Each changed run should exit 1 with three failures. The checks insert the protected paragraph and a paid CTA into separate copies of the free HTML and substitute a successful Editor member lookup for the expected denial. Run again without `--mode changed` to verify recovery.

- [Newsletter preview](test/newsletter-preview.test.ts) compares recipient addresses and totals against two newsletters, with free members, complimentary members on different tiers and an unsubscribed member. It uses the same filter shape as Ghost's `getNewsletterRecipientFilter` and `getFullRecipientFilter` in `clients/admin-x-framework/src/utils/recipient-filter.ts`. In the editor, the chosen newsletter and tier must issue the scoped count request and show one subscriber. The audience check draws on `e2e/tests/admin/posts/publishing-to-segments.test.ts` and stops at final review.
- `EmailController.previewEmail` in `ghost/core/server/services/email-service/email-controller.js` and the tier cases in `ghost/test/e2e-api/admin/email-previews.test.js` cover preview rendering. Check title and custom subject, formatted text, inline and button destinations, newsletter-specific unsubscribe metadata and access to protected HTML and plaintext as free, paid, matching tier and other tier members. Check unauthenticated preview denial, validation, the saved draft and unchanged mailbox count.
- [Role checks](test/newsletter-roles.test.ts) verify Author and Editor access to preview, member directory denial, invalid parameters and a relative link with query and fragment. The Editor changes the audience without a member lookup. The Worker also checks that a public post starts with no specific tiers selected.
- [Email cards](test/newsletter-cards.test.ts) reopens saved Koenig cards, checks the sample name, status, formatted link and audience-specific buttons in HTML and plaintext, then checks the UUID preview, published page and keyed API for email-only content. The Worker also checks oversized documents and invalid links after personalization.
- Compare `ghost` and `worker` screenshots in ignored `packages/parity/test-results/newsletter-preview/`. The audience and desktop email preview are 1280 × 800. The phone frame is captured at 390 × 844. All browser requests stay local. Compare the selected newsletter and tier, subscriber count, subject, formatting, links, and the mobile paywall.

## Send a test newsletter without publishing

Use the [local delivery setup](#compare-newsletter-delivery) with Docker, Chrome and ports 37520 and 37521 free. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. The [paired test](test/newsletter-test-send.test.ts) uses the controlled clock fixture to count editions in MySQL and D1. It never triggers publication.

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-test-send.test.ts
        pnpm parity test/newsletter-test-send.test.ts --mode changed
        pnpm parity test/newsletter-test-send.test.ts
    }
} finally { Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue }
```

Expect five local submissions with distinct identities and no newsletter edition. The twelfth rapid POST returns 429. Preview GET still works. Changed mode copies the first observed identity over the second and should fail at **Distinct test message identities**. The [results](../../migration/remediation/G08f-test-send.md) cover the six staff roles, validation, draft and subscription checks. Keep messages, links and identifiers private.

## Send a draft test from the editor

To check recipient handling at the Admin API boundary, use the [test mailbox comparison](../../migration/remediation/G08h-proof-recipients.md#reproduce). It counts requests before the isolated receiver checks recipients, so a refused empty envelope can be distinguished from a request that never left the application.

Use the [local delivery setup](#compare-newsletter-delivery) with Docker, Chrome and ports 37530 and 37531 free. Start with `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. The [browser comparison](test/newsletter-editor-test.test.ts) uses a fresh publication per run with two newsletters, one free subscriber and a loopback receiver. The controlled clock fixture supplies an independent edition count.

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test.test.ts
        pnpm parity test/newsletter-editor-test.test.ts --mode changed
        pnpm parity test/newsletter-editor-test.test.ts
    }
} finally { Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue }
```

Expect one acceptance per width for the edited address and no delivery to the subscriber. Changed mode substitutes the first newsletter in the observed phone request and should fail at **Selected newsletter and audience**. Compare the [results](../../migration/remediation/G15e-test-send.md) with the local captures in `test-results/newsletter-editor-test/`. Keep screenshots and messages private.

## Edit a draft newsletter subject

Use the [local delivery setup](#compare-newsletter-delivery) with Chrome, Docker and ports 37532 and 37533 free. Start with `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. The [browser comparison](test/newsletter-editor-subject.test.ts) uses a saved draft, an Owner and the [loopback receiver](staff-mail.ts).

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-subject.test.ts
        pnpm parity test/newsletter-editor-subject.test.ts --mode changed
        pnpm parity test/newsletter-editor-subject.test.ts
    }
} finally { Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue }
```

Expect ten ordinary field updates, one correction after reopening Preview, one accepted local proof with the saved subject and no edition. Changed mode substitutes the title in a copy of the observed proof and should fail at **Saved proof subject**. Compare [the results](../../migration/remediation/G15e-subject.md) with the captures under `test-results/newsletter-editor-subject/`. Keep screenshots and messages private.

## Check refused draft subject saves

Use the [local delivery setup](#compare-newsletter-delivery), Docker, Chrome and ports 37534 and 37535. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. The [browser comparison](test/newsletter-editor-refusals.test.ts) holds an Owner’s subject PUT while another request changes or deletes the draft. For the validation case it extends only the first outbound subject to 301 characters so that the server can refuse it.

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-refusals.test.ts
        pnpm parity test/newsletter-editor-refusals.test.ts --mode changed
        pnpm parity test/newsletter-editor-refusals.test.ts
    }
} finally { Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue }
```

Expect one PUT for each collision and deletion, two for the validation and correction, one corrected local proof and no edition per width. Changed mode increments the observed deletion count and should fail at **PUT counts after collision and deletion**. Compare [the results](../../migration/remediation/G15e-refusals.md) with the private captures under `test-results/newsletter-editor-refusals/`.

## Check refused test emails in Preview

Use [local delivery](#compare-newsletter-delivery), Docker, Chrome and ports 37536 and 37537. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. The [browser comparison](test/newsletter-editor-test-refusals.test.ts) deletes one draft during a subject save and intercepts two test requests on a separate draft. Only the explicit retry can reach the loopback receiver.

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test-refusals.test.ts
        pnpm parity test/newsletter-editor-test-refusals.test.ts --mode changed
        pnpm parity test/newsletter-editor-test-refusals.test.ts
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

At each width expect four browser POSTs, one accepted test and zero editions. Changed mode substitutes another address in a copy of the observed retry. Both cases should fail at **Proof retry payload**. Compare [the results](../../migration/remediation/G15e-test-refusals.md) with the private captures under `test-results/newsletter-editor-test-refusals/`.

## Compare Test audiences in Email preview

Use [local delivery](#compare-newsletter-delivery), Docker, Chrome and ports 37570–37572 and 37580–37581. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. The [Owner comparison](test/newsletter-editor-test-audiences.test.ts) creates two tiers, a Harbor Pass draft and a second newsletter with one subscriber. Only the enabled publication uses the local Stripe fixture. Neither case requires payment.

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test-audiences.test.ts
        pnpm parity test/newsletter-editor-test-audiences.test.ts --mode changed
        pnpm parity test/newsletter-editor-test-audiences.test.ts
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

- [Paid memberships enabled](../../migration/remediation/G15e-test-audiences.md). Choose the audience at 1280 pixels. Ghost hides the selectors at 390, so resize after each choice for the phone checks. Expect four local proofs per width. Paid and Harbor Pass include the protected paragraph. Channel Pass and free omit it.
- [Paid memberships disabled](../../migration/remediation/G15e-free-preview.md). Open Email at each width and select Dockside Dispatch. Check that neither the header nor the phone options offer an audience or tier selector. Preview and Test use the free audience. Expect one local proof per width without the protected paragraph.

Changed mode adds Channel Pass to a copy of the final free POST in each case. Both should fail at **Test follows the selected preview audience**. Inspect the private captures under `test-results/newsletter-editor-test-audiences/`.

## Share a draft from Email preview

Use the [local delivery fixture](#compare-newsletter-delivery), Docker, Chrome and ports 37590–37592. Leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset. The [keyboard comparison](test/newsletter-editor-share.test.ts) replaces the page clipboard, rejects its first write at each width and keeps all links on the disposable publication.

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-share.test.ts -t 'selected Email'
        pnpm parity test/newsletter-editor-share.test.ts -t 'selected Email' --mode changed
        pnpm parity test/newsletter-editor-share.test.ts -t 'selected Email'
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Expect the copied address and the new tab to carry the same draft UUID and audience. Paid and Harbor Pass show the protected paragraph. Free, Channel Pass and the return to free omit it. Select at desktop width before resizing because Ghost hides the selectors on phones. An invalid Test address exercises overlapping notifications without sending a request. Both sites should keep the draft private at its slug and create no edition or delivery.

Changed mode adds Channel Pass to a copy of the last free article URL at 390 pixels. Expect **Opened preview follows the selected audience** to fail. Inspect captures in `test-results/newsletter-editor-share/` and keep the draft links private. See the [paired results and limits](../../migration/remediation/G15e-share.md).

## Share a draft from Web preview

Use the [same setup and clipboard substitute](#share-a-draft-from-email-preview). Run the [Web comparison](test/newsletter-editor-share.test.ts) on Ghost first. The final command checks both Web and Email.

```powershell
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-share.test.ts -t 'selected Web'
        pnpm parity test/newsletter-editor-share.test.ts -t 'selected Web' --mode changed
        pnpm parity test/newsletter-editor-share.test.ts
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Compare the Web frame, copied address and new tab for free, public visitor, paid, Harbor Pass, Channel Pass and free again. Only paid and Harbor Pass should show the protected paragraph. Choose at 1280 pixels before resizing to 390. Switch to Email and back after Public visitor and each tier. Expect free after the visitor and the same tier after either tier selection.

Changed mode substitutes anonymous for free in a copy of the first Email preview query after Public visitor. Expect **Email audience after Web preview** to fail. The request itself stays unchanged. Keep the links and captures under `test-results/newsletter-editor-web-share/` private. See the [paired results and limits](../../migration/remediation/G15e-web-share.md).

## Compare newsletter performance

```powershell
node reference/checkout.mjs
pnpm parity newsletter-analytics
pnpm parity newsletter-analytics --mode changed
pnpm parity newsletter-analytics
pnpm build
$env:PARITY_WORKER = '1'
try {
    pnpm parity newsletter-analytics
    pnpm parity newsletter-analytics --mode changed
    pnpm parity newsletter-analytics
} finally {
    Remove-Item Env:PARITY_WORKER
}
```

- Publish one edition to four synthetic subscribers. Read the submitted email before replay. Both publications should report four submissions with zero deliveries, opens and failures. The loopback mailbox records each accepted submission and sends no external mail. [Shared test](test/newsletter-analytics.test.ts)
- Replay twelve delivery and open events against the captured submissions. Ghost polls the loopback Mailgun Events API through the installed newsletter analytics service. The Worker receives the equivalent events at its authenticated provider endpoint and denies an event without the provider credential. Repeated deliveries and opens count once per recipient. A temporary failure does not increase the permanent failure count. Expect four sent, three delivered, two opened and one failed. [Mail fixture](staff-mail.ts) · [Ghost poll](ghost-newsletter-analytics.cjs)
- Follow four links extracted from two real recipient messages with external redirects disabled. Two readers click the timetable and one of them also clicks the pier map. The first reader clicks the timetable twice. A third reader makes a HEAD request. Expect two distinct readers per edition and counts of two and one for the two links. The split newsletter stats and the post rankings report 50% opens and clicks. The combined legacy SQLite endpoint truncates both fractional rates to zero. Changed mode reports a third open and must fail at the open total.
- Anonymous HTTP requests to the Admin reports return 403. In the restored run, compare the post summary and the publication's **Avg. open rate** and **Avg. click rate** tabs. The ranking shows four sent and 50% in each rate column. Match the `ghost` and `worker` screenshots at 1280 × 800 in ignored `packages/parity/test-results/newsletter-analytics/`. Keep message IDs, tracking links and provider credentials local.
- After capturing the reports, follow the second timetable placement from the first reader's message, then follow it again. Its own redirect row goes from zero to one click and holds at one. The first timetable placement stays at two clicks, the pier map at one, and the edition at two unique readers.
- On the Worker, reopen the post from the ranking and check that the two timetable rows combine to three in the display. End the staff session and wait for the next poll. The post title, report and destination list must disappear. Keep session cookies and captured messages out of published evidence.
- Run `pnpm parity publication-analytics` on each target to compare permissions. Each of the six staff roles can read newsletter statistics. Only Owners and Administrators can browse link destinations. Anonymous requests return 403.
- The comparison follows Ghost's recipient aggregation and failure recovery in `ghost/test/integration/services/email-analytics/jobs.test.ts`, link counts and filters in `ghost/test/e2e-api/admin/links.test.js`, and newsletter Admin assertions in `clients/admin/src/posts/analytics/post-analytics.acceptance.test.tsx` and `clients/admin/src/analytics/analytics.acceptance.test.tsx`.

## Compare published post queries

Check the [repeated order terms](../../migration/remediation/G01c-order.md#reproduce) and [metadata title filters](../../migration/remediation/G01c-metadata.md#reproduce) in the dedicated NQL modes with the pinned builder.

Use the installed `@tryghost/content-api` 1.12.16 with `version: "v6.0"`. Leave port 2398 free and start with both target variables unset. The [shared client test](test/content-client.test.ts) changes the origin and publication key. It checks IDs, UUIDs and times against the same publication's Admin responses. Keep all three credentials (owner password, session cookie and saved preview link) out of logs and reports.

```powershell
pnpm parity content-client
pnpm parity content-client --mode changed
pnpm parity content-client
pnpm build
$env:PARITY_WORKER = "1"
try {
    pnpm parity content-client
    pnpm parity content-client --mode changed
    pnpm parity content-client
} finally {
    Remove-Item Env:PARITY_WORKER
}
```

Only the two changed runs should fail. Each removes the UUID from a copy of the published response. Expect `Default published shape includes the saved UUID`. A transport error or setup failure does not prove detection.

- Query four published posts sharing a tag. Two pairs have tied publication dates. A draft and a page carry the same tag. Check the filtered total and exact page boundaries under default, explicit and slug-list ordering. Exercise grouped alternatives, negation, primary relations, nullable metadata and date comparisons. Repeated relative dates bypass the Worker cache.
- Compare browse, ID and slug projections, HTML and plaintext, authors and tags, tiers and the zero-feedback score. Test a custom excerpt with a preview divider. Check for hidden text on members-only and paid posts even when `access` is absent. A slug projection without `id` or `url` can omit relations that the same browse returns.
- Check 400, 401, 403, 404 and 422 error bodies, including the client error name and message. Use the publication HTTP listener for cross-origin OPTIONS, GET and HEAD. Miniflare's internal worker proxy rejects foreign origins before dispatch.
- Warm the permalink and the two projected API URLs, then restrict and withdraw the article. A second local Worker reads the same D1 database. Require fresh visibility on each transition and cache hits on repeated successful static reads. A saved UUID still opens an uncached draft preview with simulated access. The public posts endpoint no longer returns that draft.

The cases follow `ghost/test/e2e-api/content/posts.test.js`, `ghost/test/legacy/api/content/posts.test.js` and `ghost/test/e2e-frontend/preview-routes.test.js`. Run `pnpm --filter @ghostflare/database test content-query reading-time` for the [D1 boundaries](../database/README.md#published-post-queries).

## Compare Admin API credentials

Run the [two token scenarios](test/admin-tokens.test.ts) from the repository root. Keep loopback ports 2530 and 2531 free for the reference. Docker, Chrome and the installed workspace dependencies are required. Each scenario creates and removes its own publication. Leave credentials, cookies, raw responses and mailbox contents local.

```powershell
Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
pnpm parity admin-tokens
pnpm parity admin-tokens --mode changed
pnpm parity admin-tokens
pnpm build
$env:PARITY_WORKER = "1"
try {
    pnpm parity admin-tokens
    pnpm parity admin-tokens --mode changed
    pnpm parity admin-tokens
} finally {
    Remove-Item Env:PARITY_WORKER
}
```

In this sequence only changed mode should fail. It substitutes 200 for 403 on a copy of the demoted writer's response. Check for `Demoted staff token member-directory status`. Both restored runs must pass.

The integration case also reads [refresh actions](../../migration/remediation/G02b-refresh-actor.md) for both keys before and after rotation. Use `pnpm parity admin-tokens --mode strict` to require private JSON lists and the Owner’s attribution. The Worker currently returns four 404s. An ordinary run checks that exact gap and keeps the credential assertions. The separate `changed-actor` and `changed-sibling` modes must fail individually.

- Start with `ghost/test/e2e-api/admin/integrations.test.js` and `invites.test.js`. Issue a custom integration's two keys. Use unmodified `@tryghost/admin-api` 1.14.17 to create a draft and `@tryghost/content-api` 1.12.16 for public reads. Verify the default byline, invitation effects in the local mailbox, denied settings edits and distinct errors for current user and personal key access. Rotate the Admin secret, then delete the integration. Check both keys again and confirm the draft survives.
- Follow `api-tokens.test.js` and `key-authentication.test.js` in the same directory. Use the staff member's own key with the Admin client. Reuse one signed request credential as the writer moves from Author to Administrator to Editor. Compare the user, settings write, access to integration keys and member directory at each step. Check the three protected operations even with an Owner token. Verify that key rotation and browser logout have different effects.
- Token requests use an independent HTTP client with no cookie jar. Two explicit mixed-credential controls send a staff token or a malformed header alongside a separate Owner session. Check that neither request borrows the Owner's access. Validate the unversioned Admin audience, scoped v2, v3, v4 and canary routes, expired or incorrectly signed requests, wrong key types and repeated public keys. Only publication-specific IDs, timestamps and credentials vary.

See the [middleware checks](../../apps/worker/test/admin-token.test.ts), [D1 checks](../database/test/api-keys.test.ts) and [open limits](../../migration/gaps.md#g02).

## Compare Admin client post edits

Run these three comparisons from the repository root with Docker, Chrome and the frozen workspace install. The reference fixtures use loopback ports 2532–2537. Each publication issues its own keys. The unmodified `@tryghost/admin-api` 1.14.17 client uses version `v6.0` and has no browser cookies. Keep keys, requests and mailbox contents private.

```powershell
Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
pnpm parity admin-client
pnpm parity admin-client --mode changed
pnpm parity admin-client
pnpm build
$env:PARITY_WORKER = "1"
try {
    pnpm parity admin-client
    pnpm parity admin-client --mode changed
    pnpm parity admin-client
} finally {
    Remove-Item Env:PARITY_WORKER
}
```

Follow the creation, update and collision cases in `ghost/test/e2e-api/admin/posts.test.ts` and the publication transitions in `e2e/tests/admin/posts/publishing.test.ts`. IDs, credentials, origins and revision times come from each publication. Compare them across reads on the same target.

| Scenario                                                      | Expected outcome                                                                                                                                                                                                                                                                                                                                     | Failure in changed mode                                                |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [Publish and withdraw](test/admin-client.test.ts)             | Create and revise a draft, publish, edit the live post and withdraw. Check each response, a fresh client read, the Owner editor, the anonymous permalink, homepage and Content API browse and slug reads. Repeated successful Worker reads must hit the cache. Withdrawal removes the post from both listings and returns 404 on both detail routes. | Substitute the previous paragraph in a copy of the live edit response. |
| [Input and returned formats](test/admin-client-input.test.ts) | Import plain paragraphs, keep the URL on a title change, replace the body and publish a returned object. Compare default, Lexical, HTML and plain text responses. Check invalid creates, then clear the live body and reopen it.                                                                                                                     | Delete the requested HTML from a copy of the browse result.            |
| [Rejected edits](test/admin-client-errors.test.ts)            | Compare missing and malformed timestamps, invalid Lexical documents, a stale title, a stale publish and two denied Author edits. Check an unchanged retry and reread after each refusal.                                                                                                                                                             | Substitute 200 for the stale edit's 409.                               |

The client exposes the fields of the first Ghost error and discards the HTTP response. Replay each rejected PUT separately with the SDK token helper to verify status, private JSON, the error body and absence of cache invalidation. The competing writer waits for the next second because the reference can issue identical timestamps within one second. See [revision limits](../../migration/gaps.md#g01), [document limits](../../migration/gaps.md#g03) and [remaining API cases](../../migration/gaps.md#g12).

## Compare duplicate draft slugs

Run the [shared checks](test/draft-slugs.test.ts) from the repository root with Docker, Chrome, the frozen install and a current Worker build. Keep loopback ports 2727 and 31057–31058 free. Each owner fixture starts with a separate publication. The unchanged integration client receives its own publication-issued key.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/draft-slugs.test.ts --mode changed --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/draft-slugs.test.ts --reporter=verbose
done
```

Expect three failures in changed mode. The checks substitute `-32` for the 33rd saved slug in both collections and the previous suffix for the integration’s published slug. The ordinary run must pass all three. See the [expected sequence, stale write and limits](../../migration/remediation/G12d-draft-slugs.md).

## Compare draft title edits

For a draft with two saved versions, use the [history preview comparison](../../migration/remediation/G15c-saved-preview.md#reproduce). It checks the stored snapshots separately from the Admin read and never restores the older version. The [backup refusal comparison](../../migration/remediation/G11c-backup-refusal.md#reproduce) uses a disposable publication to check an older snapshot after the live title changes. Keep all snapshots private.

Run from the root with Docker, Chrome, a frozen install and ports 31061, 31063 and 31064 free. The two fixtures create disposable publications. Use ports 2530 and 2531 for the separate [credential checks](test/admin-tokens.test.ts).

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/title-only-drafts.test.ts test/editor-draft-slugs.test.ts --mode changed --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/title-only-drafts.test.ts test/editor-draft-slugs.test.ts test/admin-tokens.test.ts --reporter=verbose
done
```

[Title-only API edits](test/title-only-drafts.test.ts) keep the old address. The [editor](test/editor-draft-slugs.test.ts) submits a slug with the changed title. Check the first save, another rename before reload, a fresh editor and publication. The failed suggestion case also checks a body-only save after recovery. Compare the 16 draft and public pairs under `packages/parity/test-results/editor-draft-slugs/` locally.

Expect three failures in changed mode. The API comparisons substitute a suffixed address after the stale request for both resources. The editor comparison removes the suffix from the occupied page’s submitted slug. Normal mode must pass. See [results and limits](../../migration/remediation/G12d-title-edits.md).

## Compare publication webhooks

Compare [public tag creation](../../migration/remediation/G09e-public-tag-delivery.md#reproduce) and [a public rename](../../migration/remediation/G09e-public-tag-rename.md#reproduce) with separate registrations on the local receiver. The rename check uses 28573–28574. Check the signed bytes, previous fields and receipt before removing the edit registration.

Run from the repository root with Docker and the frozen workspace install. Leave loopback ports 2393, 2394 and 2538 free. The [receiver](webhook-receiver.ts) runs beside [disposable Ghost](webhook-ghost-target.ts) in its network namespace, then on a temporary loopback port for the Worker. The [management test](test/webhook-permissions.test.ts) registers destinations without sending any posts. Keep raw captures private.

```powershell
Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
pnpm parity publication-webhooks webhook-permissions
pnpm parity publication-webhooks webhook-permissions --mode changed
pnpm parity publication-webhooks webhook-permissions
pnpm build
$env:PARITY_WORKER = "1"
try {
    pnpm parity publication-webhooks webhook-permissions
    pnpm parity publication-webhooks webhook-permissions --mode changed
    pnpm parity publication-webhooks webhook-permissions
} finally {
    Remove-Item Env:PARITY_WORKER
}
```

The [delivery checks](test/publication-webhooks.test.ts) follow `ghost/test/e2e-webhooks/posts.test.js` and `ghost/test/integration/services/webhook-request.test.ts`. Check each event against the saved post on that publication. IDs, dates, origins and keys come from its own responses. Recompute the signature from the exact UTF-8 body followed by the timestamp. Compare the post fields, previous values, revision sequence, public URL and receipt history. A body edit includes the previous HTML and the new plain text in `previous`.

With Ghost's `security.allowWebhookInternalIPs` and the Worker's `WEBHOOK_ALLOW_INTERNAL` enabled, a slow endpoint times out, 503 leaves a destination available for a later update and 410 removes it. Explicitly deleted destinations get no delivery. With the flags off, Ghost's development configuration still accepts the local receiver. Both targets keep a 410 destination with an error and null status, and deliver again on republication.

Also compare a delayed response body after 200 headers with a delay before any headers. Both record a timeout. Only the former records 200 in the alternate mode. Resubmit the full Admin post, change the canonical URL, then delete the post. The withdrawal and deletion events must agree on the last live values. An integration cleared with `webhooks: []` gets no further events.

The permission cases follow `ghost/test/e2e-api/admin/webhooks.test.js` and `ghost/test/legacy/api/admin/webhooks.test.js`. Each integration key controls only its own registrations. Renaming a populated integration preserves its keys and webhook. Changed mode substitutes the wrong withdrawal event and integration ID in the comparisons. Expect those two assertions to fail, then rerun in normal mode. See [G09](../../migration/gaps.md#g09).

## What must match

The checks use the [pinned tests](https://github.com/TryGhost/Ghost/tree/a52d8d396e3f39618fc704244f0bf5e925f25dd5) as follows.

| Upstream test                                                                                     | Shared assertion                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ghost/test/e2e-api/admin/session.test.js` and `ghost/test/e2e-api/admin/posts.test.ts`           | Owner setup and session creation return 201. A draft POST returns 201. The staff session reads the post. Anonymous Admin access returns 403 with `NoPermissionError`.                                                                                                                                                            |
| `e2e/tests/admin/posts/editor.test.ts`                                                            | Wait for the staff API to return the saved title and complete Lexical paragraph before checking draft privacy. The public page and keyed slug read return 404. Neither the title nor the body appears in the three denial responses.                                                                                             |
| `e2e/tests/admin/posts/publishing.test.ts`                                                        | Confirm immediate publication, a 200 PUT with wildcard invalidation, the Posts confirmation and a published staff read with the original paragraph and null email. A separate anonymous browser sees the heading, paragraph and canonical URL. The fixture exercises web-only publishing without the upstream newsletter choice. |
| `ghost/test/e2e-frontend/rendered-content.test.js` and `ghost/test/e2e-api/content/posts.test.js` | Compare the complete paragraph HTML in the response and the full Content API read. Exclude editor formats. With `fields=title,url` require exactly `slug`, `title` and `url`. This covers the upstream case where losing the ID during field selection could yield a `/404/` URL.                                                |

Each run creates a random owner password and uses the publication's own staff cookies and homepage Content API key. Keep these values and raw documents out of reports. The two browser contexts use 1280 × 800 viewports. Anonymous HTTP reads carry no cookies. Compare the exact URL built from the supplied origin and fixed slug. Check the generated ID across writes and reads within each run. Require the same publication instant with Admin's `Z` and Content's `+00:00` encodings. No IDs or wall-clock values are shared across publications.

See the [Phase 4 results](../../migration/sessions/phase-4.md) for reference evidence and remaining checks.

## Hide and show a question on Source

Follow the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2939 and 2940 free. The [comparison](test/source-moderation.test.ts) uses a public Source article, **All members**, two free subscribers and the local mailbox. The owner signs in only to Admin.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Hide and show a question on Source"
pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Follow the question snippet on the reported answer in Admin. Open **View on post** on the question. After the highlight fades, choose **Hide comment** and then **Show comment** on the question in the same Source tab. Compare the owner, menu, guest and both subscribers before, between and after those actions in `test-results/question-moderation/`. Match the viewer, stage and width across all three clients.

Changed mode substitutes the old count, dims the entire thread and drops both reply IDs from the observation after Show. Expect three failures per width. See the [paired observations and limits](../../migration/remediation/G15d-question-moderation.md).

## Return to a hidden question on Source

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2941–2944 free. The [two comparisons](test/source-moderation.test.ts) run on separate public Source articles. Each has a question, a reported answer with two links and a published response. The owner signs in only to Admin. Both subscribers can comment under **All members**. Use the isolated mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Return to a hidden question"
pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

[Hide the question](#hide-and-show-a-question-on-source) on Source. On the first article visit its plain address. On the second reload the question link. Open the question menu, choose **Show comment** and reload each address. Match client, width and scene under `test-results/show-question-plain/` and `test-results/show-question-link/`. Compare the owner’s initial view, menu, restored discussion and reload with fresh visits by the guest and both subscribers.

Changed mode alters the count, dimming, hidden text, notice, returned reply IDs and highlights on disposable observations. Expect nine failed assertions per case at each width. See [the results and limits](../../migration/remediation/G15d-revisit-question.md).

## Revisit hidden questions without replies

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2945–2948 free. The [browser cases](test/hidden-questions.test.ts) use separate public articles under **All members**. Two free subscribers use the local mailbox. The owner signs in only to Admin.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Revisit a hidden question"
pnpm parity test/hidden-questions.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/hidden-questions.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/hidden-questions.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

On Source, hide “Which pier?” on its own and below “Which day?”. Visit the plain article again, choose **Show comment** and reload. Under `test-results/hidden-questions/`, match the case (`only` or `pair`), viewer, stage and width across `packaged`, `ghost` and `worker`. Compare the owner's menu and question with the guest and both subscribers on fresh visits.

Changed mode drops the hidden question from the staff view, substitutes stale counts twice, reverses the guest invitation, exposes text in a copy of the author's detail response and changes the observed Show status. Expect six failed assertions per case at each width. See [results and limits](../../migration/remediation/G15d-hidden-questions.md).

## Reload a hidden question link without replies

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2963–2966 free. The [two cases](test/hidden-questions.test.ts) use the same public Source articles, All members policy and local mailbox as the [plain visits](#revisit-hidden-questions-without-replies).

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Reload a hidden question link"
pnpm parity test/hidden-questions.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/hidden-questions.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/hidden-questions.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

As the owner signed in only to Admin, open the link to “Which pier?” and choose **Hide comment**. Reload that link. Expect the unavailable notice and either zero questions or just “Which day?”. Open the article without the fragment in a second tab, choose **Show comment** and reload the first tab. Only “Which pier?” should be highlighted. Check the link as a guest and as both free subscribers before and after Show.

Changed mode adds an inverted notice and a missing highlight to the six changes above. Expect eight failures per case at each width. Under `test-results/hidden-question-links/` compare the same question set, viewer, stage and width for `packaged`, `ghost` and `worker`. The `-notice` and `-highlight` captures precede manual centering of the discussion. See [results and limits](../../migration/remediation/G15d-hidden-question-links.md).

## Restore the only answer before its hidden question

Follow the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2967 and 2968 free. The [comparison](test/hidden-only-answer.test.ts) uses a public Source article under **All members** at each width. One free subscriber asks “Which pier?” and a second replies “The east pier.” Sign-in messages stay in the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/hidden-only-answer.test.ts --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/hidden-only-answer.test.ts --mode changed --reporter=verbose
    pnpm parity test/hidden-only-answer.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

As the owner signed in only to Admin, hide the question, then the answer. Reload the article without a fragment. Both dimmed messages should remain available to the owner at zero comments. Choose **Show comment** on the answer. On a fresh visit the guest and subscribers should see the answer below “This comment has been hidden.” Show the question too and check that both messages return in order.

The commands run both restoration orders on separate publications. Only changed mode should fail. For the answer first, expect seven failures per width for the staff rows, guest invitation, hidden answer detail, two Show responses, public count and question placeholder. Match the `packaged`, `ghost` and `worker` captures in `test-results/hidden-only-answer/` by viewer, stage and width. The `menu` captures precede each action, `live` follows it in the same tab and `owner` shows a fresh visit. See [results and limits](../../migration/remediation/G15d-hidden-only-answer.md).

## Restore the question before its only answer

Use the [same setup and commands](#restore-the-only-answer-before-its-hidden-question). To select just this order, add `-t "Show the hidden question"` to each parity command. After hiding both messages and reloading the plain article, choose **Show comment** on the question. In the Admin API the PUT returns no replies. The next GET returns the hidden answer. The owner can still open its menu and restore it without reloading. Until then, the guest and both subscribers see one question and no reply or placeholder.

Changed mode should detect nine differences per width. In addition to the seven checks above, it adds a reply to the observed PUT and drops the reply from the GET. Compare the captures in `test-results/question-first/`, especially `live-question-shown`, `guest-question-shown` and `menu-restored`. See the [request comparison and reproduction steps](../../migration/remediation/G15d-question-first.md).

## Moderate an answer by keyboard

Use the [same setup and commands](#restore-the-only-answer-before-its-hidden-question), adding `-t "by keyboard"` to select this case. The [keyboard comparison](moderation-keyboard.ts) uses Tab from the article, with no click or scripted focus on the controls. On a published answer, follow the timestamp, Like, Dislike, Reply and the ellipsis. On the hidden answer the ellipsis follows the timestamp directly.

Open with Enter. Tab through **Copy link** when offered, **View in admin** and **Hide comment** or **Show comment**. Press Escape, then Shift+Tab and Enter to reopen. Tab to the last action again and press Enter. Check focus after each dismissal, each request, fresh visitor views and both subscribers’ ability to comment.

In changed mode expect ten failures per width. Each action changes the observed clipping and the focus results after Escape and activation. Four more changes affect the public count, guest placeholder, hidden answer detail and restored staff detail. Restore normal mode and match `packaged`, `ghost` and `worker` captures in `test-results/moderation-keyboard/` by width and scene. The [results](../../migration/remediation/G15d-moderation-keyboard.md) separate the browser’s accessible names from spoken output.

## Pin and unpin a published question on Source

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2949 and 2950 free. The [browser comparison](test/pin-question.test.ts) uses two free subscribers, a guest and an owner signed in only to Admin. The article is public with **All members** selected. Sign-in messages stay in the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/pin-question.test.ts -t "Pin a question" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/pin-question.test.ts -t "Pin a question" --mode changed --reporter=verbose
    pnpm parity test/pin-question.test.ts -t "Pin a question" --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

In **Best**, pin “Which pier?” above “Which day?”. Reload and unpin it from its menu. Pin it again and unpin it from the byline. Compare both replies, the two links and the report throughout. Under `test-results/pin-question/`, match each stage, viewer and width across `packaged`, `ghost` and `worker`. Compare `unpin-label-1280` on hover and `unpin-label-390` after Tab.

Changed mode reverses two observed orders, flips four saved pin values, removes the guest label and changes one subscriber’s question detail. Expect eight failed assertions per width followed by a clean run in normal mode. See [results and limits](../../migration/remediation/G15d-pin-question.md).

## Hide and restore a pinned question on Source

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2951 and 2952 free. The [comparison](test/pin-question.test.ts) uses the same two public questions as the [pin comparison](#pin-and-unpin-a-published-question-on-source). The owner signs in only to Admin. Both subscribers use the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/pin-question.test.ts -t "Hide a pinned" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/pin-question.test.ts -t "Hide a pinned" --mode changed --reporter=verbose
    pnpm parity test/pin-question.test.ts -t "Hide a pinned" --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Pin “Which pier?” in **Best**, hide it, reopen the plain article, choose **Show comment** and reload. Under `test-results/hidden-pin/`, compare the same viewer, stage and width across `packaged`, `ghost` and `worker`. Check the owner’s dimmed first question and the readers’ second-place placeholder. Both replies stay visible.

Expect 11 deliberate failures at each width in changed mode. The test reverses three orders, changes three label counts, flips the pin on four staff responses and removes it from one subscriber’s detail. Repeat without changed mode for the [restored results](../../migration/remediation/G15d-hidden-pin.md).

## Change the pin on a hidden Source question

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2949–2958 free for the full file. The [hidden pin case](test/pin-question.test.ts) uses 2953 and 2954 and two questions in **Best** under **All members**. The owner signs in only to Admin. Two free subscribers use the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/pin-question.test.ts -t "Change the pin" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/pin-question.test.ts -t "Change the pin" --mode changed --reporter=verbose
    pnpm parity test/pin-question.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Pin and hide “Which pier?”, unpin it, reopen the plain article and pin it again while hidden. Choose **Show comment** and reload. Compare the same viewer and width under `test-results/change-hidden-pin/` across `packaged`, `ghost` and `worker`. In `owner-unpinned-hidden` and `owner-return` the dimmed question follows “Which day?”. In `owner-repinned-hidden` it comes first. The guest and both subscribers still see a placeholder second with both replies.

Expect 17 deliberate failures per width in changed mode. Five reverse the order, five change label counts and seven change a returned pin value. The restored run includes all five pin cases. See the [results and limits](../../migration/remediation/G15d-change-hidden-pin.md).

## Repeat one of two published pins on Source

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2949–2958 free. The [two-pin case](test/pin-question.test.ts) uses 2955 and 2956. The owner signs in only to Admin. Two free subscribers use the local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/pin-question.test.ts -t "Repeat the first" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/pin-question.test.ts -t "Repeat the first" --mode changed --reporter=verbose
    pnpm parity test/pin-question.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

In **Best**, pin “Which day?” and then “Which pier?” at least a second apart. Wait another second. Send the first pin again through the Admin API and reload. Compare the same viewer and width in `test-results/two-pins/` across `packaged`, `ghost` and `worker`. In `owner-both` and `owner-repeat`, “Which pier?” should lead with both replies and both questions should have pins. Remove its pin from the menu. In `owner-remaining`, only “Which day?” should have a pin. Activate that label to remove it and reload.

Expect 14 deliberate failures per width in changed mode. Four reverse the order, three change a label count and seven change a returned pin. The restored run includes all five pin cases. See the [results and limits](../../migration/remediation/G15d-two-pins.md).

## Sort a hidden pin on Source

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2949–2958 free. The [sorting case](test/pin-question.test.ts) uses 2957 and 2958. The owner signs in only to Admin. The two free subscribers use separate sessions and a local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
pnpm parity test/pin-question.test.ts -t "Sort a hidden pin" --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/pin-question.test.ts -t "Sort a hidden pin" --mode changed --reporter=verbose
    pnpm parity test/pin-question.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

In **Best**, pin and hide “Which pier?” above “Which day?”. As the owner, guest and each subscriber select **Newest**, **Oldest** and **Best** in turn. Wait for each result. Compare the same viewer and width under `test-results/sort-hidden-pin/` across `packaged`, `ghost` and `worker`. Only the owner sees the dimmed question first in all three orders with a pin and **Show comment**. The reader placeholder leads only in **Oldest**. Show the question and reload.

Expect 20 deliberate failures per width in changed mode. Twelve reverse the sorted question IDs, two reverse the displayed order, one removes the guest label and five flip returned pin values. Repeat without changed mode for the [restored results](../../migration/remediation/G15d-sort-hidden-pin.md).

## Return to a hidden last reply on Source

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2959 and 2960 free. The [browser comparison](test/source-moderation.test.ts) uses a public article, a staff owner, two free subscribers and a guest. All sign-in messages stay local.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Return to a hidden last reply"
pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

Hide “Thank you.” from its menu on Source. Open the article without the fragment. The staff owner should see a dimmed reply beneath the two-link answer with **Show comment** available. Readers should see just the question and answer. After Show and reload, expect all three messages. Compare the same viewer, width and stage under `test-results/show-response-plain/` across `packaged`, `ghost` and `worker`.

Changed mode introduces seven differences at each width. It changes the count after Hide, the notice and text on return, and the highlight and notice both after Show and after reload. Run without changed mode for the [restored results](../../migration/remediation/G15d-return-last-reply.md).

## Reload a hidden last reply link on Source

Use the [local Comments UI setup](#compare-a-saved-comment-and-its-author-menu) through `pnpm build`. Keep `$client` and leave ports 2961 and 2962 free. The [comparison](test/source-moderation.test.ts) uses fresh public Source articles under All members and a local mailbox.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
$case = "Reload the hidden last reply link"
pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
try {
  $env:PARITY_COMMENTS_BUNDLE = (Resolve-Path "$client/clients/comments-ui/umd/comments-ui.min.js").Path
  foreach ($site in "0", "1") {
    $env:PARITY_WORKER = $site
    pnpm parity test/source-moderation.test.ts -t $case --mode changed --reporter=verbose
    pnpm parity test/source-moderation.test.ts -t $case --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
}
```

As the owner signed in only to Admin, follow **View on post** to “Thank you.” Hide the reply and reload its link. Expect an unavailable notice and just the question and answer. Open the plain article in a second tab and choose **Show comment** on the dimmed reply. Reload the first tab to see only “Thank you.” highlighted. Check the same link as a guest and as both subscribers.

In changed mode expect nine failures per width. The checks alter the count after Hide, the notice and text on each hidden visit, and the notice and highlight after Show and after the final reload. The ordinary runs save captures under `test-results/show-response-link/`. Compare the same viewer, stage and width for `packaged`, `ghost` and `worker`. See the [paired results and limits](../../migration/remediation/G15d-hidden-reply-link.md).
