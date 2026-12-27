# G15d · The first saved comment on Source

27 December 2026 · [#133](https://github.com/lukonik/ghostflare/issues/133) · [Shared comparison](../../packages/parity/test/saved-comment.test.ts) · [G15](../gaps.md#g15)

**The saved row now matches for a guest, the author and a second subscriber at both article widths.** The author can open the ellipsis, copy a link, reach the editor or open the delete confirmation. A guest following the copied address sees the comment without receiving the author’s actions.

## Two client builds

Ghost 6.85.0 served the bundled Source theme with SQLite on loopback. Chrome loaded the discussion client locally. The [published package](../../packages/parity/package.json) and the [client at the Ghost pin](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/package.json) both identify as 1.6.0, but their menus differ.

- **Published package.** The author had Edit and Delete in a 208 × 74px menu. The first Tab reached Edit. There was no Copy link. The packaged run checks this ordering, the row, permissions and both canceled actions. It provides no clipboard evidence.
- **Pinned client.** An isolated export of the verified Git objects built with Ghost’s frozen lockfile and Vite. The same Ghost server and fixture now showed Copy link, Edit and Delete in a 208 × 108px menu. The Worker follows the [pinned author menu](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/author-context-menu.tsx) and [copy test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/copy-link.test.ts). The package comparison is recorded separately from the source comparison. Neither run contacted a public CDN.

The [Batch 87 handoff](https://github.com/lukonik/ghostflare/blob/cb3a0d6/migration/sessions/phase-8.5.md#resume), [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), [stories 15 and 21](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) define the scope. Verified #31, #32, #36, #130 and #132 before assignment.

## Paired results

On each disposable site, the Owner published Harbor notes and a related article, selected **All members** and created two free subscribers. Separate reader contexts followed synthetic links from the local mailbox. The author posted one question through the member API. The Worker used local D1. Browser time started at the creation timestamp returned by each site.

| Measurement in CSS pixels | 1280 × 800 | 390 × 844 |
| --- | ---: | ---: |
| Guest row height | 111 | 105.875 |
| Author and other subscriber row height | 112.5 | 108.875 |
| Text inset from row left | 44 | 40 |
| Byline size | 14 | 13 |
| Paragraph size | 16.5 | 15 |
| Top of paragraph within row | 29.25 | 27.875 |
| End of article to discussion | 48 | 48 |
| Discussion to Read more | 120 | 120 |

On [cb3a0d6](https://github.com/lukonik/ghostflare/commit/cb3a0d6), all six Worker rows measured 122.9375px. Edit and Delete appeared inline. The first automated run against that build stopped looking for the saved avatar marker. The separate measurements and captures showed that the initials were already present. The revised [styles](../../apps/worker/src/source/comments.css) and [discussion code](../../apps/worker/src/source/comments.js) match [Ghost’s row](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/comment.tsx). Ghost rounds the iframe height to whole pixels. The surrounding section heights differed by at most half a pixel.

| Action | Ghost with pinned client and corrected Worker |
| --- | --- |
| Read the first comment | Both showed FP in a 32px circle with the same background, Ferry Passenger in bold, a middle dot, Just now, the question and one comment. On the second subscriber’s 390px view, reloads at one, five and 61 minutes showed One min ago, 5 mins ago and One hour ago. |
| Compare reader controls | Like showed zero. Dislike and Reply were visible. The guest had signup and no ellipsis. Both subscribers retained the empty composer. The second subscriber could reach Report and had no Edit, Delete or Hide. |
| Open and dismiss | Tab from Reply reached the ellipsis. Space opened the menu above it without moving focus. Tab reached Copy link, Edit and Delete in order. Escape dismissed the menu and focus fell to the document body. A repeated click or a click in the article dismissed it too. |
| Copy and follow | Chrome wrote the article URL with `#ghost-comments-` and the site’s comment ID. It replaced the old fragment and dropped the synthetic query. Link copied appeared and the menu closed. A fresh guest visit found one visible highlighted comment. Its highlight expired. The timestamp kept the query on the original page. Back cleared the mark. |
| Refuse clipboard access | A rejected clipboard write showed Could not copy link. The menu stayed open beyond the success timeout and Escape dismissed it. |
| Reach Edit and Delete | Enter opened the menu and activated Edit after tabbing. The editor received focus with the original question. Cancel restored it. The Delete label stayed red on hover. Clicking it opened confirmation. Cancel preserved the comment. Neither action sent an author write. |
| Refuse changes from other readers | At each width, both an edit and a deletion returned 401 for the guest and 403 for the other subscriber. Fresh public reads found the same ID, HTML, published status and no parent. |

## Review and limits

Independent code review found a stale highlight when leaving a permalink, a hover color that overrode destructive styling and a permission test that skipped opening the Worker menu. The new Back check failed on the earlier implementation. The corrected handler clears the highlight on a hash change. The shared tests exercise the hover color and check the second subscriber’s open menu. Independent reinspection cleared the three findings. See Ghost’s [navigation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/hooks/use-comment-navigation.ts), [link helpers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/helpers.ts) and [clipboard feedback](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/context-menus/copy-link-button.tsx).

Independent visual review covered 14 pairs across the three viewer states, keyboard menu, successful and refused copy and guest landing. The controls, typography, focus ring, feedback and yellow mark agreed. Two differences remain open.

- At 390px Ghost’s frame clips the right side of the menu. In the copy and refusal captures the frame also scrolled sideways, clipping the left of the discussion. The Worker moves the menu left to stay inside the column.
- The guest saw the highlighted question on both sites, at different vertical positions during navigation. The comparison checks that the row is fully visible. It does not require identical scroll coordinates.

Early probes left a delete popup open between viewport changes. The next Edit or Escape check timed out. The comparison now cancels the popup and uses a fresh article load per view. The browser test stops at opening and canceling the existing edit and delete controls. Ghost’s editor offered **Save** and the Worker offered **Save changes**. Compare [editing and saving](../gaps.md#g15) separately. Other menu details, reply and confirmation layouts, rich formatting, edited labels, unnamed or deleted authors, custom portraits, expertise, older calendar dates, other engines, assistive technology, notifications and [#131 recovery](G15d-first-comment.md#whitespace-refusal) remain open. No new exception.

## Reproduce

Follow the [reference](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [saved comment comparison](../../packages/parity/README.md#compare-a-saved-comment-and-its-author-menu). On the pinned Ghost build and the Worker, changing the measured guest row from 111 to 121 failed the desktop check. Both restored runs passed. From the repository root, use the same local prerequisites for the adjacent comparisons.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_COMMENTS_BUNDLE -ErrorAction SilentlyContinue
try {
  foreach ($target in 0, 1) {
    $env:PARITY_WORKER = "$target"
    pnpm parity test/discussion-prompts.test.ts test/source-read-more.test.ts test/comment-access.test.ts test/comment-post.test.ts test/comments-api.test.ts test/comments-browser.test.ts test/first-comment.test.ts test/related-posts.test.ts test/tier-access.test.ts test/preview-readers.test.ts test/restricted.test.ts test/member-preferences.test.ts test/source-api.test.ts test/themes.test.ts test/source-settings.test.ts test/source-design.test.ts test/member-portal.test.ts test/subscription-readers.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/database test --maxWorkers=1
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Both targets passed 21 shared adjacent cases. The Worker also passed the stale Portal controls, newsletter directory and Source design checks. The final build passed the guest prompts, Read more, first comment and moderation comparisons again. All 25 content observations agreed. Independent evidence review clarified which subscriber and width covered the later timestamps. The inventory counts 10,202 paths in 69 groups. The manifest was stable on regeneration. All 218 migration checks passed. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 631 operations and 90 files, including six operations and one comparison here. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.

## Worker checks

The pin, Docker reference smoke check and shutdown, frozen install, build, typecheck, lint, formatting and 188 database tests passed. Vite warned about large chunks. The separate pinned client build succeeded with warnings about package manager settings and the Node engine declared by i18next-parser.

The [preview smoke test](../../apps/worker/test/worker.test.ts) exceeded five seconds twice in the serial suite and twice on its own. All other 129 Worker cases passed in both suites. The isolated diagnostic with a 20-second allowance passed in 6.304 seconds. After [escalation](../../docs/adr/0014-track-and-verify-the-port.md#escalation-and-handoff), a full diagnostic run passed with preview at 5.099 seconds. **All 130 Worker tests then passed at the default limit**, including preview in 4.862 seconds with HTTP 200 on the smoke page and 503 for unconfigured Admin setup. Startup time varies. No repository timeout or assertion changed for this retry.

Use the [warm cache procedure](G05f-read-more.md#worker-preview-startup) in a fresh PowerShell session, with other checks idle. Keep the same cache for both commands.

```powershell
$env:CLOUDFLARE_CF_FETCH_ENABLED = "false"
$env:WRANGLER_SEND_METRICS = "false"
$env:npm_config_offline = "true"
$env:NODE_COMPILE_CACHE = Join-Path $env:TEMP ("ghostflare-" + [guid]::NewGuid())
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=20000 --reporter=verbose
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --reporter=verbose
```
