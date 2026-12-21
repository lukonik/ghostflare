# Phase 7 · Migration batches

2026-12-21 · **complete** · All 26 issues (#18–43) verified on main

## Batch 1 · Editorial roles

**Verified [#18](https://github.com/lukonik/ghostflare/issues/18#issuecomment-7883017865) on [main at c2e560b](https://github.com/lukonik/ghostflare/commit/c2e560b3d57a4d0ba36427467f01f4ea60a2c79f).** This batch covers the invitation and role changes on the same publication. The staff editor, post ownership checks and same-email member all depended on those fixtures. No other ticket was included.

Preflight matched the [Phase 6 handoff](phase-6.md) at `f418aae`. Issues #1–17 were closed as completed with work on main. The only blocker for #18 was #17. The clean reference matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The CLI was signed out. The verified owner connector read the native dependency endpoints and published the reviewed tree against its expected parent. The fetched commit matched the index. GitHub confirmed one evidence comment and closure as completed.

### Results

The [manifest](../manifest.json) records ports of the staff and editorial rules in `ghost` and the affected screens in `clients/admin`. Better Auth and a [D1 batch](../../packages/database/src/staff.ts) replace the credential and invitation transaction. Apply [migration 0006](../../packages/database/migrations/0006_staff_invites.sql) on a disposable local publication. The test runner applies it automatically.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Invite and accept in Admin](../../packages/parity/test/staff-invites.test.ts) | The owner selected Contributor. POST returned 201 and the isolated mailbox received the signup link. The disabled email matched the invitation. Acceptance returned 200 and the first session 201. Reusing an accepted link returned 404 in the API case. |
| Contributor actions | Chrome created the invitee's draft with 201 and saved a title revision by keyboard. Save and Preview were available. Publish was absent. Attempted publication and edits of the owner's draft returned 403 without changing the saved versions. Direct staff reads of the other draft returned 200. The writer filter returned only the invitee's own work. |
| Role change and member isolation | The owner changed Contributor to Author with 200. The next identity read showed Author on the same staff cookie. The reopened editor enabled Publish. The PUT returned 200 with wildcard invalidation. The article and keyed Content API used the invited writer's slug, distinct from the owner's despite a shared first name. A free member at the same email kept their original member identity and free access and got 403 for the staff draft. |
| [Role and ownership checks](../../packages/parity/test/editorial-permissions.test.ts) | The Contributor could upload an image, change their own draft's visibility and delete it, but could not impersonate another writer. The Author could publish their own post and could not change its visibility. Demotion immediately prevented withdrawal and deletion. Super Editor and Editor could revise another writer's draft. Editor reassigned the primary writer and invited a Contributor but could not invite an Administrator. Administrator could activate Source but could not demote the owner. After logout the staff identity returned 403. |
| Sensitivity | On both targets, replacing a denied status with 200 in a disposable comparison failed at Contributor publication and demoted withdrawal. Normal runs passed again. The stored drafts and publications were never changed by the injected result. |

### Review and limits

Independent review cleared the fixes for incomplete directory pages, accidental replacement of an existing invitation, stale resend, ignored suspension requests and conflicting author slugs. The Worker regression requested one record per page from the real API. An Editor could not overwrite a second-page Administrator invitation. The owner could revoke it. Resending another invitation after revocation stopped on the original ID's 404 and made no POST. The [D1 tests](../../packages/database/test/staff.test.ts) covered upgrade from an existing owner, competing acceptances, stale sender privileges, failed credential insertion, pending, expired, replaced and revoked invitations. A [version guard](../../packages/database/test/posts.test.ts) rejected deletion after reassignment.

Independent visual review compared five 1280 × 720 pairs in ignored `packages/parity/test-results/staff-invites/`. The invite and role dialogs originally opened at the top left. Positioning, the invitation confirmation, signup alignment and Contributor Save were corrected. The final captures waited for the editor body and controls. Both showed Save without Publish for Contributor and Publish for Author. External resources were blocked and Ghost's preloaded font stylesheet was served empty. Its logo failed to load. Worker branding, settings navigation, the shorter role-only profile, editor spacing, focus and controls still differ. Mobile Admin and the full profile workflow remain unchecked.

See [G02](../gaps.md#g02) for the reproduced Author creation error with explicit visibility, the refused integration-role assignment and omitted permission arrays. The Worker refuses a mixed suspension write with 422. Multiple authors and archives remain under #22, wider Admin parity under #30 and token behavior under #40. An open editor may show its existing controls until re-entry. Each API request resolves the current role. Concurrent different signups competing for one slug, hosted D1, configured seat limits and external mail remain unverified. No new exception was approved.

The client had no named role selector. All 14 project definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the corresponding instructions and configured models and efforts for analyzer, auth_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The orchestrator integrated the permission checks, ran the comparisons and updated GitHub.

### Reproduction

Use [workspace prerequisites](../../docs/workspace.md) and [the role comparison steps](../../packages/parity/README.md#compare-editorial-roles). Tests used Node 26.15.0, pnpm 11.25.0, local Chrome, disposable SQLite Ghost with Source 1.7.7, workerd, D1, R2 and loopback mail. The persistent publication was only smoke tested.

```powershell
pnpm install --frozen-lockfile
node reference/checkout.mjs
node reference/smoke.mjs
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
node migration/manifest/generate.mjs
node --test migration/inventory/generate.test.mjs migration/manifest/generate.test.mjs migration/manifest/graph.test.mjs
pnpm parity --reporter=verbose
$env:PARITY_WORKER = "1"
try {
  pnpm parity draft.test.ts image.test.ts themes.test.ts member.test.ts staff- editorial-permissions.test.ts publishing.test.ts withdrawal.test.ts restricted.test.ts cache.test.ts --reporter=verbose
} finally { Remove-Item Env:PARITY_WORKER }
```

All passed. Ghost ran 13/13 in 201.34 s. Both affected cases passed again in 35.61 s after review. The final Worker ran 12/12 in 53.61 s. Storage uses separate database tests on the Worker. All ten database tests, the build and Worker smoke test passed. Vite still warns about chunk size. Manifest regeneration and 17 inventory and graph tests passed with 10,202 paths, 69 groups, no cycles or missing providers, seven pending classifications and zero fully complete groups. Git diff checks passed.

## Batch 2 · Publication settings and navigation

2026-12-20 · **Verified [#19](https://github.com/lukonik/ghostflare/issues/19#issuecomment-7883228493) on [main at 41e883b](https://github.com/lukonik/ghostflare/commit/41e883b0d4321db560cd6043e9613c797a56ad1f).** The clean base was `e3da19c`. Issues #1–18 were completed with evidence on main. The sole prerequisite for #19 was #17. The browser workflow and the API comparison each used a fresh publication. No other ticket was included.

The GitHub CLI was signed out. The verified owner connector read the issue states, comments and native dependencies, published the reviewed tree against the expected parent and confirmed one evidence comment and closure as completed. The fetched tree matched the staged files. All 14 role definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). The client had no named role selector. Fresh contexts used the prescribed instructions, models and efforts for analyzer, database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The orchestrator integrated the Admin and Content APIs, Source and cache checks and handled GitHub updates.

### Results

The [manifest](../manifest.json) records the port of General settings and the navigation editor in `clients/admin`, the API and frontend helper in `ghost`, and the D1 replacement for the settings model. The existing publication revision trigger invalidates public reads. Apply [0007_publication_settings.sql](../../packages/database/migrations/0007_publication_settings.sql) before using this build with an existing local publication. The harness applies the migrations automatically.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Admin save and reload](../../packages/parity/test/settings.test.ts) | The owner saved the title and description, then changed, removed, added and keyboard-reordered links in each menu. PUT and GET returned 200. Reload restored the two text inputs and the ordered menus. Admin displayed absolute local URLs and stored relative paths in JSON strings. |
| Source and public settings | The home page showed the new title in the document, header and footer and the description in the heading and metadata. Primary links read Timetable then Harbor. Secondary links read Contact then Crew. The desktop page and open mobile menu agreed. The article marked the current link and escaped its label. The keyed Content API returned link arrays. A missing key gave 403 and an unknown key 401. |
| [Permissions](../../packages/parity/test/settings-api.test.ts) | Administrator PUT returned 200 with wildcard invalidation. Anonymous and same-email member edits returned 403. After demotion the same staff cookie could read these settings but Editor, Super Editor, Author and Contributor writes each returned 403 with the expected error, no invalidation header and unchanged saved values. |
| Validation and warm reads | An invalid menu returned 422 and prevented the accompanying title update. An overlong description returned 422 but the valid title persisted, matching Ghost's separate model saves. Repeated reads of the same listing, article and keyed settings URLs showed current values. Worker repeats were cache hits. Clearing the description and menus removed the meta element and links. |
| Sensitivity | Reversing a copy of the secondary navigation failed the saved-order check. Substituting 200 for the Editor denial failed the permission check. Both targets detected both changes and passed normal reruns. |

### Review and limits

Independent review cleared fixes for scheme-like relative paths, Free signup, session refresh during edits, saving an unchanged title with a shortcut and whitespace-only metadata. The Worker regression reopened a local path beginning with `/https://`, followed the selected `#/portal/signup/free` link into the local Portal and retained an unsaved label when logout and reconnect led to a refused save. Pointer reorder, shortcut save, validation, cancellation and published-post suggestions also passed a disposable Worker browser check. Focus refresh, the unchanged shortcut and whitespace-only description fixes were reviewed in code. A [D1 check](../../packages/database/test/publication.test.ts) covered an existing publication, concurrent partial updates, failed writes and a stale administrator role.

A separate Miniflare probe placed the four reviewed Source templates from `e3da19c` in the local active R2 object. A second Worker sharing that database and bucket saw a miss then a hit both before and after the edit. The saved object was unchanged. Appending text to the previous layout returned 503. No hosted bindings or geographic cache checks were used.

Independent visual review checked six pairs in ignored `packages/parity/test-results/settings/`. The 1280 × 800 Admin captures agreed on fields, controls, focus and order. The Worker uses its existing sidebar and shorter settings screen. The menus were about 10 px shorter. Source matched the checked text and order at 1280 × 800 and 390 × 844, including the open mobile menu. Ghost's external cover was blocked and the preloaded font stylesheet was fulfilled with empty CSS. Loaded covers and mobile Admin were not verified.

See [G05](../gaps.md#g05) for remaining differences. This comparison covers title, description and the two default menus. The API exposes the checked subset of settings. The navigation icons beta, the announcement bar, the wider settings screen, overflow menus and suggestions beyond 100 published posts remain unverified. The Worker omits executable and data links from Source. No exception was approved. The broader Source and Admin comparisons remain under #29 and #30.

### Reproduction

Use [the workspace prerequisites](../../docs/workspace.md) and [the two settings comparisons](../../packages/parity/README.md#compare-publication-settings-and-navigation). The separate read-only checkout matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The persistent publication passed smoke only. All writes used disposable fixtures, Chrome, isolated mail, SQLite Ghost with Source 1.7.7 and local workerd with D1 and R2. Node 26.15.0 and pnpm 11.25.0 were used.

Repeat the Batch 1 commands above with `settings` added to the Worker parity filter. Both new scenarios are included in the default Ghost suite. All 15 Ghost tests passed in 236.55 s and all 14 Worker comparisons passed in 65.45 s. The separate 14 D1 tests, Worker build and smoke test, frozen install, typecheck, lint, formatting and diff checks passed. Vite still warns about bundle size. Manifest regeneration and 17 inventory and graph tests passed with 10,202 paths, 69 groups, no cycles or missing providers, seven pending classifications and zero fully complete groups.

## Batch 3 · Standalone pages

2026-12-20 · **Verified [#20](https://github.com/lukonik/ghostflare/issues/20#issuecomment-7883443855) on [main at dedc0b8](https://github.com/lukonik/ghostflare/commit/dedc0b856933c859e4431b22a1945506ed6466db).** The clean base was `9876b03`. Issues #1–19 were closed as completed with evidence on main. The sole prerequisite for #20 was #17. This batch stayed with one ticket because the page and post paths share the editor, storage, URLs and cache.

The GitHub CLI was signed out. The verified owner connector read the issues, comments and native dependencies, published the reviewed tree against the expected parent and confirmed a single evidence comment and closure as completed. The fetched tree matched the index. The client lacked a named role selector. All 14 project definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the configured instructions, models and efforts for analyzer, database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The orchestrator integrated the APIs, previews, RSS, Liquid templates and additional comparisons and handled GitHub updates.

### Results

Apply [0008_pages.sql](../../packages/database/migrations/0008_pages.sql) before using this Worker with existing local data. Existing rows remain posts. The [manifest](../manifest.json) records the Admin and server ports, D1 write replacement, Koenig reuse, limited paragraph conversion and conditional theme heading. Those package groups remain open.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Authoring in Chrome](../../packages/parity/test/pages.test.ts) | The owner opened Pages, created a draft with 201, inserted a 288 × 112 image and saved by keyboard. Reopening and editing the alt text preserved the rest of the image node. After reload both editors showed ten words and the saved card. The shareable UUID redirected with 302 to the free preview. The public URL and keyed slug returned 404. |
| Publication and withdrawal | Publish and Unpublish returned 200 and wildcard invalidation. The published preview redirected with 301 to `/ferry-dock-directions/`. The public page showed the heading, paragraph and image without a post byline. Its canonical URL, exact HTML and keyed Pages browse and slug results agreed. Withdrawal retained the publication date and Lexical document for staff. Public reads returned 404, browse omitted the page and the editor reopened the image. |
| Feed and listing isolation | A control post remained on the homepage, in RSS and in both Posts APIs. The standalone page was absent while published and after withdrawal. Both targets failed at `RSS feed leaks the standalone page title` when a copy of the feed included a page item. Normal reruns passed. |
| [Page API and themes](../../packages/parity/test/pages-api.test.ts) | A post requesting a page's slug received a `-2` suffix. Wrong-resource IDs returned 404 and a stale write returned 409. The Admin list put drafts first with Lexical. The Content list sorted by title and both APIs filtered by slug before counting. The unchanged Ghost client read the page and its writer. Distinct uploaded page and post templates rendered the right titles. Hiding the heading retained the document title and body. |
| [Access](../../packages/parity/test/editorial-permissions.test.ts) | Anonymous and same-email free member requests received 403 on the Pages Admin API. Contributor and Author could edit an assigned draft but could neither create a page nor edit the owner's page. Editor creation succeeded. After restricting a published page, only the signed-in member saw the paragraph on Source. The keyed API omitted it for both viewers. |
| [Warm reads and title switch](../../packages/parity/test/pages-source.test.ts) | A plain HTML paragraph reopened as editable Lexical. Clicking the page title switch hid the heading. A second local Worker sharing D1 saw a miss then a hit on successful pairs for the page, browse, slug and ID. Restriction removed the body and withdrawal removed the page. Ghost passed the same repeated reads. |

### Review and limits

Independent code review found that an HTML input could be lost on save. Plain paragraph conversion now passes on both targets. Unsupported markup returns 422 on the Worker before creation or mutation. Review also led to exact slug filters, a lightweight Pages list and the second-reader comparison. [D1 tests](../../packages/database/test/pages.test.ts) covered upgrades with a pending email, shared slugs, type isolation on writes and deletes, large draft rollback, retry, ordering and filtered counts.

Independent visual review compared seven pairs in ignored `packages/parity/test-results/pages/`. The public page matched visually at 1280 × 800 and 390 × 844. After corrections the mobile sidebar collapsed, the list showed writer and time, mobile actions moved to the bottom, the publication dialog was centered and Koenig displayed ten words. Feature-image controls, full list filters and sharing actions remain absent. The editor starts higher and the surrounding Admin shell differs. External assets were blocked and Ghost's preloaded Admin font stylesheet received empty CSS.

The Liquid Source upload now includes the reviewed fifth template, [page.liquid](../../apps/worker/src/source/page.liquid). A separate local probe put the four-file versions from `e3da19c` and `9876b03` in active R2 storage. A second Worker rendered the page with a miss then a hit. The stored objects were unchanged. A modified layout and an injected page template each produced 503.

[G03](../gaps.md#g03), [G05](../gaps.md#g05) and [G06](../gaps.md#g06) cover remaining differences. General HTML import, richer cards, wider metadata, Admin parity and full API projections including the public UUID remain open under #24, #29, #30, #39 and #41. RSS evidence covers page exclusion and a control post. Other feed variants, assigned-page privilege changes beyond the checked edits, distributed caching and hosted D1 remain unverified. No new exception was approved.

### Reproduction

Use [workspace prerequisites](../../docs/workspace.md) and [standalone page comparisons](../../packages/parity/README.md#compare-standalone-pages). The read-only checkout matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Only smoke ran on the persistent publication. All writes used disposable SQLite Ghost with Source 1.7.7, isolated mail and local workerd with D1 and R2. The runs used Chrome, Node 26.15.0 and pnpm 11.25.0.

Repeat Batch 1's commands with `settings pages` added to the Worker parity filter. Ghost passed 17/17 in 264.92 s before the HTML comparison was added to the running suite. All three final page comparisons passed separately in 44.60 s. The Worker passed 17/17 in 78.16 s. The frozen install, typecheck, lint, formatting, 20 D1 tests, Worker build and smoke, manifest regeneration, 17 inventory and graph tests and diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths in 69 groups with no cycles or missing providers, seven pending decisions and zero fully complete groups.

## Batch 4 · Organize posts by tag

**Verified [#21](https://github.com/lukonik/ghostflare/issues/21#issuecomment-7883819215) on [main at ed72804](https://github.com/lukonik/ghostflare/commit/ed728044b4b45faa6a8afe5fe0098c74a2958ce4).** Preflight found the first three batches on main at `9dfdc7d` and a completion record for each of #1–20. The only native prerequisite for #21 was #17. This batch covered #21 alone because the following author work also touches ordered post relations, reader queries and Source links.

The GitHub CLI was signed out. The verified owner connector checked issues, comments and native dependencies and advanced main from its expected parent. The fetched tree matched the reviewed index. GitHub confirmed one evidence comment and closure as completed.

### Results

Apply [0009_tags.sql](../../packages/database/migrations/0009_tags.sql) after the page migration on existing local data. The [manifest](../manifest.json) records the Admin and server ports and the replacement of relation locks with D1 batches, foreign keys and transactional changes to the public revision. Both groups remain in progress.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Assign and remove in Admin](../../packages/parity/test/tags.test.ts) | Create Ferry routes with a description, then assign it, Harbor departures and #Crew roster to a draft. Both editors reopened with the panel open and three tags in order. The published article linked to Ferry routes. Removing it with Enter promoted Harbor departures and left the original archive at 404. The public list showed zero and one post respectively. Only the internal list showed #Crew roster. |
| Public and internal tags | At 1280 × 800 and 390 × 844 the primary link opened the archive with its heading, description, canonical URL and matching card linking back to the post. Source included the internal slug in CSS classes and omitted the internal label. An internal tag in first position suppressed the primary link. The keyed API returned that tag with a `/404/` URL and could filter posts by it. Its archive and feed returned 404. |
| [Admin and Content APIs](../../packages/parity/test/tags-api.test.ts) | Creation returned 201 and a location. A blank name returned 422 and a null slug was generated. Names and IDs preserved order, a repeated case variant was dropped, omission kept the order and an empty array cleared it. A stale write returned 409 without creating a tag. The unmodified Ghost client read the tag count and queried the primary tag. Unused tags disappeared from results but still counted in the pagination total. |
| [Manage a shared tag](../../packages/parity/test/tags-management.test.ts) | Ctrl+S changed the name and slug while preserving the ID. The action menu opened the archive and the count linked to a filtered Posts list. After assigning a second post the confirmation warned about two posts. Deletion removed the tag and archive and kept the published article. Deleting the first of two tags promoted the next tag on read. The primary filter still required stored position zero, while the ordinary tag filter matched. |
| [Roles](../../packages/parity/test/editorial-permissions.test.ts) | Contributor could read tags. Direct mutations returned 403 and post writes dropped the submitted tags. Author could create and assign tags but could neither rename nor delete them. Super Editor could rename and Editor could delete. |
| [Reader access](../../packages/parity/test/restricted.test.ts), invalidation and RSS | Repeated reads on a second Worker hit the cache before rename. Old archives and filtered results disappeared after rename, clearing, deletion or withdrawal. A signed-in member and a guest alternated on a restricted archive in both orders. The keyed API withheld the protected body. Both feeds included only public categories, the site link and their own feed URL. Missing trailing slash and page one redirected with 301. Page two returned 404 on the one-post fixture. |

### Review and limits

Independent review led to fixes for stale counts, nullable slugs, missing delete responses, slug lists, RSS links and editor readiness. Ghost reused a count of one after an external assignment and hash navigation. Reloading Ghost showed two. The Worker refreshes on entry. The browser check now waits for the entire saved paragraph because an early Ghost autosave contained only part of the sentence. Both targets failed the two deliberately changed comparisons for primary selection and archive URL. Normal runs passed.

Independent visual review covered 11 pairs in ignored `packages/parity/test-results/tags/`. The final captures showed all three tags, both lists, desktop and mobile articles and archives, and the two-post warning. The filtered Posts view now shows the tag name. External assets were blocked and the Ghost Admin font stylesheet was empty. Broader Admin filters, color, image and metadata controls and the article's related posts still differ.

The [D1 checks](../../packages/database/test/tags.test.ts) covered concurrent creation, stale updates, rollback and 105 assignments on a large document. A separate Chrome probe reordered a published post with Alt+Left and a pointer drag. The API confirmed both orders and retained the original title while an edit was pending. In a local R2 upgrade probe, the Source sets from `e3da19c`, `9876b03` and `9dfdc7d` each served the archive to a second Worker with a miss and a hit. The stored bytes were unchanged. Altering the listing or supplying a different page template returned 503.

[G05](../gaps.md#g05) and [G06](../gaps.md#g06) track the remaining differences. A post write with an existing tag ID attaches the saved tag. Ghost also allows inline renames of that shared record. Use the Tags endpoint on the Worker. Broader archive pagination, related posts, metadata, Admin parity and wider API behavior remain under #27–30, #39 and #41. Hosted bindings and mobile Admin were not checked. No exception was approved.

### Reproduction

Use the [workspace prerequisites](../../docs/workspace.md) and [tag comparisons](../../packages/parity/README.md#compare-post-tags). Repeat Batch 1's commands with `settings pages tags` added to the Worker filter. The clean reference matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Only smoke ran on the persistent publication. Writes used disposable SQLite Ghost with Source 1.7.7, isolated mail and local workerd with D1 and R2. Runs used Chrome, Node 26.15.0 and pnpm 11.25.0.

Ghost passed 21/21 in 314.25 s and the Worker passed 20/20 in 94.09 s. The Ghost suite also runs the storage comparison. The frozen install, typecheck, lint, formatting, 27 D1 tests, Worker build and smoke, manifest regeneration, 17 inventory and graph tests and diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths in 69 groups with no cycles or missing providers, seven pending decisions and zero fully complete groups.

This client lacked a named role selector. All 14 project definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the prescribed instructions, models and efforts for database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The orchestrator traced Ghost behavior, integrated the APIs, Source and additional tests and handled the tracker and commits.

## Batch 5 · Author profiles and bylines

**Verified [#22](https://github.com/lukonik/ghostflare/issues/22#issuecomment-7884128248) on [main at 2097cc5](https://github.com/lukonik/ghostflare/commit/2097cc5950fb81b03916e56704d48c8f7b8503c6).** At `f0cc0b0`, #1–21 were completed with evidence on main. The sole prerequisite, #18, was complete. This batch kept #22 together across the editor, post storage, public rendering and shared publication fixtures. Scheduling and the wider archive checks have separate acceptance criteria.

The CLI was signed out and local Git lacked owner write access. The verified owner connector read the issues, comments and native dependencies, then advanced main against its expected parent. The fetched tree matched the reviewed index. GitHub confirmed one evidence comment and closure as completed.

### Results

Apply [0010_authors.sql](../../packages/database/migrations/0010_authors.sql) after tags. It gives the original writer position zero on existing posts and pages. The [manifest](../manifest.json) records the Admin and Ghost ports and the replacement of relation locks with conditional D1 batches. Both groups remain in progress.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Assign and publish](../../packages/parity/test/authors.test.ts) | An invited Author had no picker on their own draft. The Owner added that writer, dragged them first, reopened the draft and published. Names and portrait links retained the saved order. Removing the first writer with Enter left the Owner on the published byline. |
| Navigate the byline | At 1280 × 800 and 390 × 844 each name opened the corresponding canonical archive. Each showed the shared article and that writer’s older article dated 1 January. Neither showed the draft or the other writer’s separate post. After removal, only the writer’s own post remained on their archive. The portrait decoded and the biography, location, website and X link matched. |
| [Edit a profile](../../packages/parity/test/authors-profile.test.ts) | The Owner saved a name, slug, portrait, location, biography and social links. The new slug appeared in the settings URL. Reloading preserved the profile and normalized LinkedIn and Mastodon links. A blank name, 251-character bio and invalid website returned 422 in the API cases. |
| [Authorship rules](../../packages/parity/test/authors-api.test.ts) | Author and Contributor coauthors could edit a draft. Replacing the primary author, clearing authors or deleting as a coauthor returned 403. With the first writer unchanged, a request to remove a secondary writer succeeded but kept the original authors. Contributor publication returned 403. Author publication succeeded. An Editor reordered and removed writers. The primary Author could delete the withdrawn post. |
| API order and privacy | IDs, slugs and emails resolved in order, duplicates dropped and an unknown ID fell back to the Owner. An empty assignment by the Owner returned 422. A stale write returned 409. Keyed reads returned only public profile fields, including images and metadata. All nine social links matched. The unmodified Ghost client read a writer by ID and filtered by primary author. An author feed included the shared article with the first writer as creator. |
| Visibility and cache | A draft alone left the author at 404. A published page exposed the profile with a post count of zero and no page card. A conflicting slug became `test-2`, the old profile and archive returned 404 and the revised bio appeared on the new URL. Removing the assignment or withdrawing the last publication removed the corresponding results. A second Worker recorded hits before changes. [Restricted reads](../../packages/parity/test/restricted.test.ts) alternated guest and member requests on the author archive in both orders. |
| Dates and sensitivity | Creating explicitly published posts dated 2099 and 2020 exposed both immediately in descending date order. Scheduling remains under #23. Substituting the wrong primary writer in the API and swapping links in the browser each failed the intended assertion on both targets. Normal runs passed again. |

### Review and limits

Independent code review cleared fixes for malformed website handling, relative cover URLs, legacy slugs, unnecessary invalidation, missing counts, paged metadata and lost profile edits. The Worker kept dirty fields after a failed directory refresh and a canceled close. Independent visual review covered seven local pairs in ignored `packages/parity/test-results/authors/`. The archive date, mobile Share button, cover label and active social tab were corrected. External assets were blocked, Ghost Admin received an empty font stylesheet and the token was masked.

The [D1 tests](../../packages/database/test/authors.test.ts) reopened a large article with 110 ordered writers, rolled back a failed relation write with tags, mail and public revision intact, and let one concurrent update win. A [missing staff row](../../packages/database/test/author-migration.test.ts) stopped the upgrade. After restoring the row, the migration succeeded. A separate local probe preserved a legacy owner’s slug during a rename and checked page two with 13 articles. The installed Source sets from `e3da19c`, `9876b03`, `9dfdc7d` and `f0cc0b0` served the author archive with a cache miss and a hit without changing R2 bytes. A modified index returned 503.

See [G02](../gaps.md#g02), [G05](../gaps.md#g05) and [G06](../gaps.md#g06). The Worker lacks the related articles section and Email Notifications tab. The editor layout, portrait placement, Save appearance, pre-save Threads formatting and validation hints differ. Different scroll positions limit the profile comparison. Broader navigation, metadata and Admin workflows remain under #27–30. Wider filters, projections, transliteration and URL normalization remain under #39 and #41. Hosted bindings and mobile Admin were not checked. No exception was approved.

### Reproduction

Follow the [workspace checks](../../docs/workspace.md) and [author comparisons](../../packages/parity/README.md#compare-authors-and-bylines). Repeat Batch 1’s commands with `settings pages tags authors` added to the Worker filter. The clean reference matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Only smoke ran on the persistent publication. Writes used disposable SQLite Ghost with Source 1.7.7, isolated mail and local workerd with D1 and R2. Runs used Chrome, Node 26.15.0 and pnpm 11.25.0.

Ghost passed 22/22 in 344.31 s and the final focused run passed 4/4 in 63.36 s. Two cases overlapped, giving 24 distinct checks including Ghost storage. The Worker passed 23/23 in 103.28 s. Frozen installation, typecheck, lint, formatting, 33 D1 tests, build, Worker smoke, manifest regeneration, 17 inventory and graph tests and diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths in 69 groups with no cycles or missing providers, seven pending decisions and no fully complete groups.

This client lacked a named role selector. All 14 project definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the role instructions and configured models and efforts for database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The orchestrator traced Ghost behavior, integrated the APIs, Source and additional tests, and handled GitHub and the handoff.

## Batch 6 · Scheduled publication

2026-12-20 · **Verified [#23](https://github.com/lukonik/ghostflare/issues/23#issuecomment-7884406018) on [main at ca736c6](https://github.com/lukonik/ghostflare/commit/ca736c6c2088a89d7e74f6644e00dd1b12ebefff).** The clean base was `661c53f`. Issues #1–22 had completed closures and evidence on main. The only prerequisite for #23 was #17. This batch kept the shared editor, publication fixtures and controlled clock together. No other ticket was included.

The CLI was signed out and local Git could not push as the repository owner. The verified owner connector read the native dependencies and published the reviewed tree with a check on the expected parent. The fetched commit matched the staged tree. GitHub confirmed one evidence comment and closure as completed.

### Results

The [manifest](../manifest.json) records the Admin and post model ports in `clients/admin` and `ghost`, plus replacements for scheduler operations in `ghost`, `framework/support` and `packages/adapters/scheduling-base`. [Migration 0011](../../packages/database/migrations/0011_scheduling.sql) preserves the existing relations and indexes scheduled entries by UTC deadline. Each minute the [Worker](../../apps/worker/src/worker.ts) awaits [one conditional D1 update](../../packages/database/src/index.ts) of still-scheduled posts and pages due by the event timestamp. Publication sets the current Owner as publisher, retains the chosen time and changes the public revision in the same transaction.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Schedule in Admin](../../packages/parity/test/scheduling-admin.test.ts) | The editor scheduled a post for 16:20 UTC the following day. Reopening the post and updating its paragraph preserved that time. The confirmation card and simulated clipboard used the same shareable preview. The public URL returned 404. An anonymous cancellation returned 403. |
| Change and cancel | Unschedule returned the item to draft and cleared its date. After rescheduling, the reopened post showed 18:45. Final cancellation preserved the edited Lexical document and kept the public URL private. API cancellation with the date omitted retained the old date but disabled publication. |
| [Before publication](../../packages/parity/test/scheduling-api.test.ts) | Seven minutes early, stale deliveries published nothing. One minute early, the direct URLs and keyed Content API items returned 404. Neither the home page nor the posts API listed the entries. Ghost's clock advanced without a callback at that minute. The Worker received an early tick. |
| At the deadline | Two concurrent deliveries published one post and one page. Both URLs and API items returned 200 with the saved body and chosen instant. Only the post appeared in the listings. The editor showed Published and kept the unsaved title locally. Stale cancellation returned 409 and trying to schedule the live post returned 422. |
| Replay and missed delivery | The canceled draft, deleted post and post moved 15 minutes later stayed private at the first deadline. Nine minutes after the second deadline, the moved post published with its new scheduled date. Replays preserved the revisions and listing counts. Both mailboxes recorded zero additional messages. |
| [Permissions](../../packages/parity/test/editorial-permissions.test.ts) and validation | An Editor scheduled and canceled another writer's draft. An Author scheduled their own. Demotion to Contributor immediately blocked changes and deletion. Missing, invalid, cleared or too-old deadlines on scheduled entries returned 422. |
| Sensitivity | Both targets caught two deliberately incorrect results. The first substituted the original time on reopen. The second shifted the Content API timestamp forward one minute. Only comparison values changed. Normal reruns passed. |

The second Worker served warm reads after the transition and on replay. Explicit Update saved the local title after publication. [D1 tests](../../packages/database/test/scheduling.test.ts) counted two changes on one overlapping tick and zero on the other. They also covered owner changes, a missing Owner, a failed relation restore during upgrade, a failed revision change on a large post and successful retries. Failed writes left the saved data and public revision intact.

### Review and limits

Independent code review led to corrections for publisher attribution, deadline refresh and the preview link. The Worker regression suite caught a title-only save after withdrawal that skipped Koenig normalization. Restoring the previous post save path fixed it while status-only changes still preserve the document. The reviewer found no remaining blocker on recheck.

Independent visual review compared six 1280 × 800 pairs in ignored `packages/parity/test-results/scheduling/` and rechecked the full-page schedule flow and centered confirmation. Chrome localizes the native date field. Social sharing controls and parts of the surrounding editor still differ. Mobile Admin and other publication timezones remain unchecked under #30.

[G07](../gaps.md#g07) records the timing difference. Ghost uses per-item timers and a signed callback with a five-minute tolerance. The Worker publishes at the first eligible minute tick, so times between ticks can wait until the next minute. The open editor checks the server for up to 90 seconds after the deadline. Reopen after a longer delay. Hosted Cron, extended outages, large backlogs and other scheduler consumers remain unverified. Newsletter delivery and retries need #34–35. Installation needs #43. No exception was approved.

### Reproduction

Use the [workspace checks](../../docs/workspace.md), Batch 1 commands and [scheduling comparisons](../../packages/parity/README.md#compare-scheduled-publication). The clean reference matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Smoke confirmed Admin, Source and the Content API on the persistent publication. Writes used disposable SQLite Ghost with Source 1.7.7, loopback mail and local workerd with D1 and R2. The tests used Chrome, Node 26.15.0 and pnpm 11.25.0.

- Ghost passed 23 of 24 cases outside scheduling in 357.23 s. A concurrent scheduling fixture occupied the author profile port. Moving scheduling to port 2396 resolved it. The author profile and permission rerun passed 2/2 in 27.10 s and the final scheduling run passed 2/2 in 37.86 s. All 26 distinct cases passed across those runs.
- With `PARITY_WORKER=1`, the focused scheduling and withdrawal rerun passed 3/3 in 14.81 s. The final `pnpm parity --exclude "**/storage.test.ts" --reporter=verbose` passed 25/25 in 110.96 s. Worker storage uses the database suite.
- Frozen installation, typecheck, lint, formatting, all 39 D1 tests, build, Worker smoke, manifest regeneration, 17 inventory and graph tests and diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths in 69 groups with no cycles or missing providers, seven pending decisions and no fully complete groups.

The client lacked a named role selector. All 14 project definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the role instructions and configured models and efforts for database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The orchestrator integrated the API, Cron handler, controlled clocks and public comparisons, ran the checks and handled GitHub and the handoff.

## Batch 7 · Rich editor cards

2026-12-20 · **Verified [#24](https://github.com/lukonik/ghostflare/issues/24#issuecomment-7884630420) on [main at 3d34a19](https://github.com/lukonik/ghostflare/commit/3d34a196b20f2d5fcb60b3dcf20d6bb9886f7197).** The clean base was `51f2574`. Issues #1–23 had completed closures and evidence on main. The only prerequisite for #24 was #17. The four card families shared one editor, renderer and publication fixture. No other ticket was included.

The GitHub CLI was signed out. The verified owner connector read the native dependencies, created the commit and advanced main against the expected parent. The fetched tree matched the reviewed index. GitHub confirmed one evidence comment and closure as completed.

### Results

The [manifest](../manifest.json) records the Admin integration in `clients/admin`, browser reuse in `koenig/koenig-lexical` and `koenig/kg-clean-basic-html`, web rendering ports in `koenig/kg-default-nodes` and `koenig/kg-lexical-html-renderer`, and the API, link and Source work in `ghost`. The pinned inventory has 22 generated card families. One is the image card from #12. This batch covers four more. All 17 remaining families have explicit follow-up operations, with media work linked to #26 and newsletter cards to #34. Unassigned comparisons remain visible for scoping in the audit.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Reopen and edit in Admin](../../packages/parity/test/rich-cards.test.ts) | The owner created a paragraph, appended four version 1 cards through the Admin API and reloaded. Editing changed a JavaScript example to multiline HTML, underlined the updated caption, selected the divider, changed the button label, link and alignment and revised a blue callout to green. A fresh read preserved the exact ordered children, emphasis, emoji and audience fields. |
| Reopen and publish | The reopened caption was underlined at 14 px. The left-aligned button was 41 px tall and its settings showed the saved URL. The last callout fit in the desktop viewport. Publishing preserved the full saved Lexical document. |
| Anonymous web and Content API | Desktop and mobile Source returned the ordered HTML, escaped code as text, caption, rule, button and callout. The unchanged Ghost client returned the expected article and listing. Both public surfaces added the publication hostname as `ref` on eligible external links. Admin retained the original URL. |
| [API edge cases](../../packages/parity/test/rich-card-api.test.ts) | Blank code and a button without a URL produced no HTML. A missing label became Button Title. The invalid legacy color fell back to white. The empty emoji stayed absent. Existing attribution, same-site links and an excluded domain kept their destinations. Adjacent button labels ran together in both plain text and excerpts. |
| Access change | Public card HTML was present before restricting the post. Repeated anonymous reads of Source and keyed content then omitted the protected code, text and destinations. The second Worker confirmed cache misses followed by hits. The access change preserved the saved document. |
| Sensitivity | Replacing only the edited caption with the old value in a copy of the Content API HTML failed on each target. Both normal reruns passed. |

### Review and limits

Independent code review identified two defects. The [fragment validator](../../apps/worker/src/posts/card-html.ts) now accepts Koenig’s underline, strike and combined formatting classes. The [outbound link port](../../apps/worker/src/posts/outbound-links.ts) preserves an ambiguous query key. Ghost’s literal separator made Chrome read `&copy-id` as `©-id`. Ghost also kept an unknown node in Lexical but omitted it from HTML. The Worker returned 422 for an unsupported node, an unported toggle, unsafe links or markup and restricted web cards. Failed edits left the version, HTML and Lexical intact. [G03](../gaps.md#g03) records both differences. Neither has an approved exception.

The underline test initially raced Koenig’s selection handling on both targets. After repeated failures, complex_migrator waited for the formatting toolbar and verified the selection before applying the shortcut. The reopened editor uses computed underline styling. Public HTML uses a `u` element. Independent review cleared the fixes.

Independent visual review compared four pairs in ignored `packages/parity/test-results/rich-cards/`. The [scoped Koenig scale](../../apps/worker/vite.config.ts) and [Admin styles](../../apps/worker/src/admin/admin.css) fixed oversized controls and a clipped callout. Source now loads the optional italic font. The final captures matched caption and button sizing and the mobile callout line break. The surrounding Admin controls and feature-image row still differ. Mobile Admin, insertion menus, deletion, per-card audiences, arbitrary HTML, large nested fragments and email output remain unchecked.

### Reproduction

Use the [workspace checks](../../docs/workspace.md), Batch 1 inventory commands and [rich card comparisons](../../packages/parity/README.md#compare-rich-editor-cards). The clean reference matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Smoke verified Admin, Source and the Content API. Writes used disposable SQLite Ghost with Source 1.7.7, loopback mail and local workerd with D1 and R2. The checks used Chrome, Node 26.15.0 and pnpm 11.25.0.

- Ghost passed the 26 earlier comparisons in 416.42 s. Both final card cases passed in 30.62 s. The deliberately changed browser comparison failed only at the stale caption.
- With `PARITY_WORKER=1`, the 26 cases outside Ghost storage and the browser card case passed in 117.30 s. The final focused run passed 5/5 in 30.16 s, covering both new cases plus draft, image and page regressions after the caption fix. All 27 distinct Worker comparisons passed across the runs.
- Frozen install, typecheck, lint, formatting, 39 local D1 tests, build, Worker smoke, manifest regeneration, 17 inventory and graph tests and diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths in 69 groups with no cycles or missing providers, seven pending decisions and no fully complete groups.

The client had no named role selector. All 14 project definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the role instructions and configured models and efforts for ui_migrator, test_writer, complex_migrator, reviewer and visual_reviewer. The orchestrator implemented rendering and attribution, integrated the changes and API checks and handled GitHub and the handoff.

## Batch 8 · Responsive images

2026-12-20 · **Verified [#25](https://github.com/lukonik/ghostflare/issues/25#issuecomment-7884831450) on [main at c30b2cd](https://github.com/lukonik/ghostflare/commit/c30b2cd57d94dc7ebc1b1c89bcee9494b6d17096).** The fetched base was `72a6dec`. The earlier handoffs, completed issues #1–24 and work on main agreed. The sole blocker for #25 was #17, completed. The same upload and rendering paths served the card, cover and portrait comparisons. No other issue was included.

The CLI was signed out. The verified owner connector read the native blockers, created the commit and advanced main against the expected parent. The fetched tree matched the reviewed index. GitHub confirmed one evidence comment and closure as completed.

### Results

The [manifest](../manifest.json) maps the Ghost upload, size middleware, post metadata and Source templates to the Worker. The Koenig web renderers port the pinned image rules. R2 replaces local storage and the Images binding replaces Sharp. Apply [0012_feature_images.sql](../../packages/database/migrations/0012_feature_images.sql) in one batch before using an existing local publication. It adds nullable cover fields and changes the public cache revision.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Koenig card](../../packages/parity/test/responsive-images.test.ts) | The published 1800 × 700 ferry PNG offered 600, 1000, 1600 and 1800 pixels. Chrome at 1280 × 800 requested `w1000` and decoded 1000 × 389. At 390 × 844 it requested `w600` and decoded 600 × 233. CSS widths were 720 and about 341 pixels. Neither overflowed. A direct `w1600` read decoded to 1600 × 622. The sampled colors matched. |
| [Originals and variants](../../packages/parity/test/image-variants.test.ts) | The `_o` objects retained exact upload bytes. A 288 × 112 canvas export shrank from 1,987 to 1,622 bytes with the same dimensions and sampled colors. The pre-optimized [editor fixture](../../packages/parity/test/image.test.ts) stayed byte-identical. A second upload using the reserved suffix kept the first pair intact. Its 2700 × 1050 original supplied both the 2000 × 778 fallback and the 2400 × 933 variant. The 64 × 64 WebP crop retained the center of the scene. |
| Invalid and repeated requests | Missing base and valid size paths each returned 404 twice without redirecting. Unknown sizes and formats redirected to the base image with 302. A repeated GET and HEAD agreed on length, type and ETag. A matching conditional GET returned 304 without a body. A truncated GIF returned 400. A two-frame WebP survived unformatted reads. |
| [Feature images](../../packages/parity/test/feature-images.test.ts) | The Admin API accepted a local upload and alt text. The keyed API preserved both. Source requested 320-pixel WebP on the desktop feed and 1200 on the post and standalone page. Mobile requested 600 on all three. The feed cropped the image and article headers preserved its ratio. The page display flag hid the cover. A restricted post kept public cover metadata. Clearing the cover removed it from warm article, feed and API reads without deleting the file. |
| [Portraits](../../packages/parity/test/authors.test.ts) | Byline and author archive images loaded from the respective 160 and 320 pixel WebP paths. |
| Sensitivity | Substituting the bare image URL for the desktop selection in a copied observation failed the URL comparison on both targets. Mobile was unchanged. Normal runs passed again. |

### Review and limits

Independent code review found three defects and cleared the fixes. The upload now decodes a GIF before accepting it. The transformer keeps an animated WebP when a smaller encoding would drop frames. [Existing card HTML](../../apps/worker/test/image-html.test.ts) gains responsive attributes on access-checked theme and Content API reads without rewriting the saved document. Admin and RSS retain the stored HTML until the next save.

Independent visual review compared eight desktop and mobile pairs under ignored `packages/parity/test-results/responsive-images/` and `responsive/`. The images matched in size, crop and placement. Moving Source's page spacing to the last content element corrected a 23-pixel mobile footer offset for an empty body. Full-page feed captures confirmed the image crop. The external site cover was blocked. Ghost showed a broken image marker and alt text on gray while the Worker showed gray. A faint desktop footer rule is still absent on the Worker.

[G04](../gaps.md#g04) records local encoder limits, unverified hosted behavior and the pending decoder decision. Miniflare cannot encode GIFs and may flatten animations. Unsupported conversions redirect to the base image. Remote covers, captions, the Admin cover picker and custom theme sizes remain open. No exception was approved. The previous five-file Source upload is recognized by its whole-package hash. Arbitrary theme upgrades remain in [G05](../gaps.md#g05).

### Reproduction

Use the [workspace checks](../../docs/workspace.md), [inventory commands](../manifest/README.md#check-the-baseline) and [responsive comparisons](../../packages/parity/README.md#compare-responsive-images). Ghost 6.85.0 matched `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The persistent reference passed the Admin, Source and Content API smoke check. Writes used disposable SQLite Ghost with Source 1.7.7, isolated mail and local workerd with D1, R2 and Images. Checks used Chrome, Node 26.15.0 and pnpm 11.25.0.

- Ghost passed 30/30 in 459.95 s. The additional image-variants check passed in 9.31 s, including the final animation cases. Together these cover all 31 scenarios.
- After the final build, `PARITY_WORKER=1 pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 30/30 in 138.37 s. The excluded test runs only against Ghost storage.
- Frozen install, typecheck, lint, formatting, 42 local D1 tests, build, Worker smoke, two image HTML tests, manifest regeneration, 17 inventory and graph tests and diff checks passed. Vite still warns about chunk size. The manifest retains 10,202 paths in 69 groups, seven pending decisions, zero cycles, zero missing providers and no fully complete groups.

The active client lacked a named role selector. The isolated CLI exposed all 14 project roles and the checked-in definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the configured instructions, model and effort for complex_migrator, database_migrator, test_writer, reviewer and visual_reviewer. The orchestrator implemented the API and theme integration, card rendering, feature and legacy comparisons, then handled final verification and publishing.

## Batch 9 · Downloadable files and embedded media

2026-12-20 · **Verified [#26](https://github.com/lukonik/ghostflare/issues/26#issuecomment-7885179959) on [main at 6998d0d](https://github.com/lukonik/ghostflare/commit/6998d0d8a5811f14e3d9675ee98b59be56d53dcb).** The clean base was `1f2309e`. Earlier handoffs, completed issues #1–25 and evidence on main agreed. The sole dependency for #26 was #24, completed. File, Audio and Video share the upload lifecycle, rendering and publication fixtures. No other issue was included.

The CLI was signed out. The verified owner connector read the native dependencies, created the reviewed Git objects and advanced main against its expected parent. All 31 blobs and the fetched tree matched the index. GitHub confirmed one evidence comment and closure as completed.

### Results

The [manifest](../manifest.json) records changes in seven source groups. Admin adapts the file uploader and ports the request hook from Admin X. Installed Koenig supplies all three editor components and node types. The Worker validates Lexical and ports web rendering, Source player behavior and feed conversion. R2 replaces local storage and adapts the storage base’s naming rules. The existing `MEDIA` binding needs no migration.

| Check | Expected on Ghost and observed on both publications |
| --- | --- |
| [Edit and publish](../../packages/parity/test/media-cards.test.ts) | The `.exe` extension failed with 415. The same card accepted a text file. The WAV and MP4 retained their sources, titles or filenames, duration or dimensions and the generated JPEG. All three reopened in order at 1280 × 800 and 390 × 844. The published media nodes matched the draft exactly. |
| Anonymous Source | Chrome downloaded the original filename and exact bytes, decoded the 160 × 90 poster and played and paused both three-second recordings at both widths. The file and audio cards measured about 102 and 104 pixels high. Video retained its 16:9 ratio. Removing the observed poster URL from a copy of the markup failed the intended assertion on both targets. Restored runs passed. |
| [Uploads and errors](../../packages/parity/test/media-api.test.ts) | Signed-out requests returned 403. Truncated multipart returned 400, missing files 422 and unsupported file extensions, media types or artwork 415. Valid requests returned 201 with dated URLs and the submitted reference. Replacement thumbnails returned 200. Numbered filenames kept the earlier bytes intact. HTML downloads used plain text. |
| Retrieval | GET and HEAD agreed on type, length, cache policy and byte-range support. Matching ETags returned 304. Fixed, open-ended and suffix ranges returned 206 and the exact slices. Disjoint ranges returned 200, out-of-bounds reads 416 and missing files 404. |
| Public reads and restrictions | The keyed Content API and Source retained the published HTML including artwork, looping video, caption and custom poster. RSS supplied native controls and the selected poster. After changing to members-only, warm and fresh anonymous reads omitted the protected cards. A known media URL still served the original bytes. |
| [Recovery](../../packages/parity/test/media-recovery.test.ts) | A truncated WAV produced no playable draft source. A simulated 415 on the generated thumbnail exposed a retry card. Valid replacements survived reload. The two differences below were reproduced. |

### Review and limits

Ghost returned 201 for the truncated WAV and its editor could not obtain a duration. The Worker editor reports the error before POST. After the failed thumbnail PUT, Ghost saved the video URL despite an empty picker. The Worker omits that new video from the draft until it has a poster. API-supplied videos can still lack a thumbnail.

Independent review found incomplete-card validation, RSS playback and editor timing issues. Invalid Worker input now returns 422 before mutation. RSS and scriptless previews offer native playback. Uploads wait for metadata and staged URLs, with bounded waits and cleanup on removal. Holding the JPEG callback reproduced two failures on the previous build. The new regressions verified that a replacement drop keeps Preview and Publish disabled and that deleting a pasted video cancels the upload even after decoding finishes. The reviewer cleared both fixes.

Independent visual review compared four pairs under ignored `packages/parity/test-results/media-cards/`. Matching the Admin gradient and public file padding corrected the poster overlay and a four-pixel shift below the file. A minor metadata baseline difference remains. The absent Admin cover row shifts cards about 60 pixels upward and the mobile editor is wider. Check these and broader drag, clipboard and keyboard behavior under #30.

[G03](../gaps.md#g03) and [G04](../gaps.md#g04) track the failure differences, canonical local URLs, caption subset, 10 MiB multipart limit, 100 name attempts, narrower SVG handling and unverified hosted behavior. Fourteen other card families remain, including provider embeds without an assigned issue. No exception was approved.

### Reproduction

Use the [workspace checks](../../docs/workspace.md), [manifest checks](../manifest/README.md#check-the-baseline) and [media comparisons](../../packages/parity/README.md#compare-file-audio-and-video-cards). The clean pin was Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5` with Source 1.7.7. Persistent Admin, Source and Content API smoke passed. Writes used disposable SQLite Ghost, isolated mail and local workerd with D1, R2 and Images. The runs used Chrome, Node 26.15.0 and pnpm 11.25.0.

- Ghost passed 31 existing scenarios in 465.03 s and the three shared media checks in 43.94 s. The additional cancellation case exercises the Worker guard only.
- On the final build, `PARITY_WORKER=1 pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 34/34 in 146.48 s. Only the Ghost-specific storage test was excluded. The four Worker media cases also passed separately in 19.66 s. The clean run followed correction of a relative fixture path and a wait for the complete initial draft.
- Frozen install, typecheck, lint, formatting, 42 D1 tests, production build, Worker smoke, two image HTML tests, manifest regeneration and verification, 17 inventory and graph tests and Git diff checks passed. Vite still warns about chunk size. The manifest retains 10,202 paths in 69 groups, seven pending decisions, zero cycles, zero missing providers and no fully complete groups.

The active client lacked a project role selector. The local CLI prompt exposed an agent-type parameter without the project descriptions. All 14 checked-in definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the role instructions, model and effort for complex_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. Repeated slash-menu failures were escalated to complex_migrator. Both browser checks now select a whole paragraph and wait for the menu. The orchestrator integrated rendering, access checks, API and recovery comparisons, editor fixes, verification and publishing.

## Batch 10 · Paginated Source archives

2026-12-20 · **Verified [#27](https://github.com/lukonik/ghostflare/issues/27#issuecomment-7885427125) on [main at ea88420](https://github.com/lukonik/ghostflare/commit/ea884208fbbf430bc1d8fa38eda08b7cbdf2ab8a).** The clean base was `970f650`. GitHub marked #1–26 completed, and each evidence comment linked to work on main. Both native prerequisites, #21 and #22, were complete. This batch covered #27 alone. The next issue also changes the Liquid rendering path.

### Results

| Check | Expected and observed on Ghost 6.85.0 and the Worker |
| --- | --- |
| [Feed order and entry links](../../packages/parity/test/archives.test.ts) | Follow the article's primary tag and byline. Each archive listed its 24 shared posts and one distinct post in descending publication order. The draft and unrelated article stayed out. Direct reads returned 12, 12 and one card with matching dates, title links, canonicals and adjacent links. Page two linked back to the archive root. |
| Scrolling | The hidden **See all** pointed to the site index. Reaching the footer fetched the scoped next URL and appended cards without changing the address. Tab moved from card 12 to 13. The final card opened its article. Replacing observed report 13 with report 14 in a copy of the browser result failed the intended ordering assertion on both targets. Restored runs passed. |
| [Empty states and routes](../../packages/parity/test/archive-pages.test.ts) | Unused tags, draft-only authors and page four returned 404 with a front-page link. A published standalone page alone produced a 200 empty feed for its tag and author, zero counted posts and 404 on page two. Slash and case redirects and the page-one alias kept the query. Padded page two preserved its canonical path and used the numeric title. Zero, negative, nonnumeric and oversized page numbers returned 404. |
| Edits and access | At 12 posts there was no next page. The thirteenth post tied the oldest publication date. Editing the earlier post left it on page two. After restricting that post, only a signed-in free member saw its excerpt on direct reads and scroll. Both read orders passed. The second Worker saw anonymous cache hits and member requests bypassed the cache. Withdrawal during browsing returned 404 on the next fetch, preserved the original 12 cards and removed the next link. |
| [Layouts](../../packages/parity/README.md#compare-source-archives) | Independent review compared 16 pairs at 1280 × 800 and 390 × 844. The first page, boundary, last page and out-of-range views matched after moving the divider into the 42-pixel gap. The browser comparison measures the gap. Screenshots remain in ignored `packages/parity/test-results/archives/`. |

### Review and limits

The [manifest](../manifest.json) records the route, metadata, error view, tag eligibility, public ordering and Source ports. Independent code review caught a difference masked by sorting each fixture's random IDs. New posts and pages use Ghost's pinned `bson-objectid` generator. The shared check now requires the second-created tied post on page one. The [D1 regression](../../packages/database/test/posts.test.ts) covers a secondary tag, a coauthor, edits and republication in the same second. Existing IDs and preview UUIDs are unchanged. No schema migration is needed.

A Worker-only check activated a sandboxed template between requests. Its imitation card stayed out of the open Source document. An initial Worker run timed out with a check that read the discarded response body. A separate GET now verifies the template and the browser checks the unchanged feed. A local upgrade check accepted all six previously reviewed template sets through `970f650` and rejected each altered index. The reviewer cleared the changes.

[G05](../gaps.md#g05) and [G12](../gaps.md#g12) retain custom routing and YAML storage, alternate Source settings, uploaded error templates, existing random IDs and cross-isolate ordering. The upstream fixture theme was not activated. The external gitlink trees remain unaudited. The tests used the packaged Source 1.7.7 default routes. No exception was approved.

### Reproduction

Use the [workspace](../../docs/workspace.md), [manifest](../manifest/README.md#check-the-baseline) and [archive comparisons](../../packages/parity/README.md#compare-source-archives). The clean checkout matched Ghost `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The persistent Admin, Source and Content API smoke passed. Writes used disposable SQLite Ghost, loopback mail and local workerd with D1 and R2 under Node 26.15.0, pnpm 11.25.0 and Chrome.

- Ghost passed 34 existing checks in 516.65 s with one Worker-only cancellation check skipped. The two shared archive checks passed in 33.61 s.
- On the final build, `PARITY_WORKER=1 pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 36/36 in 160.71 s. Only the Ghost-specific storage test was excluded. The two archive checks also passed separately in 10.73 s.
- Frozen install, typecheck, lint, formatting, 43 D1 tests, production build, Worker smoke, two image HTML tests, manifest regeneration and verification, 17 inventory and graph tests and Git diff checks passed. Vite still warns about chunk size. The manifest retains 10,202 paths in 69 groups, seven pending decisions, zero cycles, zero missing providers and no fully complete groups.

The active client lacked a project role selector and the CLI prompt did not list the project descriptions. The 14 checked-in roles matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the instructions, model and effort for analyzer, database_migrator, test_writer, reviewer and visual_reviewer. The orchestrator handled routing, rendering, Admin IDs, additional comparisons, integration and GitHub. The CLI was signed out. Public REST and the verified owner connector supplied the native dependencies. The connector advanced main against its expected parent. All 22 blobs and the fetched tree matched the index. GitHub confirmed one evidence comment and closure as completed.

## Batch 11 · Liquid layouts, partials and related posts

2026-12-20 · **Verified [#28](https://github.com/lukonik/ghostflare/issues/28#issuecomment-7885987673) on [main at e0eee30](https://github.com/lukonik/ghostflare/commit/e0eee306026f19906e7de0a4d91295a5a3531e65).** The clean base was `615d35d`. Issues #1–27 were closed as completed, including the native prerequisite #17. Their evidence linked to commits on main. This batch covered #28 alone. The next Source changes depend on this rendering path.

### Results

| Check | Expected and observed on Ghost 6.85.0 and the Worker |
| --- | --- |
| [Source 1.7.7](../../apps/worker/src/source/post.liquid) | A lone article had no related section. With other posts available, **Read more** listed the four newest other posts in publication order, including the differently tagged post. The draft and standalone page stayed out. The index, archives and related section now share a [Liquid card](../../apps/worker/src/source/post-card.liquid). |
| [Uploaded themes](../../packages/parity/related-helpers.ts) | The Owner uploaded and activated paired ZIPs without a rebuild. The index and article used the same shell. The article queried four other posts matching its primary tag. A secondary match filled the last slot. The card partial displayed the same titles, links, slugs, bylines, access, excerpts and escaped HTML. Removing a tag brought in the next eligible post. Withdrawal left three cards. A unique tag returned none. |
| [Reader access](../../packages/parity/test/related-posts.test.ts) | Anonymous responses omitted restricted bodies and excerpts from raw HTML and the DOM, including after a public post became members-only. A free member saw the text. Both reader orders passed. Source returned actual cache hits between local Workers, including after switching back and filling a new revision in reverse order. Member and custom theme reads bypassed the cache. The initial test expected two separate caches. Miniflare shares the named cache. |
| Draft previews | The default redirect and anonymous, free and paid preview settings showed the draft. Only the actual member saw the related members-only excerpt. The anonymous visitor saw a lock in each mode. These simulations do not verify paid subscriptions. |
| [Visual review](../../packages/parity/README.md#compare-related-posts-and-uploaded-layouts) | Eight pairs matched by theme, audience and viewport at 1280 × 800 and 390 × 844. The four fixture pairs were byte-identical. Small pixel differences in Source did not change visible layout or content. The captures cover the related section, excluding focus and hover. Keep them under ignored `packages/parity/test-results/related/`. |

### Review and limits

Independent review found that opening the shared draft preview as a simulated free member could disclose another article's restricted excerpt. The new comparison passed on Ghost and failed on the first Worker build. The simulated status now affects only the draft. The related query and card locks use the actual reader. The reviewer cleared the fix and the regression passed on both targets.

Review also reproduced 4,800 outputs despite the installed LiquidJS render-count option. The [validator](../../apps/worker/src/themes/liquid.ts) now checks the maximum expansion of views, layouts and partials before installation. [Invalid overwrites](../../packages/parity/test/themes.test.ts) returned 422 and left the active theme intact, including excessive repeated markup, missing and recursive references, private fields and invalid queries. The [authoring example](../../docs/workspace.md#upload-a-liquid-theme-with-related-posts) and a literal tag query passed locally. The previous seven reviewed Source sets through `615d35d` upgraded in memory and a changed post template in each was rejected.

The [manifest](../manifest.json) maps the active theme, query, preview, Source, cache and storage changes. Ghost's `core/frontend/helpers/get.js` can fetch an extra row, remove the current ID and leave the original total. The [D1 query](../../packages/database/src/index.ts) excludes the ID before counting and limiting. The tested templates expose the items only. [G05](../gaps.md#g05) and [G06](../gaps.md#g06) retain the query subset, general theme packages, paid and paywall behavior, custom settings and distributed cache checks. The external gitlink trees remain unaudited. No exception was approved.

### Reproduction

Use the [workspace checks](../../docs/workspace.md), [manifest checks](../manifest/README.md#check-the-baseline) and [related posts comparison](../../packages/parity/README.md#compare-related-posts-and-uploaded-layouts). The clean reference matched `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Persistent Admin, Source and Content API smoke passed. Writes used disposable SQLite Ghost, loopback mail and local workerd with D1 and R2 under Node 26.15.0, pnpm 11.25.0 and Chrome.

- Ghost passed 36 existing checks in 550.81 s with the Worker-only cancellation check skipped. The restored related scenario passed in 16.79 s. Swapping the first two observed cards failed the ordering assertion on both targets.
- The final Worker build passed 37/37 in 170.36 s with `PARITY_WORKER=1 pnpm parity --exclude test/storage.test.ts --reporter=verbose`. The storage check applies only to Ghost. The two focused Worker theme tests passed in 10.77 s.
- Frozen install, typecheck, lint, formatting, 44 D1 tests, build, Worker smoke, two image HTML tests, manifest regeneration and verification, 17 inventory and graph tests and Git diff checks passed. Vite still warns about chunk size. The manifest retains 10,202 paths, 69 groups, seven pending decisions, zero cycles, zero missing providers and no complete groups.

The active client lacked a project role selector. The local CLI prompt exposed the parameter without project descriptions. The 14 checked-in definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the role instructions, models and efforts for analyzer, database_migrator, complex_migrator, test_writer, reviewer and visual_reviewer. The orchestrator integrated the changes, implemented uploaded templates and queries, fixed the review findings and handled verification and GitHub. The CLI was signed out. Public REST supplied native dependencies and the verified owner connector advanced main against its expected parent. All 21 blobs and the fetched tree matched the index. GitHub confirmed one evidence comment and closure as completed.

## Batch 12 · Source settings and metadata

**Verified [#29](https://github.com/lukonik/ghostflare/issues/29#issuecomment-7886398840) on [main at 875407d](https://github.com/lukonik/ghostflare/commit/875407d5bb6ce9db1789c36e82cf98e8f7c5a134) on 2026-12-20.** The clean base was `3966065`. Issues #1–28 were completed with evidence on main. The native blockers for #29 were #19, #20, #27 and #28. This batch covers #29 only.

### Results

- **Ported Source behavior.** The 19 declarations from bundled Source 1.7.7 drive navigation, headers, typography, feeds, bylines, post controls and the footer. Both targets restored the saved values and the rendered layout after switching to an uploaded theme and back. The 22-post fixture matched Highlight, Magazine and Search, including featured order after removing the lead. The smaller publication matched Landing, Off, List, Grid, the mobile menu, secondary links, a tag, a post and a page.
- **Ported public metadata and routes.** Apply [0013](../../packages/database/migrations/0013_featured_posts.sql) and [0014](../../packages/database/migrations/0014_sharing_metadata.sql) in order. Published posts, pages and tags retain sharing overrides. Head comparisons covered edits, clearing, escaping, social images, an external canonical and a local JSON-LD URL. Explicit excerpts stayed public while anonymous HTML and keyed reads withheld the protected body. Missing slashes, case, page one, AMP, feed and edit aliases returned the expected locations and statuses. A missing page returned 404 and linked home.
- **Adapted Admin and storage.** Owners and Administrators can customize the active Source theme. Changing staff roles took effect immediately. An invalid patch preserved the prior values. Numeric text values became strings after reactivation as in Ghost. The Worker preview scrolled while links and forms stayed inert. Unsaved changes stayed private, survived a failed save and reached a second reader after retry. Conditional R2 writes merged independent edits and preserved the previous version on failure. Eight historical template sets through `3966065` upgraded in memory and a modified index failed for each set.
- **Replaced cache behavior.** The public cache now separates the structured data flag, theme, R2 version and D1 revision. Warm HTML refreshed after a successful edit and survived a rejected edit. The [manifest](../manifest.json) records the operations for Ghost, Admin, Portal, Sodo Search and the storage and cache adapters. All six groups remain in progress.

### Review and limits

Independent code review caught incomplete taxonomy aliases, search confined to visible cards, a preview that blocked scrolling, missing sharing overrides and a Share dialog that ignored the canonical. The fixes passed targeted checks and final review. The previous build failed the new numeric-text and custom-share assertions. The rebuilt Worker passed both.

Independent visual review compared 24 pairs at 1280 × 800 and 390 × 844 under the ignored `packages/parity/test-results/source-settings/` and `source-layouts/` directories. Review found a mobile card spacing error and a missing stock cover. The corrected spacing and a decoded, controlled cover with matching alt text passed reinspection. Minor mobile menu and Highlight spacing differences remain.

The default configuration keeps structured data off like the private reference. The two head comparisons enabled it explicitly. The Worker adapts sharing and search locally. Both browsers checked the Share hash. External Portal and Sodo scripts stayed blocked, so dialog appearance, ranking and keyboard parity remain open. Featured status and sharing overrides use the Admin API. See [G05](../gaps.md#g05), [G06](../gaps.md#g06) and [G12](../gaps.md#g12) for remaining differences including long menus, remote image dimensions, concurrent activation, custom routes and the limits of the bundled-theme comparison.

### Reproduction

Use the [workspace checks](../../docs/workspace.md), [Source scenarios](../../packages/parity/README.md#compare-source-settings-and-metadata) and [manifest checks](../manifest/README.md#check-the-baseline). The read-only reference matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Persistent reference smoke passed. Writes used disposable Ghost publications, a local mail sink and local workerd with D1 and R2. The environment used Node 26.15.0, pnpm 11.25.0 and Chrome.

- Ghost passed 37 checks in 565.03 s with one Worker-only skip during integration. The final focused run of `pnpm parity source- --reporter=verbose` passed four shared scenarios in 55.91 s and skipped the Worker preview. The changed runs on both targets failed all three intended assertions for layout, card order and validation status.
- With `PARITY_WORKER=1`, the restored five Source checks passed in 19.84 s. The full `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 42/42 in 191.31 s. Storage applies only to Ghost.
- Frozen install, typecheck, lint, formatting, 46 D1 tests, production build, 11 Worker tests, manifest regeneration and verification, 17 inventory and graph checks and Git diff checks passed. Vite still warns about chunk size. The manifest retains 10,202 paths, 69 groups, seven pending decisions, zero cycles, zero missing providers and no complete groups.

The client lacked a project role selector. The local CLI prompt exposed the parameter without project descriptions. The 14 checked-in definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts followed the role instructions, models and efforts for two complex_migrator assignments, test_writer, reviewer and visual_reviewer. The orchestrator integrated the changes, resolved findings and handled verification and GitHub. The CLI was signed out. Public REST supplied native dependencies. The verified owner connector advanced main against its expected parent. All 49 blobs and the fetched tree matched the index. GitHub confirmed one evidence comment and closure as completed.

## Batch 13 · Admin interactions

**Verified [#30](https://github.com/lukonik/ghostflare/issues/30#issuecomment-7886954738) on [main at 51e578b](https://github.com/lukonik/ghostflare/commit/51e578bb907de0fa5f230c54810a521090eb0987) on 2026-12-20.** This batch covers #30 only. The clean base was `dbc53b8`. All 29 earlier issues had completed closures with evidence on main, including the six native prerequisites #19, #20, #21, #22, #23 and #26.

### Results

- **Navigation and forms.** The [paired Owner flows](../../packages/parity/test/admin-interactions.test.ts) traversed Posts → Pages → Tags and returned through browser history. Settings opened with Ctrl+comma. The editor arrow returned to Drafts and Posts cleared the filter. Mobile drawer focus, Escape and Ctrl+B worked at 390 × 844. Both publications rejected a blank tag name before writing, linked the error to Name and retained the description. After a controlled 400, Ctrl+S retried once with the displayed slug. The 201 response, saved form, list and fresh read agreed.
- **Editor and recovery.** The [editor comparison](../../packages/parity/test/admin-editor.test.ts) moved from the title to Koenig, toggled settings with Ctrl+period and checked focus in both directions. A controlled 422 left the prior revision intact. Focusing Retry sent no write. Enter saved the revision once. Ctrl+P showed the latest title and body, Ctrl+Shift+P opened Publish and Escape left a draft after reload. Enter in the title added a first paragraph without replacing the original.
- **Visual comparison.** Independent review compared 23 pairs at 1280 × 800 and 390 × 844. The ignored captures are under `packages/parity/test-results/admin-interactions/` and `admin-editor/`. Review caught premature saved-tag captures, the exposed mobile editor behind settings and dense tag rows. Reinspection confirmed the loaded forms, full-width panel and stacked rows. [G15](../gaps.md#g15) classifies the remaining layout, focus and control differences. Author status views need combined filters that preserve the author restriction. Missing sidebar destinations, advanced editor and tag fields, preview controls and other shortcuts remain open. No exception was approved.

The [manifest](../manifest.json) records the navigation and editor ports, adapted tag writes, replacement sidebar controls and reused Koenig API. All four groups remain in progress. No database migration is needed.

### Checks and review

Follow the [Admin comparisons](../../packages/parity/README.md#compare-admin-interactions), [workspace checks](../../docs/workspace.md) and [manifest procedure](../manifest/README.md#check-the-baseline). The pin and persistent smoke check passed for Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Browser writes used isolated Ghost and local Worker publications. The environment used Chrome, Node 26.15.0 and pnpm 11.25.0.

- Ghost passed 3/3 in 53.00 s. The changed run failed at both missing descriptions and the incorrect published status. The restored run passed 3/3 in 53.42 s. The final tag checks also passed 2/2 in 33.91 s.
- The previous Worker build lacked the post word count. Initial integration also exposed an empty submitted slug and missing drawer state. Independent code review caught the filtered return path and an implicit retry on title blur. After corrections the Worker passed 3/3 in 14.32 s and `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 45/45 in 203.15 s with `PARITY_WORKER=1`. Storage is Ghost-only.
- Review then identified an edit that could be lost between tag creation and the session refresh. Holding that request exposed an enabled departing form at both widths. The final guard keeps it locked until the fresh form takes over. After rebuilding, `pnpm parity admin-editor admin-interactions tags.test tags-management --reporter=verbose` passed 5/5 in 24.63 s on the Worker, including that transition, rename and deletion. The full 45 ran before this last guard.
- Frozen install, typecheck, lint, formatting, 46 D1 tests, production build, 11 Worker tests, regeneration and verification of the manifest, 17 inventory and graph checks and Git diff checks passed. Vite still warns about bundle size. The manifest covers 10,202 paths and 69 groups with seven pending decisions, zero cycles, zero missing providers and no complete groups.

The client lacked a project role selector. The local CLI exposed the parameter without the project descriptions. The 14 checked-in definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the specified instructions, models and efforts for two ui_migrator assignments, test_writer, reviewer and visual_reviewer. The orchestrator handled integration, verification and publication. The GitHub CLI was signed out. Public REST supplied native blockers. The verified owner connector advanced main against the expected parent. All 14 blobs and the fetched tree matched the index. GitHub confirmed one evidence comment and closure as completed.

## Batch 14 · Member profiles and subscriptions

**Verified [#31](https://github.com/lukonik/ghostflare/issues/31#issuecomment-7887422742) on [main at c8a9e74](https://github.com/lukonik/ghostflare/commit/c8a9e74636ebb7cb9d2cda49e83d6203c97783da) on 2026-12-20.** This batch covers #31 only. The clean base was `3a19be4`. The first 30 issues had completed closures and evidence on main, including #17, the sole native prerequisite.

### Results

- **Reader and Admin.** The [HTTP comparison](../../packages/parity/test/member-preferences.test.ts) followed a captured signup link, changed the profile and subscriptions, then compared the reader with Admin browse by email and read by ID. The UUID, name and active choices agreed. Both targets returned the legacy reader flag `subscribed: false` even with a subscription. Admin's flag followed the active list. Both honored signed preference changes without creating a session, rejected a mismatched reader and accepted partial and full one-click unsubscribe requests.
- **Same email, separate sessions.** At 1280 × 800 and 390 × 844 the [Portal comparison](../../packages/parity/test/member-portal.test.ts) picked only the optional newsletter, saved a new name, added the default and verified both switches in Admin. Unsubscribe cleared both switches and comment notifications. Member logout returned 204. Signing back in restored the same member with the choices still off. The Owner retained staff access and the original name throughout. [Role checks](../../packages/parity/test/editorial-permissions.test.ts) allowed Super Editor and Administrator to browse members and denied Editor after a role change on the same session.
- **Storage and scope.** Apply [migration 0015](../../packages/database/migrations/0015_member_preferences.sql) after 0014. Existing accounts start with no newsletter selections because earlier signups recorded no consent. Verified new accounts get active defaults unless they submit an explicit selection. An empty list opts out. [D1 tests](../../packages/database/test/members.test.ts) check upgrades, concurrent signup, event counts, archived choices, session checks, pagination and rollback. The [manifest](../manifest.json) records the Portal and Admin ports, D1 replacement and reuse of Portal 2.72.0 in the reference browser.
- **Review.** Independent code review caught a malformed list that could clear subscriptions, stale tabs acting on the next reader and a 100-newsletter directory limit. Reinspection cleared the fixes. Both targets preserved choices after a null entry. Worker-only checks covered stale saves and logout plus a selected 101st newsletter. Independent visual review compared 20 screen pairs under the ignored `packages/parity/test-results/member-portal/`. Contact support and Get help were missing. Both were added and the configured sender matched on reinspection at both widths. [G16](../gaps.md#g16) records the read-only Admin detail and email address, stricter handling of ambiguous selections, visual differences and untested delivery and billing.

### Verification

Use the [paired commands](../../packages/parity/README.md#compare-member-profiles-and-subscriptions), [workspace checks](../../docs/workspace.md) and [manifest checks](../manifest/README.md#check-the-baseline). The read-only checkout matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Reference smoke passed. The comparisons used disposable publications, loopback mail, local D1 and Chrome with Node 26.15.0 and pnpm 11.25.0.

- Ghost passed six shared checks in 87.38 s. After the sender comparison was added, the restored member checks passed 4/4 in 59.23 s with two Worker-only skips. On each target, changed mode detected the stale default and one incorrect Admin switch at each width.
- The first full Worker run passed 49/50. The settings check still expected a dialog named Subscribe. It now checks the saved publication title and Sign up button. The rebuilt Worker passed 10/10 targeted checks in 36.07 s. With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 51/51 in 218.58 s. Storage is Ghost-only.
- Frozen install, typecheck, lint, formatting, production build, 52 D1 tests, 11 Worker tests, manifest regeneration and verification, 17 inventory and graph checks and Git diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths and 69 groups, with seven pending decisions, zero cycles, zero missing providers and no complete groups.

The client lacked a project role selector and the local CLI prompt lacked project descriptions. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the specified instructions, models and efforts for auth_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The independent code review and recheck completed. An automated flag stopped a supplemental reviewer run on the final sender and test edits. The orchestrator checked those changes and ran the tests. The CLI was signed out. Public REST supplied native blockers. The verified owner connector advanced main against the expected parent. All 33 blobs and the fetched tree matched the index. GitHub confirmed one evidence comment and closure as completed.

## Batch 15 · Paid tiers and access

**Verified [#32](https://github.com/lukonik/ghostflare/issues/32#issuecomment-7887828302) on [main at 2e551f5](https://github.com/lukonik/ghostflare/commit/2e551f5f4dc7735fd3ca185478f36e6882d922d7).** The clean starting commit was `d73ddaf`. Issues #1–31 had completed closures and evidence on main. The sole prerequisite for #32 was #31. This batch kept the tier directory, grants, post audience and reader checks together. Billing remains under #33.

### Results

- **Publisher.** The [Admin comparison](../../packages/parity/test/tier-admin.test.ts) created a tier priced at $8 monthly and $80 yearly, restricted a draft to it and confirmed the selection after reloading. The unpublished slug returned 404. A paid UUID preview and the chosen tier showed the full body. Free, different and unknown tiers hid it. Worker checks also preserved a multiline benefit during a price edit and kept newsletters unchanged when staff added and removed a complimentary subscription. See the [local steps](../../docs/workspace.md#restrict-a-post-to-a-paid-tier).
- **Reader.** In the [access comparison](../../packages/parity/test/tier-access.test.ts), anonymous and free readers saw only the public paragraph and the appropriate signup or upgrade action. Matching readers saw both articles in full. The other paid tier unlocked the paid article and kept the selected article locked. Two readers briefly shared the same tier. Revoking one left the other unaffected. Switching, revoking and restoring a grant changed access on the next request with the original cookie. Admin and member responses agreed. Keyed Content API reads retained the public view, even with a member cookie.
- **Warm reads.** A second local Worker returned anonymous hits and bypassed the shared cache for signed-in HTML. Changing a public post to a selected tier withdrew the private paragraph from the warmed article, metadata, home, RSS and keyed slug and browse responses. The public tier directory and upgrade text reflected a rename. [Migration 0016](../../packages/database/migrations/0016_tiers.sql) keeps existing readers free. [D1 tests](../../packages/database/test/tiers.test.ts) cover rollback and retry, bylines, scheduled dates, pending mail, validation, archive behavior, large bodies and more than 100 tier links.
- **Reference boundary.** With billing unconfigured, a Ghost probe removed the product while the member still appeared complimentary. The [isolated provider fixture](../../packages/parity/ghost-complimentary-tiers.cjs) reports readiness during product updates only. Ghost still calculates status and serves each request. The Admin browser supplies placeholders on settings reads to reveal **Add tier**. This verifies permanent complimentary grants. Expiry, purchases, provider events and distributed cache behavior remain open. No real mail or payment requests were sent.

### Review and verification

Independent review found an upgrade failure for an empty publication title, an Author edit that could drop a tier by repeating another ID, and a missing upgrade destination. The fixes passed reinspection. Additional checks cover directory pagination, malformed grants, metadata and the price edit. Independent visual review used 28 Source pairs at 1280 × 800 and 390 × 844 plus two desktop Admin pairs under the ignored `packages/parity/test-results/`. Source's “Read more” query omits the tier relationship. Its card stays locked even for a reader who can open that selected-tier article. The corrected Worker excerpt and lock matched on reinspection. [G05](../gaps.md#g05), [G06](../gaps.md#g06), [G09](../gaps.md#g09) and [G16](../gaps.md#g16) record differences in spacing, fixtures, Admin controls and coverage. The [manifest](../manifest.json) records the affected operations. No new exception was approved.

Use the [paired commands](../../packages/parity/README.md#compare-paid-tiers-and-access) and [manifest checks](../manifest/README.md#check-the-baseline). The clean reference and smoke check matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The comparisons used Chrome, disposable Ghost publications, loopback mail and local Workers with Node 26.15.0 and pnpm 11.25.0.

- Ghost passed four shared checks in 68.71 s with one Worker-only skip. With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 55/55 in 240.28 s. Storage is Ghost-only. After the benefit preservation change the rebuilt Worker passed 5/5 targeted checks in 20.76 s.
- Both changed runs detected the deliberately stale paragraph at the revoked reader's raw HTML check. Restored runs passed on Ghost in 20.24 s and the Worker in 8.94 s.
- Frozen install, typecheck, lint, formatting, production build, 60 D1 tests, 11 Worker tests, manifest regeneration and verification, 17 inventory and graph checks and Git diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths and 69 groups with seven pending decisions, no cycles, no missing providers and no complete groups.

The client lacked a project role selector and the local CLI prompt lacked project descriptions. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the specified instructions, models and efforts for database_migrator, ui_migrator, test_writer, reviewer, visual_reviewer and complex_migrator. After repeated timeouts on Ghost's settings screen, complex_migrator traced the wait to a blocked font preload. The browser fixture now serves empty CSS locally. The signed-out CLI could not read dependencies. Public REST supplied native blockers. The verified owner connector advanced main against the expected parent. The fetched tree matched all 52 staged files. GitHub confirmed one evidence comment and closure as completed.

## Batch 16 · Billing changes and member access

**Verified [#33](https://github.com/lukonik/ghostflare/issues/33#issuecomment-7889203609) on [main at 445fc25](https://github.com/lukonik/ghostflare/commit/445fc25226e8b977dfca5033f8656a3b870072a2).** The clean starting commit was `3bcfcd3`. Issues #1–32 had completed closures and evidence on main. The only prerequisite for #33 was #32. This batch followed one linked reader through subscription changes, account reads and paid page requests.

### Results

- **Controlled deliveries.** The [shared comparison](../../packages/parity/test/billing-access.test.ts) configured a disposable publication, loopback mailbox and [provider](../../packages/parity/stripe-provider.ts). Both Ghost and the Worker returned 400 for a missing signature and 401 for a wrong signature, changed bytes or an expired timestamp. Both accepted a valid rotated signature. An unknown customer and a multi-item notification returned 200 with access unchanged. No real payment or mail service was used.
- **Activation and renewal.** A same-tier staff grant initially unlocked both pages. An incomplete subscription removed the grant and left both pages locked. Activation on Harbor opened the paid and Harbor-only pages with the original cookie. Renewal moved the period end forward. Repeated activation and renewal left one subscription, and a late activation event preserved the renewed date. Each accepted change for the linked subscription reads current provider state. The comparison checks member and Admin responses and the private paragraph in raw Source HTML, including anonymous reads on both sides of a signed-in read.
- **Changes and cancellation.** Both publications assigned a new weekly product to the lowest-priced active monthly tier and recognized a legacy complimentary price. Changing to Channel locked the Harbor page and kept the paid page open. Scheduling cancellation preserved access and displayed the expiry. An annual price on the same product continued access. Final cancellation removed access to both pages and the active plan from Account. Admin retained the canceled annual subscription. A duplicate cancellation and a delayed tier change left the reader free.
- **Storage and concurrency.** [Migration 0017](../../packages/database/migrations/0017_paid_subscriptions.sql) preserves prior grants and links provider records to member profiles. The [repository](../../packages/database/src/subscriptions.ts) reads a version before contacting the provider and checks it again inside a D1 batch. An unchanged snapshot rotates that version without duplicating member changes or history. [Database tests](../../packages/database/test/subscriptions.test.ts) cover rollback, retry, concurrent reads, changed products, overlapping plans, prices without fixed amounts and more than 100 subscriptions.

### Review and verification

The [manifest](../manifest.json) identifies ported subscription rules and replacement HTTP routing and D1 storage. The source trace starts at `ghost/core/server/web/members/app.js`, follows `WebhookController.handle`, `saveSubscriptionChange`, `MemberRepository.linkSubscription` and `ProductRepository.getDefaultProduct`, and checks `linked-subscription.ts`, `members_resolved_subscription` and `attachSubscriptionsToMember`. The comparison draws on Ghost's `ghost/test/e2e-api/members/webhooks.test.js` and `stripe-webhook-outcomes.test.ts`.

Independent review found that a price change could leave the old tier unlocked, an incomplete subscription could leave a staff grant in place and an older retrieval could win after a newer unchanged observation. Fixes use product links, reconcile same-tier grants and check versions even on retries. A second review and recheck covered default products, daily and weekly prices, nullable amounts and legacy complimentary status. [G09](../gaps.md#g09) records an outstanding difference for separate simultaneous plans. Ghost attempts to cancel a separate legacy Stripe complimentary subscription when a new paid plan starts. The Worker keeps that access until a cancellation arrives for the complimentary subscription. The comparison verifies a single subscription. It does not exercise provider mutations, invoices, checkout, hosted D1 or real billing.

The [Ghost fixture](../../packages/parity/ghost-stripe.cjs) initializes the pinned Stripe client with synthetic settings after seeding customer and product links. An early probe without a default product link caused Ghost to attempt product creation, which the substitute refused. The final comparison supplies that link on both targets and leaves the new weekly product unlinked. The [browser check](../../packages/parity/billing-views.ts) supplies the paid-members setting on Ghost Admin reads, empty CSS for an external font preload and the local Portal 2.72.0 bundle. Independent review of nine screenshot pairs under the ignored `packages/parity/test-results/billing/` confirmed active, canceling and ended states in desktop Admin and Account at 1280 × 800 and Account at 390 × 844. The Worker price fits after a layout fix. [G16](../gaps.md#g16) records missing billing actions, receipts, the Admin menu and layout differences. No exception was approved.

Use the [paired commands](../../packages/parity/README.md#compare-subscription-changes), [workspace checks](../../docs/workspace.md) and [manifest checks](../manifest/README.md#check-the-baseline). The reference checkout and smoke check matched Ghost 6.85.0 at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. Checks used Node 26.15.0, pnpm 11.25.0, Chrome, Docker and local Workers.

- Both changed runs failed at `ended subscriber paid-ferry-dispatch access` when the comparison inserted the stale private paragraph. Restored runs passed on Ghost in 22.62 s and the Worker in 9.03 s.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 56/56 in 482.46 s with exit 0. Storage is Ghost-only.
- The first two full runs passed all assertions but exited 1 on an unhandled Playwright error in [the Admin tag test](../../packages/parity/test/admin-interactions.test.ts). After focused reproduction, complex_migrator moved route cleanup until after the saved form mounts. Removing the last route earlier could release a session refresh while the test still held it. Independent review confirmed the lock check still runs before allowing the request. Both changed runs detected the missing description at each width. The corrected test passed 2/2 on Ghost in 34.95 s and 2/2 on the Worker in 12.57 s.
- Frozen install, typecheck, lint, formatting, production build, 73 D1 tests, 11 Worker tests, manifest regeneration and verification, 17 inventory and graph checks and Git diff checks passed. Vite still warns about chunk size. The manifest covers 10,202 paths across 69 groups with seven pending decisions, no missing providers, no cycles and no complete groups.

The client lacked a named role selector and the local CLI prompt lacked the project descriptions. All 14 role definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the specified instructions, models and efforts for database_migrator, test_writer, reviewer, visual_reviewer and complex_migrator. An automatic flag interrupted the first reviewer after findings arrived. A fresh independent reviewer completed review and rechecked the fixes. The CLI was signed out. The verified owner connector read native blockers and advanced main against the expected parent. The fetched tree matched all 30 staged files. GitHub confirmed one evidence comment and completed closure.

## Batch 17 · Newsletter audiences and previews

2026-12-20 · **Verified [#34](https://github.com/lukonik/ghostflare/issues/34#issuecomment-7889830039) on [main at 236dc05](https://github.com/lukonik/ghostflare/commit/236dc05b26aeed9d58740af7f2b5494121e2a618).** The clean base at `14d1524` matched the previous handoff and main. Issues #1–33 were closed as completed with evidence, including the sole prerequisite #31. This batch covers selection and preview. Delivery stays under #35.

### Expected and observed

The [three comparisons](../../packages/parity/README.md#compare-newsletter-audience-and-email-preview) ran against pinned Ghost 6.85.0 and the built Worker. The disposable publications used separate IDs, cookies, URLs and keys. Comparisons used synthetic addresses and slugs across targets, then each publication’s own post address, newsletter UUID and example unsubscribe metadata. The Ghost fixture enabled paid controls with synthetic Stripe settings and routed requests to loopback. A local mailbox captured transactional mail and a rejecting endpoint counted bulk requests. External font CSS was stubbed.

| Check | Ghost and Worker result |
| --- | --- |
| [Subscriber selection](../../packages/parity/test/newsletter-preview.test.ts) | Six members produced exact sets of 3 on the primary list and 4 on Dockside Dispatch. The second list had 2 free, 2 complimentary under the paid option, 1 Harbor Pass, 1 Channel Pass and 3 in the union of free and Harbor. The unsubscribed member never appeared. The editor requested the Channel count and showed 1 subscriber. |
| Preview and cancellation | Both targets returned the title or custom subject, bold text, inline and button destinations without tracking and the newsletter unsubscribe link. Free and Channel previews withheld the protected paragraph in HTML and plaintext and offered an upgrade. Paid and Harbor previews included it. Canceling review left a private draft with unchanged Lexical, no email and no additional mail. Ghost also recorded zero bulk requests and zero email rows. |
| [Staff access](../../packages/parity/test/newsletter-roles.test.ts) | Anonymous reads returned 403. Author and Editor could preview, but member queries returned 403. The Editor changed choices without querying members. Italic text and the relative URL, query and fragment survived. Invalid selectors returned 422 and a missing newsletter returned 404. |
| [Koenig email cards](../../packages/parity/test/newsletter-cards.test.ts) | Both editors reopened the original document. Preview HTML and plaintext showed the example first name, status, formatted link and only the matching CTA and button URL. The UUID web preview, published Source page and keyed Content API omitted both email-only card types. Site publication created no email. |

### Implementation and review

The [manifest](../manifest.json) traces Admin publish options, recipient filters and preview queries through Ghost's email controller, service, renderer and Koenig nodes. The Worker ports status and tier filters and gated content, replaces membership lookup with D1 queries and renders a sandboxed preview with a plaintext alternative. It reuses Koenig’s two email cards. [Migration 0018](../../packages/database/migrations/0018_newsletter_audience.sql) preserves consent, separates suppression from subscription and versions the optional subject with the post. D1 checks covered disabled addresses, overlapping access, 111 tier terms and 105 distinct matches across two pages from a fixture of 210 readers.

Review found that public posts could preselect all computed tiers. Only tier-restricted posts now seed the specific list. The comparison removes the inherited Harbor selection explicitly when switching to Channel. Independent rechecks covered the example status helper, the Editor identity after role change, oversized UTF-8 input, skipped hidden CTAs and a sanitized 422 for a link made invalid by personalization. Three paired captures at 1280 × 800 and 390 × 844 confirmed that Continue, Close and Upgrade fit after the layout fixes.

[G08](../gaps.md#g08) and [G15](../gaps.md#g15) record open differences. Publishing affects only the site. The Worker shows a read-only subject, accepts edits by Admin API and lacks Ghost's Test and share actions. Labels, saved segments, custom branding, additional helpers, email-client rendering and provider suppression updates remain outside the comparison. No exception was approved.

### Checks

- Reference checkout and smoke passed at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The upstream tree stayed clean. Checks used Node 26.15.0, pnpm 11.25.0, Chrome, Docker and local Workers.
- `pnpm parity newsletter- --mode changed` failed on both targets as intended for a leaked paragraph, a paid CTA in free HTML and an incorrectly successful member lookup. Restored `pnpm parity newsletter-` passed 3/3 on Ghost in 48.47 s and 3/3 on the Worker in 11.10 s.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 59/59 in 256.28 s with exit 0. Storage is Ghost-only.
- Frozen install, typecheck, lint, formatting, production build, 77 D1 tests, 15 Worker tests and Git diff checks passed. Vite still warns about chunk size. Regeneration, manifest verification and 17 inventory and graph tests passed. The 10,202 paths in 69 groups still have seven pending decisions, no missing providers, no cycles and no complete groups.

The client had no named role selector and the CLI prompt lacked the project descriptions. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the role instructions, models and efforts for database_migrator, ui_migrator, test_writer, complex_migrator, reviewer and visual_reviewer. The GitHub CLI was signed out. The verified owner connector handled native blocker checks and publication. Main advanced from the expected parent and the fetched tree matched all 37 staged files. GitHub confirmed one evidence comment and completed closure.

## Batch 18 · Controlled newsletter delivery

**Verified [#35](https://github.com/lukonik/ghostflare/issues/35#issuecomment-7890517272) on [main at a2e7bcc](https://github.com/lukonik/ghostflare/commit/a2e7bcc29d9c759d19fa2c33433c53eeb0c9fa50).** This batch covers immediate publication to the site and a selected newsletter. Ghost used the pinned SQLite fixture and single-recipient Mailgun forms in test mode. The Worker used local D1, Miniflare Queues and a JSON receiver. Both sent only to a disposable loopback service. No reader received mail.

| [Delivery comparison](../../packages/parity/test/newsletter-delivery.test.ts) | Expected and observed on both targets |
| --- | --- |
| Select and confirm | The Owner reviewed two subscribers on Dockside Dispatch. The receiver saw nothing before confirmation. The post became public while the receiver held a submission. |
| Partial failure and retry | After one refusal, staff saw one of two processed. Anonymous requests to read status or retry returned 403. An Author could read status but retry returned 403. The Owner retried only the refused address. Staff saw two of two submitted. |
| Prevent duplicates | A concurrent retry and a retry after completion returned 400. Withdrawal and republication preserved the edition. The receiver accepted each address once. |
| Remove a subscriber | The signed one-click request returned 201 and preserved the other list. The free-only follow-up reached just the remaining eligible free reader. The new opt-out, original opt-out, other list and complimentary member were excluded. |
| Gate the content | Both remaining subscribers received the opening. Only the Harbor Pass member received the protected paragraph in both HTML and plaintext. |

### Implementation and review

The [manifest](../manifest.json) traces the publish and retry controls, Admin requests, Ghost email service and job handoff. [Migration 0019](../../packages/database/migrations/0019_newsletter_delivery.sql) and the [outbox](../../packages/database/src/newsletters.ts) commit the edition and intended recipients with publication. The [Worker](../../apps/worker/src/posts/delivery.ts) queues the email ID and sweeps for missed work every minute. Each attempt checks current consent, suppression, address and access. A stable recipient key and a fresh claim token protect against overlapping consumers and late responses.

The Worker-only comparison confirmed that a 429 retries with the same key. A lost response blocked manual retry and Queue replay. The editor warned about a possible duplicate. [Worker checks](../../apps/worker/test/delivery.test.ts) recovered a failed enqueue with overlapping consumers. [D1 checks](../../packages/database/test/newsletters.test.ts) covered rollback, a 1,995,090-byte document, 105 opt-outs, withdrawal, three throttled attempts and interruption after acceptance. Independent review verified the 24-hour recovery cutoff, preserved outcomes after deletion, legacy rows without an audience, the address restriction and safe replay.

Four screenshot pairs at 1280 × 800 showed the selection, sending status, partial failure and completion. Visual review confirmed that the subject and actions fit. Ghost opens Post analytics after confirmation. The Worker defaults to site only and shows progress and retry in the editor. [G08](../gaps.md#g08) and [G15](../gaps.md#g15) record the differences, including the earlier audience snapshot, retained addresses, missing estimates and layout. Mobile and keyboard-only delivery checks, hosted infrastructure, real transport, scheduled or email-only sends and engagement metrics remain unverified. No exception was approved.

### Checks

- Ghost v6.85.0 checkout and smoke passed at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The reference stayed clean. Checks used Node 26.15.0, pnpm 11.25.0, Docker, Chrome and local Workers.
- `pnpm parity newsletter-delivery --mode changed` failed at the intended follow-up recipient assertion on each target when the compared result included an unsubscribed reader. Restored Ghost passed the shared scenario in 23.47 s and skipped the Worker-only check. Both restored Worker scenarios passed in the full run and again in the focused rerun.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 60/61 in 447.98 s. The Image slash menu timed out. On the unchanged build the image comparison passed alone in 11.59 s. A combined rerun of `test/newsletter-delivery.test.ts`, `test/image.test.ts` and `test/authors.test.ts` passed 4/4 in 35.02 s. The author editor had timed out in an earlier run during a build and passed in the full run and focused rerun. All 61 Worker scenarios passed across runs. Storage is Ghost-only.
- Frozen install, typecheck, lint, formatting, production build, 89 database tests, 18 Worker tests and Git diff checks passed. Vite retained its chunk-size warning. Manifest regeneration and verification and 17 inventory, manifest and graph tests passed. The 10,202 paths in 69 groups now have six pending decisions, no missing providers, no cycles and no complete groups.

The client lacked a named role selector and the CLI prompt lacked the project descriptions. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the role instructions, models and efforts for database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The GitHub CLI was signed out. The verified owner connector checked native blockers and advanced main from the expected parent. The fetched tree matched all 42 staged files. GitHub confirmed one evidence comment and completed closure.

## Batch 19 · Post discussion and moderation

**Verified [#36](https://github.com/lukonik/ghostflare/issues/36#issuecomment-7891005944) on [main at 9c24c4e](https://github.com/lukonik/ghostflare/commit/9c24c4e14bfa52f65f80be2895715532f6a79871).** The [previous handoff](https://github.com/lukonik/ghostflare/commit/46fad3fd81e2408ef53ad84756e684eef181bb5f) matched main and the completed issues through #35. The only prerequisite for #36 was completed #31. This batch follows one discussion through Source, two member accounts, anonymous reads and Admin. Staff and member sessions stayed separate even when they shared an email address.

| [Shared comparisons](../../packages/parity/README.md#compare-post-discussion-and-moderation) | Expected and observed on Ghost v6.85.0 and the local Worker |
| --- | --- |
| Posting and viewing | With comments off, browsing and posting returned 405 and Source omitted the discussion. Paid-only posting returned 403 for a free member and 201 with a complimentary grant. With all members enabled, a member posted, another replied, and the author edited the original. Vote state stayed private to each reader. |
| Unauthorized actions | Anonymous and staff-cookie-only posts returned 401. Another member could neither edit nor delete the comment. Anonymous, member and Editor attempts to hide it returned 403. The Editor could not browse the queue or disable a member. |
| [Moderation](../../packages/parity/test/comments-api.test.ts) | The Owner hid a parent and a leaf. Fresh reads omitted the leaf and kept a redacted parent with a visible reply. Staff retained the hidden text. Showing the parent restored it. Hiding a nested target replaced the snippet with `[removed]`. Staff imports normalized markup. A pinned root came first and pinning a reply returned 400. |
| [Suspension](../../packages/parity/test/comments-browser.test.ts) | Disabling a member removed the composer and retained a read-only like total. Posts, replies, edits, deletion and votes returned 403 with the reason. Reporting another member still returned 204. Enabling restored participation without republishing comments hidden by the bulk action. |
| [Loss of paid access](../../packages/parity/test/comment-access.test.ts) | Source withheld the paid text and discussion mount. The discussion API remained readable without the protected excerpt. The former subscriber could retract a vote, edit and delete their old comment. New posts and votes returned 403. A direct read after deletion returned 200 with null HTML. The thread list was empty. |

### Implementation and review

[Migration 0020](../../packages/database/migrations/0020_comments.sql) adds publication policy, restrictions, comments, votes and reports. The [repository](../../packages/database/src/comments.ts) replaces Bookshelf operations with guarded D1 batches and recursive queries. The [Worker](../../apps/worker/src/comments/index.ts) ports the access rules and reuses the pinned sanitizer. The [manifest](../manifest.json) records the Admin adaptation, Ghost server operations and the move from planned reuse to a Source port for the reader UI. Only the Ghost browser fixture loads the original Comments UI bundle.

Independent review prompted individual suspension controls, corrections to relation projections, staff excerpts and vote ordering, and a fix for links to off-page replies. The Worker check opened a reply under the 21st root, loaded the next page and found one copy. A stale reader identity returned 409. [D1 tests](../../packages/database/test/comments.test.ts) checked expiry, role loss, concurrent votes, bulk rollback and a 1,950,007-byte comment preserved after a rejected 2,010,000-byte edit.

Five pairs at 1280 × 800 covered Settings, a visible thread, moderation, the hidden parent and suspension. Visual review prompted dislike controls and closer thread styling. Ghost's sticky header partly covered the first moderation row. The Worker has a simpler Access form and queue, direct Report action and no configured support link. The plain-text composer can lose formatting on edits. The public post relation also omits the Worker preview UUID. [G02](../gaps.md#g02), [G06](../gaps.md#g06) and [G15](../gaps.md#g15) retain the differences. No exception was approved. Full API filters and relations, notifications, action history, analytics, mobile and keyboard-only workflows and hosted thread limits remain unverified.

### Checks

- Ghost checkout and smoke passed at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The reference stayed clean. Checks used Node 26.15.0, pnpm 11.25.0, Docker, Chrome, local Workers and loopback mail.
- `pnpm parity comments-api comments-browser comment-access --mode changed` failed all three intended assertions on both targets when the comparison exposed hidden text, replaced the placeholder or included the paid paragraph. Restored Ghost passed 3/3 in 47.96 s. The extended browser check passed again in 21.25 s. The rebuilt Worker passed 3/3 in 12.76 s.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` first passed 63/64. The new read-only vote assertion ran against the earlier build. After rebuilding, the added pagination setup first attempted to seed free comments in paid-only mode and correctly received 403. The fixture now switches back to all members before seeding. The full rerun passed 64/64 across 55 files in 285.19 s. Storage is Ghost-only.
- Frozen install, typecheck, lint, formatting, production build, 98 database tests, 20 Worker tests and staged Git diff checks passed. Vite retained its chunk-size warning. Manifest regeneration, verification and 17 inventory, manifest and graph tests passed. The 10,202 paths in 69 groups retain six pending decisions, no missing providers, no cycles and no complete groups.

The client had no named role selector and the CLI prompt lacked the project role descriptions. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the instructions, models and efforts for database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The GitHub CLI was signed out. The verified owner connector read native blockers and advanced main from its expected parent. The fetched tree matched all 43 staged files. GitHub confirmed one evidence comment and closure as completed.

## Batch 20 · Publication analytics

**Verified [#37](https://github.com/lukonik/ghostflare/issues/37#issuecomment-7910161414) on [main at 5e2ea80](https://github.com/lukonik/ghostflare/commit/5e2ea8006035777be24578ff4525d912b7ca365e).** This batch covers publication and post web traffic. Native dependency #17 was complete. Issues #39, #40 and #43 were also eligible and remain separate.

### Results on both publications

The [browser comparison](../../packages/parity/test/publication-analytics.test.ts) replayed eight page hits through the real public tracking scripts on Ghost v6.85.0 and the Worker. It used two published posts, one page and the homepage. One hit fell outside the default range. The [loopback provider](../../packages/parity/analytics-provider.ts) verified the signed workspace and site-specific read grant. It grouped the fixture's distinct browser identities by UTC day. The browser clock fixed Today at 18 November 2026.

| Period or report | Expected and observed on both targets |
| --- | --- |
| 20 October–18 November inclusive | 3 visitors and 7 views. Ferry traffic report received 3 visitors and 4 views. The latest post card showed 3 visitors. |
| 12–18 November | 2 visitors and 5 views across the publication. The first post received 2 visitors and 3 views. |
| Today and 11–14 October | Today showed no traffic in the publication and post views. The October query returned no content and the two recent posts at zero. |
| Post rankings and lifetime counts | The ranking's `views` field contained visitor counts of 3 and 1 in the default period. The all-time batch returned 3 and 2 including 10 October. Switching between Posts and Pages separated articles from the guide. |
| Report access | Owner and Administrator opened both screens. Super Editors could also get a reporting token. Editor, Author and Contributor received 403 for the token. All six staff roles could read the four stats routes for the Owner's published post. Anonymous calls returned 403. |

The API permission checks ran with a working provider, a 503 after a known visit and no provider. During the outage both servers returned empty or zero counts. Ghost showed zero traffic. The Worker displayed an error and Retry restored the visit and ranking. Without configuration the eligible token requests returned null and neither site included a tracker. Ghost redirected to Overview and the Worker explained the missing configuration.

### Implementation and review

[Migration 0021](../../packages/database/migrations/0021_analytics.sql) adds the collection setting and latest-post index. [D1 queries](../../packages/database/src/analytics.ts) resolve current post metadata, historical identifiers and zero-filled rankings. [Worker analytics](../../apps/worker/src/analytics/index.ts) adapts the report client and issues three-hour scoped credentials. The [Admin reports](../../apps/worker/src/admin/analytics/index.tsx) read KPIs, date ranges and rankings separately. The [manifest](../manifest.json) records the Ghost server, Admin, client and cache decisions.

The public tracking ID uses the post ID because the staff UUID also grants private preview access. The Worker kept the preview key out of public HTML and provider queries, respected setting changes on a warm permalink and omitted the tracker after withdrawal on the private preview. A signed-in free member's tracker attributes stayed out of the next anonymous response. Unit checks covered malformed counts, unsafe destinations, fixed site scopes, large D1 lookups, permission loss and rollback.

Independent review led to the single-post endpoint, a latest-post card, refreshed rankings on retry and expanded role checks. A published post returned its count, a draft returned an empty result and a missing post returned 404. Early Worker runs exposed an unsupported fetch redirect option. Manual redirect handling now avoids forwarding the reporting credential. The fixture removes only the disposable Ghost starter post for the ranking comparison.

Visual review of seven 1280 × 720 pairs confirmed the revised zero baseline, date labels, selected content tab, location order and Unknown grouping. Navigation, typography, extra filters, live counts, maps, sharing, empty states and error handling differ. Ghost's Admin font CSS was stubbed. [G10](../gaps.md#g10) and [G15](../gaps.md#g15) retain open differences. No exception was approved. Hosted ingestion, Tinybird SQL and session assignment, historical UUID mapping, non-UTC dates, daylight saving, mobile and keyboard-only use remain unverified.

### Checks

- Ghost checkout and smoke passed at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The checkout stayed clean. Checks used Node 26.15.0, pnpm 11.25.0, Docker, Chrome, disposable SQLite, local Worker and D1 instances, loopback mail and a controlled analytics service.
- [Reproduction commands](../../packages/parity/README.md#compare-publication-analytics) include the deliberate change to Total views. Both comparisons failed at 8 versus 7 as expected. The expanded restored suite passed 4/4 on Ghost in 102.88 s and on the rebuilt Worker in 27.17 s.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 68/68 across 56 files in 443.88 s. Storage is Ghost-only. The focused rerun above includes the final presentation changes, provider count validation, extended permissions and cache checks.
- Frozen install, typecheck, lint, formatting, production build, 102 database tests, 25 Worker tests and staged diff checks passed. Vite retained its chunk-size warning. The manifest regenerated and verified successfully. All 17 inventory, manifest and graph checks passed. The 10,202 paths in 69 groups retain six pending decisions, no missing providers, no cycles and no complete groups.

The client lacked a named role selector and the CLI prompt lacked project role descriptions. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the instructions, models and efforts for analyzer, database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The GitHub CLI was signed out. The verified owner connector read native blockers and advanced main from [36f007a](https://github.com/lukonik/ghostflare/commit/36f007a211344696337d01102198cbb6ebd387d9) with an expected-parent check. The fetched tree matched all 39 staged files. GitHub confirmed one evidence comment and closure as completed.

## Batch 21 · Newsletter performance

**Verified [#38](https://github.com/lukonik/ghostflare/issues/38#issuecomment-7912092621) on [main at 14e4f10](https://github.com/lukonik/ghostflare/commit/14e4f10625b2f854708f93d524f245db79eedce0).** On 2026-12-21 preflight matched the preceding handoff at [c6a8a81](https://github.com/lukonik/ghostflare/commit/c6a8a81ffc04ea79982dba7e8b4ec138e8931511). Issues #1–37 were completed with evidence on main, including both prerequisites #35 and #37. This batch covered #38 alone.

### Controlled comparison

The [shared test](../../packages/parity/test/newsletter-analytics.test.ts) published one edition to four synthetic members. Ghost 6.85.0 polled a loopback Mailgun fixture through its installed [newsletter analytics service](../../packages/parity/ghost-newsletter-analytics.cjs). The Worker accepted equivalent authenticated callbacks from the controlled provider. Both targets served the tracked links from the captured messages. The browser stopped at each redirect.

| Observation | Expected and observed on Ghost and the Worker |
| --- | --- |
| Submission | Four accepted envelopes. Both email reports initially showed four sent with zero deliveries, opens and failures. |
| Twelve delivery, failure and open events | Three delivered, two opened, one permanent failure. An exact replay and another event ID for the same delivery or open did not inflate totals. A temporary failure followed by delivery counted as delivered. The repeated permanent bounce counted once and the edition stayed submitted. |
| Unique clickers | Two readers followed the timetable. One clicked it twice and also visited the map. HEAD added no reader. A second placement of the same timetable URL went from zero to one on two visits by the first reader. The first placement stayed at two, the map at one and the edition at two. |
| Published reports | Four sent and 50% for opens and clicks in Admin and the ranking. The split reports returned 0.5 each. The older combined SQLite report truncated both fractions to zero. The post reported four recipients, two opens and a 50% open rate. |
| Access | All six staff roles could read the newsletter stats routes. Only Owners and Administrators could read link destinations. Anonymous report requests returned 403. The Worker rejected an unauthenticated event and cleared the post, counts and links when the staff session ended during polling. |

### Implementation and review

[Migration 0022](../../packages/database/migrations/0022_newsletter_performance.sql) keeps earlier editions untracked. [Event storage](../../packages/database/src/newsletter-events.ts) records a first timestamp for each outcome independently, with counters updated in the same D1 statement. [The Worker](../../apps/worker/src/analytics/newsletters.ts) asks the provider to retry a callback that races submission. The [post](../../apps/worker/src/admin/analytics/newsletter-post.tsx) and [publication](../../apps/worker/src/admin/analytics/newsletters.tsx) views read [newsletter statistics](../../packages/database/src/newsletter-stats.ts) independently of the web analytics provider. The [manifest](../manifest.json) records the server, Admin and API client operations.

Independent review found that tracking failures could interrupt a send or redirect, repeated destinations shared a counter and a rejected refresh could leave private data visible. Regression checks cover all four corrections. On registration failure the original HTML and text remain usable. On click write failure the resolved destination still works. Separate placements have their own counts. Reopening the report groups the two timetable placements into three clicks while retaining two unique readers for the post.

Visual review compared the post and both rate tabs at 1280 × 800. The revised captions, axes, charts and labeled comparison rings show matching counts and rates. Navigation, typography, local times and ports differ. Ghost's font CSS was stubbed. The Worker lacks Total subscribers, Growth, sharing and link editing. Mobile, keyboard-only use, hover, varied rates and multiple sends remain visually unchecked. [G08](../gaps.md#g08), [G10](../gaps.md#g10) and [G15](../gaps.md#g15) retain the differences. Coverage excludes live transport, hosted polling and scale, pixel loading, suppression and diagnostic history. The Worker leaves personalized links direct, limits tracking to 200 eligible placements per rendered message and can miss clicks before submission confirmation. No exception was approved.

### Checks

- Ghost checkout and smoke passed at `a52d8d396e3f39618fc704244f0bf5e925f25dd5`. The checkout stayed clean. Checks used Node 26.15.0, pnpm 11.25.0, Chrome, Docker, disposable SQLite, local Miniflare, D1 and loopback mail.
- The [comparison commands](../../packages/parity/README.md#compare-newsletter-performance) deliberately raised two opens to three. Both targets failed at that assertion. Restored Ghost and Worker comparisons passed in 27.64 s and 10.93 s respectively. Ghost also passed the newsletter delivery case and all three selected publication analytics permission and provider cases.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --reporter=verbose` passed 68/69 across 57 files in 454.83 s. Storage is Ghost-only. The sole timeout in `media-cards` occurred before video upload. The same timing failure appeared once in five runs on the preceding main. A trace showed Enter preceding Koenig’s selection update after Ctrl+End. The original case passed in three isolated runs with the same built files and in 9.09 s on standalone rerun in this checkout. [G03](../gaps.md#g03) records the open timing issue. The media comparison was unchanged.
- Frozen install, typecheck, lint, format, build, 110 database tests, 28 Worker tests and staged diff checks passed. Vite retained its chunk-size warning. Manifest regeneration and verification and all 17 inventory, manifest and graph tests passed. The 10,202 paths in 69 groups retain six pending decisions, no missing providers, no cycles and no complete groups.

The client lacked a named role selector. All 14 local definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the instructions, models and efforts for database_migrator, ui_migrator, test_writer, reviewer and visual_reviewer. The repeated media timeout went to complex_migrator. The signed-out GitHub CLI could not read dependencies. The verified owner connector read the native blockers and published the reviewed tree with an expected-parent check. The fetched commit matched all 45 staged files. GitHub confirmed one evidence comment and closure as completed.

## Batch 22 · Published post queries

**Verified [#39](https://github.com/lukonik/ghostflare/issues/39#issuecomment-7914115711) on [main at a366187](https://github.com/lukonik/ghostflare/commit/a3661871e5f46c86ca6cee108f2ae0eb14dc4fb5).** On 2026-12-21 preflight matched the previous handoff at [3b3cc36](https://github.com/lukonik/ghostflare/commit/3b3cc368ca888598b27ca3e6548f837a80daf1c1). Issues #1–38 had completed status and evidence on main. Native blocker #17 was complete. This batch covered #39 alone.

### Controlled comparison

The [shared case](../../packages/parity/test/content-client.test.ts) used the unmodified `@tryghost/content-api` 1.12.16 client with version `v6.0` on Ghost 6.85.0 and a local Worker. Only the publication origin and key changed in the client setup. Each publication supplied its own IDs and timestamps through Admin. The same tag covered four published posts, a draft and a page. A separate members-only post had a custom excerpt and preview divider.

| Request | Expected and observed on both targets |
| --- | --- |
| Browse with grouped filters, negation, metadata, tags, authors and dates | Four posts matched before narrowing. The draft and page were excluded. Both date ties sorted by descending ID. Sorting by featured status and title and supplying a list of slugs each produced the requested order. |
| First, middle, last, empty and past-end pages | Totals and neighbours matched. A request for page 4 of 2 returned no posts, previous 3 and next 5. Both `all` and 101 capped the limit at 100. |
| Read by ID and slug, select fields and include relations | The full response matched the saved UUID and public metadata. Projected reads kept the lookup identifier. With neither ID nor URL requested, a slug read omitted relations while an ID read returned empty author and tag arrays. The fixture had zero feedback. |
| Read public, members-only and paid posts with and without `access` | Public HTML and plaintext matched. A leading divider left HTML, plaintext and excerpt empty. A later divider exposed just the lead. Omitting `custom_excerpt` regenerated the visible excerpt, including with `sentiment`. |
| Invalid inputs, credentials and hidden records | Both returned matching error envelopes and client exceptions. Bad syntax and unknown columns had distinct 400 codes. Invalid and missing keys gave 401 and 403, unavailable posts 404 and validation failures 422. A 301 retained the query. OPTIONS, GET and HEAD allowed the reader origin. |
| Restrict and withdraw after warming a permalink and two API queries | The body disappeared on restriction. After withdrawal, direct reads returned 404 and browse omitted the post. Repeated static successes hit the second Worker's cache. Relative dates bypassed it. |

**A saved published UUID remains a preview link after withdrawal.** On both systems the anonymous preview hid the restricted paragraph and the simulated free member could read it. Anyone with that link can see later edits. Use a separate never-published draft for private revisions. [G06](../gaps.md#g06) resolves the #17 post UUID omission and retains this risk.

### Implementation and review

The [query translator](../../packages/database/src/content-query.ts) reuses Ghost's pinned NQL parser and binds values to allowlisted D1 columns. The [repository](../../packages/database/src/index.ts) batches scoped rows, totals and relations. It counts reading time before gating and returns only anonymous HTML. The [post serializer](../../apps/worker/src/posts/content.ts) implements request validation, includes, formats, field selection and client errors. No schema change was needed.

Independent review led to checks for relative dates, nullable metadata, field namespaces, relation shapes, redirects and excerpt selection with feedback. Narrow selections skip HTML reads. The existing page timestamp format remains unchanged. [G01](../gaps.md#g01), [G06](../gaps.md#g06) and [G12](../gaps.md#g12) track D1 query bounds, large pages, advanced joins and sorting, nonzero feedback, nested gated cards, personalized access and hosted caches. Downstream Worker responses still use `private, no-store`. No new exception was approved.

### Verification

- Pinned checkout and smoke checks passed. The [paired comparison](../../packages/parity/README.md#compare-published-post-queries) passed on both targets. Removing the UUID from a response copy failed the intended assertion on each. Restoring it passed. Nine related Ghost checks and ten focused Worker checks passed, including publishing, image withdrawal, protected readers, tiers, pages, tags, authors and cache invalidation.
- The first full Worker run passed 69/70. Miniflare's internal proxy rejected the foreign origin with 403 before dispatch. The corrected protocol case uses each publication's HTTP listener and requires 204. A clean build passed that case but timed out waiting for the editor's Image menu. The unchanged image case passed on a focused rerun. With `PARITY_WORKER=1`, the final `pnpm parity --exclude test/storage.test.ts --fileParallelism --maxWorkers=2 --reporter=verbose` passed 70/70 across 58 files in 229.74 s. Storage is Ghost-only.
- Frozen install, typecheck, lint, format, build, 120 database tests, 28 Worker tests and staged diff checks passed. Vite retained the chunk-size warning. Manifest regeneration, verification and all 17 inventory, manifest and graph tests passed. The 10,202 paths in 69 groups retain six pending decisions, no missing providers, no cycles and no complete groups.

The client lacked a named role selector. All 14 local definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the instructions, models and efforts for analyzer, database_migrator, test_writer and independent reviewer. The GitHub CLI was signed out. The verified owner connector read native dependencies and published against the expected parent. The fetched tree matched all 20 staged files. GitHub confirmed one evidence comment and closure as completed.

## Batch 23 · Admin API credentials

2026-12-21 · [#40 verified](https://github.com/lukonik/ghostflare/issues/40#issuecomment-7915104418) · [work commit `3b772bd`](https://github.com/lukonik/ghostflare/commit/3b772bd8f1d0e6914d39b76578baf0955f8d611e)

Started from [`7f24889`](https://github.com/lukonik/ghostflare/commit/7f248890f9b13fa024a168ff210845d626512fbe) on a clean `main`. All 39 earlier completed issues had evidence on the branch. GitHub showed #40 ready after #18 and #43 ready after #17. This batch covered #40 alone.

### Acceptance results

The [two scenarios](../../packages/parity/test/admin-tokens.test.ts) ran on disposable Ghost 6.85.0 at `a52d8d3` with SQLite and on the built Worker with local D1. Each publication issued its own credentials. We used separate browser sessions for setup, captured invitations locally and made token requests without a cookie jar. IDs, credentials and timestamps came from each fixture.

| Check | Expected on Ghost and observed on the Worker |
| --- | --- |
| Create drafts with unchanged `@tryghost/admin-api` 1.14.17 | The integration draft used the Owner byline. The Author's personal key created a draft with the writer's byline. |
| Check integration scope | Reading staff succeeded. Reading `users/me/` returned 404 and requesting a personal key reproduced Ghost's 500 `UNEXPECTED_ERROR` without exposing a key. The role list included Administrator. An Author invitation produced 201 and one message, while an Administrator invitation, listing invites, settings writes and key administration returned 403. |
| Reuse the same staff token across role changes | The Author gained access to settings writes, integration secrets and the member directory on promotion to Administrator. Demotion to Editor immediately removed access. Only the permitted settings change persisted. Even an Owner token received 403 for database deletion, ownership transfer and password reset. |
| Check credential isolation and failures | Two explicit controls added an Owner cookie to a writer token or a malformed header. Neither acquired Owner privileges. Missing, malformed, expired, incorrectly signed, wrong-type and wrong-audience credentials failed. The v2, v3, v4 and canary routes accepted matching audiences, returned deprecation and successor headers and rejected an unversioned audience with 401. |
| Rotate, sign out and delete | Rotation retained the key ID and rejected old signatures with 401. Browser logout left the replacement personal key valid. Deleting the integration revoked its Admin and Content keys without deleting the draft. |

### Implementation and review

Apply [migration 0023](../../packages/database/migrations/0023_api_keys.sql) to existing D1 databases. The [key repository](../../packages/database/src/api-keys.ts) stores publication credentials and checks ownership. [Admin authentication](../../apps/worker/src/auth/admin-token.ts) verifies the signature and request scope before browser authentication, reads the current staff role on each request and keeps custom integrations separate from staff. The [API guide](../../docs/workspace.md) covers issuing, refreshing and removing keys.

Independent review identified a profile with the slug `token` being mistaken for a credential request and ambiguous or mistyped Content API keys. Both have regression checks. Follow-up checks covered staff activity, secret handling, legacy audiences and access to integration keys after demotion. The second review found no material issue outstanding.

[G02](../gaps.md#g02) records the remaining differences. Refresh on D1 requires a matching integration and key where Ghost looks up the key ID alone. The Worker continues to refuse assigning an integration role to browser staff. No exception was approved. Admin key management screens, built-in integration scopes, scheduler URL authentication, action log attribution, mixed-case version prefixes, hosted D1, successful export and the optional upstream Better Auth engine remain outside the verified scenarios.

### Verification

- The pinned checkout and reference smoke passed. Both [credential comparisons](../../packages/parity/README.md#compare-admin-api-credentials) passed on each target. Substituting 200 for the demoted writer's 403 in a response copy failed the intended member-directory assertion on both. Both restored runs passed. Five related Ghost comparisons passed for staff guards, sessions, invitations, editorial permissions and the Content client.
- With `PARITY_WORKER=1`, the final `pnpm parity --exclude test/storage.test.ts --fileParallelism --maxWorkers=2 --reporter=verbose` passed 72/72 across 59 files in 179.54 s. Storage is Ghost-only.
- Frozen install, build, typecheck, lint, formatting, 128 database tests, 34 Worker tests and staged diff checks passed. Vite retained its chunk-size warning. Manifest regeneration and verification passed along with all 17 inventory, manifest and graph tests. The 10,202 paths in 69 groups retain six pending decisions, no missing providers, no cycles and no complete groups.

The client lacked a named role selector. All 14 local definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the instructions, models and efforts for database_migrator, auth_migrator, test_writer and independent reviewer. The GitHub CLI was signed out. The verified owner connector read native dependencies and published against the expected parent. The fetched tree matched all 37 staged files. GitHub confirmed one evidence comment and closure as completed.

## Batch 24 · Edit posts with the Admin client

2026-12-21 · [#41 completed](https://github.com/lukonik/ghostflare/issues/41#issuecomment-7916320768) · [work commit `73c3bfe`](https://github.com/lukonik/ghostflare/commit/73c3bfec495c252bb32bf7770bb6c5de023270cb)

The clean checkout matched [`bb18b07`](https://github.com/lukonik/ghostflare/commit/bb18b076892d72ef4315ca021c0f14756e2c5d0d) on main. All 40 completed issues had evidence commits on that branch. Both #41 and #42 depended on #40. Issue #43 was ready after #17. This batch covered #41 alone because the other two scenarios also exercise post publication.

### Acceptance results

The [three comparisons](../../packages/parity/README.md#compare-admin-client-post-edits) ran against disposable Ghost 6.85.0 at `a52d8d3` with SQLite and the built Worker with local D1. Each publication issued its own keys. Unmodified `@tryghost/admin-api` 1.14.17 signed requests without browser cookies. The Owner editor used its own session. IDs, URLs and timestamps came from each fixture.

| Expected behavior | Observed on Ghost and Ghostflare |
| --- | --- |
| Create and edit a private draft | The integration received the Owner byline. Fresh client and Owner reads and the reopened editor showed the saved title and body. Anonymous listings omitted the draft. Both the permalink and Content API slug lookup returned 404. |
| Publish, update the live post and withdraw it | The editor reflected all three changes. The homepage, permalink, Content API listing and slug lookup exposed the morning edition, then only the evening edition. Repeated successful Worker reads hit the cache on all four surfaces. Withdrawal removed both listings' entries and both detail routes returned 404. The editor retained the latest draft. |
| Supply HTML and select response formats | Plain paragraphs became editable Lexical. A title edit retained the slug and accepted the same instant with a UTC offset. The client published a returned object, selected HTML and plain text independently, and cleared the body with explicit null. The page remained public with its title and without the cleared text. |
| Reject invalid input | Missing titles, invalid status and malformed or competing document sources raised validation errors. Missing and malformed edit timestamps, an invalid document and an empty root returned 422. A fresh read after each refused edit found the original document. |
| Resolve a competing edit | Two clients read one revision. After the next second, one saved a new title. Repeating that title returned the winner without a write. A different stale title or stale publication returned 409 and `UPDATE_COLLISION` with the changed fields and both timestamps. The winner stayed private. |
| Enforce staff permissions | An Author created an assigned draft. Editing the integration's draft or changing the Author's own visibility returned 403. The same denied requests replayed over HTTP preserved the saved records, returned private JSON and did not invalidate caches. |

### Implementation and review

The [post handler](../../apps/worker/src/posts/admin.ts) keeps the D1 revision guard, returns the selected formats and preserves a slug omitted by the API client. The [editor](../../apps/worker/src/admin/editor/content.ts) now sends automatic draft slug changes. [Validation](../../apps/worker/src/posts/post-validation.ts) distinguishes invalid input from a stale revision. Initially, the Worker returned 409 for a missing timestamp and omitted Lexical error fields and collision details.

Independent review found that an empty root could erase a body, explicit null retained the old text, an identical stale title produced a conflict and plain text was absent. Paired regressions covered all four fixes. Follow-up review found no outstanding blocker for these scenarios. The final public read also requires HTTP 200, the title and absence of the old text.

Open differences remain in [G01](../gaps.md#g01), [G03](../gaps.md#g03) and [G12](../gaps.md#g12). Ghost accepted a stale image-alt change and a null revision in separate probes. The Worker keeps stricter revision checks. It supports plain paragraph imports and rejects unsupported markup and Mobiledoc. Hosted contention, same-second races, rich imports, the full schema and remaining relationship writes are unverified. No exception was approved.

### Verification

- The pinned checkout and reference smoke passed. Ghost and the Worker passed all three client comparisons. Changing the live paragraph, dropping requested HTML or substituting 200 for the conflict status failed one intended assertion per scenario on both targets. Restored runs passed, including the strengthened public read. Seven related Ghost checks passed across draft, withdrawal, editorial permissions, scheduling, HTML pages and Admin credentials.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --fileParallelism --maxWorkers=2 --reporter=verbose` passed 75 tests in 62 files in 186.79 s. Storage is Ghost-only. The three client tests were rerun after the final assertion change.
- Frozen install, build, typecheck, lint, formatting, 128 database tests, 34 Worker tests and staged diff checks passed. Vite retained its chunk-size warning. [Manifest](../manifest.json) regeneration and verification and 17 inventory, manifest and graph tests passed. The 10,202 paths in 69 groups retain six pending decisions, no missing providers, no cycles and no complete groups.

The client lacked named role selection. All 14 definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Fresh contexts used the prescribed instructions, models and efforts for analyzer, two test writers and independent reviewer. The GitHub CLI was signed out and the local Git credential could not push. The verified owner connector read native blockers and published against the expected parent. The fetched tree matched all 19 staged files. GitHub confirmed one evidence comment and completion of #41.

## Batch 25 · Publication webhooks

**Verified [#42](https://github.com/lukonik/ghostflare/issues/42#issuecomment-7917468970) on [main at 925f28a](https://github.com/lukonik/ghostflare/commit/925f28aa651ebd4161ea7d16b895c23e2f0cc819) on 2026-12-21.** The clean base at `87c53c1` matched batch 24. All 41 prior issues were completed with evidence on main. The native blocker for #42 was #40. The separate installation rehearsal needs independent deployment fixtures and was left for the next batch.

### Observations

The [four comparisons](../../packages/parity/README.md#compare-publication-webhooks) ran on isolated Ghost 6.85.0 at `a52d8d3` with SQLite and the built Worker with local D1. Both used synthetic staff, separately issued credentials and a loopback HTTP receiver. Compare each post ID, URL, timestamp and revision to the publication that issued it. No raw receiver data was saved.

| Expected behavior | Observed on both publications |
| --- | --- |
| Notify only the relevant destinations | Creating a draft sent no publication event. Publishing produced `post.published`. A live title edit and a body change each produced `post.published.edited`. Withdrawal sent `post.unpublished` with the new preview URL and the old status. The public article changed from 200 to 404. |
| Preserve the payload and signature | The receiver checked the event, current field names, HTML, plain text, excerpt, byline, previous values and ordered Lexical snapshots through withdrawal. All targets for one edit got identical JSON. Signed requests matched HMAC-SHA256 over the raw UTF-8 body and decimal millisecond timestamp. Unsigned requests omitted the signature. Neither carried browser cookies or an authorization header. |
| Report full edits and deletion | Sending back a complete Admin post with a changed title and canonical URL included the previous title, timestamp, tiers and null canonical URL. Deleting the live article sent identical last-live values and an empty current object for both withdrawal and deletion. |
| Isolate failures | A 503 produced one failed attempt and left the post live. Changing the URL let the next edit reach the receiver and clear the error. A two-second timeout recorded no status before headers and 200 when the body stalled after headers in the alternate transport. |
| Disable destinations | A deleted webhook and an integration cleared with an empty list received no subsequent events. In Ghost's alternate transport, 410 removed the hook. Its default transport kept the hook with an error and null status and sent again on republication. The Worker matched both modes. |
| Respect ownership | Integration keys created hooks only for themselves. Cross-integration edits and deletes returned 403. Duplicate destinations for one event and a session create without an integration ID returned 422. Renaming an integration retained its keys and webhook. Deleting the parent removed its hook. |

### Implementation and review

The [manifest](../manifest.json) traces the model events, signed HTTP delivery, serialization and management routes. The [Worker](../../apps/worker/src/webhooks/delivery.ts) uses the committed version and checks each registration before sending. The [D1 migration](../../packages/database/migrations/0024_webhooks.sql) adds destinations, receipts and up to 25 private revisions per post. Apply it after 0023 and configure [trusted receiver origins](../../docs/workspace.md#deliver-post-webhooks). Receivers can see private revisions and staff data.

The first Worker delivery lacked revision history. Adding the snapshots exposed the need to distinguish the newest revision from earlier ones with nested author profiles. Independent review found excess deletion fields, missing prior tiers and canonical URL, a rejected populated integration rename and a timeout that stopped at response headers. Added paired cases for each. The reviewer rechecked the changes and found no remaining blocker for #42.

[G09](../gaps.md#g09) remains open. The Worker requires exact origins, refuses redirects and rejects duplicates on edit. Delivery is best effort. Scheduled delivery was exercised locally on the Worker only. Hosted behavior, large histories, forced draft revisions, nested registration changes, other resources and the Admin settings screen remain outside the verified cases. No exception was approved.

### Verification

- The pin and persistent reference smoke passed. The four webhook comparisons passed on both targets. In changed mode the wrong withdrawal event and owning integration each failed the intended assertion on both. The restored checks passed. Three related Ghost checks passed for the Admin client, newsletter delivery and scheduling. The throttled newsletter retry case runs only on the Worker and passed there.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --fileParallelism --maxWorkers=2 --reporter=verbose` passed 79 tests in 64 files in 200.99 s. Storage is Ghost-only. The Worker tests covered redirect refusal, destination removal during another delivery, overlapping ticks and protection against a later edit.
- Frozen install, build, typecheck, lint, formatting, 137 database tests, 37 Worker tests and staged diff checks passed. Vite retained its chunk-size warning. The three focused Worker tests passed again after the timeout adjustment. Manifest regeneration and verification and all 17 inventory, manifest and graph tests passed. The 10,202 paths in 69 groups retain six pending decisions, no missing providers, no cycles and no complete groups.

All 14 role definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). This client lacked named role selection. Fresh contexts used the prescribed instructions, models and efforts for analyzer, database migrator, two test writers and independent reviewer. The GitHub CLI was signed out and a Git push dry run was denied. The verified owner connector read native dependencies and published against the expected parent. The fetched tree matched all 32 staged files. GitHub confirmed a single evidence comment and closure as completed.

## Batch 26 · Self-hosted installation

**Verified [#43](https://github.com/lukonik/ghostflare/issues/43#issuecomment-7920642597) on [main at aa24566](https://github.com/lukonik/ghostflare/commit/aa24566a64889e1fc12826fc0551433deba90e8d) on 2026-12-21.** The clean base at `f310553` matched batch 25. GitHub showed #1–42 completed, including the sole prerequisite #17. Each evidence commit was on main and in an earlier report.

### Installation and isolation

The [setup guide](../../docs/workspace.md#start-an-isolated-publication) starts the built Worker and Admin assets from the generated Wrangler configuration. Ghost's `ghost/core/boot.js` initializes adapters and the database. Wrangler provides the bindings and tracks the D1 migrations instead. The [paired test](../../packages/parity/test/installation.test.ts) follows `ghost/test/e2e-api/admin/setup.test.ts` and the [publishing trace](../inventory/publish.md). The two Ghost 6.85.0 instances at the `a52d8d3` baseline used separate SQLite volumes. The [Worker runner](../../packages/parity/installation-target.ts) gave each installation a fresh origin, secret and persistence directory. Each owner and reader used a separate browser context.

| Expected behavior | Observed result |
| --- | --- |
| Provision the Worker locally without Ghost | A clean Windows workspace export without `upstream/` or `reference/` passed the frozen install, build and all 24 D1 migrations. Wrangler listed DB, THEMES, MEDIA, IMAGES and NEWSLETTER_QUEUE locally. The documented dev command passed `publishing.test.ts` against that disposable origin. An unconfigured preview served the smoke page and returned 503 for Admin setup. The absolute environment file path in the guide resolved a 503 during manual setup. |
| Start two independent publications | On both targets, both sites reported setup incomplete. Setup and staff sign-in returned 201 on each site. The first owner created a Koenig draft in Admin, published it with a 200 response and uploaded a PNG. Each owner also saved a separate private draft. |
| Reopen persisted state | Restarting the first installation preserved setup, owner identity, publication title and draft. The Worker repeated migration against the same store. An anonymous reader saw the article on Source and the keyed Content API returned its ID, title and HTML. The first installation served the original PNG bytes. |
| Keep the first site's data out of the second | The second owner read their own title and draft, received 404 with `NotFoundError` for the first draft ID and found no first draft in the listing. Both public sites and Content APIs returned 404 for the private draft. Only the first origin served its published slug and image. A known media URL remains public on its own site. |

For a check without network access, a separate Linux build used Node 24, the workspace files, `apps/` and `packages/`. After installing dependencies and Chrome, `RUN --network=none pnpm build` and `RUN --network=none PARITY_WORKER=1 pnpm parity test/installation.test.ts --reporter=verbose` passed. No Ghost checkout or service was present. The persistent reference stayed running outside the container and passed its smoke check.

### Verification and review

- The [installation comparison](../../packages/parity/README.md#compare-independent-installations) passed on Ghost and the Worker. With `--mode changed`, adding the first draft to a copy of the second listing failed the intended assertion on both. Both restored runs passed. Ghost also passed publishing, private draft and storage comparisons.
- With `PARITY_WORKER=1`, `pnpm parity --exclude test/storage.test.ts --fileParallelism --maxWorkers=2 --reporter=verbose` passed 80 tests in 65 files in 216.77 s. Storage is Ghost-only. The frozen install, build, typecheck, lint, formatting, 137 database tests, 37 Worker tests and staged diff checks passed. Vite retained its chunk-size warning.
- [Manifest](../manifest.json) regeneration, verification and 17 inventory, manifest and graph tests passed. The five updated groups remain in progress. Across 10,202 paths in 69 groups, six decisions remain pending. There are no missing providers, cycles or complete groups.
- Independent review found no blocker. The guide now explains that the unconfigured preview check needs a clean workspace because Vite can include development settings. [G13](../gaps.md#g13) records Ghost's starter content, optional setup fields, welcome mail and unverified hosted and upgrade behavior. This rehearsal covers local publication and the tested private drafts. No exception was approved.

All 14 role definitions matched [ADR 0014](../../docs/adr/0014-track-and-verify-the-port.md). Named role selection was unavailable. Fresh contexts used the prescribed instructions, models and efforts for analyzer, test writer and independent reviewer. The GitHub CLI was signed out and the Git push dry run was denied. The verified owner connector read native blockers and published against the expected parent. The fetched tree matched all ten staged files. GitHub confirmed one evidence comment and completion of #43.

## Resume

Use [`@prompts/phase-8.md`](../../prompts/phase-8.md). All native prerequisites for [the inventory and parity audit (#44)](https://github.com/lukonik/ghostflare/issues/44) are complete. [Release review (#45)](https://github.com/lukonik/ghostflare/issues/45) still depends on #44. Recheck the tracker at preflight. No deployment or release was performed.
