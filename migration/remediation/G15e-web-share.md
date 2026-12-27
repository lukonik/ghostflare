# G15e · Preview and share a draft on the Web

27 December 2026 · [#128](https://github.com/lukonik/ghostflare/issues/128) · [Browser comparison](../../packages/parity/test/newsletter-editor-share.test.ts) · [Open work](../gaps.md#g15)

**Web preview, Copy preview link and Open in new tab now use the same audience.** On the [previous Worker](https://github.com/lukonik/ghostflare/blob/72fa399/apps/worker/src/admin/editor/post-preview.tsx) the Web tab used the bare draft URL and had only an external link. The first Worker comparison failed at **Share in Web preview**.

Treat the link as private. A reader with the UUID can change the simulated audience. The ordinary article URL and the keyed Content API slug stayed private.

## Paired results

The [fixture](../../packages/parity/newsletter-editor-helpers.ts) saved a Harbor Pass draft with a public introduction and a second paragraph behind a divider. It created two active paid tiers, two newsletters and a free subscriber to the second newsletter. The Owner had no reader session. The billing substitute and mail receiver ran locally. Chrome used 1280 × 800 and 390 × 844. Ghost hides the audience controls on phones, so the Owner chose each audience at desktop width before resizing for the phone pass.

For each choice the browser checked the frame source and loaded address, clipboard value, menu link and actual new tab against the local publication’s own `/p/{uuid}/` and the query below. Each new tab returned 200 with no opener. The article title and introduction were visible. The last two columns give the protected paragraph’s visibility in the Web frame and new tab. The new tab’s response HTML agreed with the visible text in every case.

| Web choice | Query | Ghost 6.85.0 with MySQL 8.4.13 | Worker with local D1 |
| --- | --- | --- | --- |
| Initial free member | `member_status=free` | Hidden | Hidden |
| Public visitor | `member_status=anonymous` | Hidden | Hidden |
| Paid member | `member_status=paid` | Visible | Visible |
| Harbor Pass | `member_status=paid&member_tier=harbor-pass` | Visible | Visible |
| Channel Pass | `member_status=paid&member_tier=channel-pass` | Hidden | Hidden |
| Return to free | `member_status=free` | Hidden | Hidden |

- **Keyboard and feedback.** Shift+Tab from Close reached Share. Enter focused Copy preview link and Escape closed the menu without writing. At each width the page clipboard substitute refused the first free copy. Both sites showed “Could not copy the preview link” and then “Preview link copied” on retry. Arrow Down reached Open in new tab. Enter opened the article. Dismissal returned focus to Share on Web. Each site recorded 14 attempted writes, two refusals, 12 successful copies and 12 matching new tabs. The system clipboard was untouched.
- **Switching formats.** The Owner switched to Email and back after Public visitor, Harbor Pass and Channel Pass at both widths. The observed Email GET returned 200 on each of the six transitions per site. Visitor became free with no tier. Each tier kept its slug and paid status. Only Harbor Pass showed the protected paragraph in those Email previews. The returning Web frame retained the resulting audience.
- **Side effects.** After each article the Admin read retained the draft ID, title, slug, status, timestamp, subject, Lexical content, visibility and tier. The subscription and both newsletter counts held. Both anonymous slug reads returned 404 without the article text. The editor made no Test POST. The receiver counted zero submissions and the publication had no edition for the draft.

## Sources

The [pinned modal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.tsx#L283-L398) offers Public visitor only on Web and resets it to free on Email. [BrowserPreview](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/browser-preview.tsx#L40-L72) and Share call [browserPreviewUrl](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/preview-url.ts#L24-L40). The [audience tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L331-L355) and [sharing and Email tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L552-L581) informed the browser checks.

The Worker [preview](../../apps/worker/src/admin/editor/post-preview.tsx) uses one [article URL](../../apps/worker/src/admin/editor/newsletter.ts) for its sandboxed frame and [Share menu](../../apps/worker/src/admin/editor/share-preview.tsx). The Email and Test request types still accept only member audiences. The [existing preview route](../../apps/worker/src/posts/public.ts) handles the simulated reader. Server permissions, public routing and cache policy are unchanged. See [G15e](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), [manifest](../manifest.json), stories 6, 10 and 13 and ADRs 0004, 0005, 0011 and 0013.

## Reproduce

Use the [workspace, reference and audit commands](G15h-scheduled.md#reproduce) and [Web comparison](../../packages/parity/README.md#share-a-draft-from-web-preview). Ghost passed first. Changed mode put anonymous in a copy of the free Email query after Public visitor. Both sites failed at **Email audience after Web preview** on the first desktop transition. The restored Web and [Email](G15e-share.md) cases passed on both sites.

Run the adjacent checks with OpenSSL on the process path for the private HTTPS fixture.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test-audiences.test.ts test/newsletter-editor-test-refusals.test.ts test/newsletter-editor-refusals.test.ts test/newsletter-editor-subject.test.ts test/newsletter-editor-test.test.ts test/newsletter-test-send.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/newsletter-directory.test.ts test/tier-access.test.ts test/default-drafts.test.ts test/editorial-permissions.test.ts test/draft.test.ts test/content-client.test.ts test/private-preview.test.ts test/admin-editor.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

The 17 adjacent files passed 25 shared cases on each site and one additional Worker directory case. Including Web and Email sharing, 27 shared cases passed per site across 18 files. The private Worker fixture logged local certificate warnings and passed. All 25 content observations agreed. The pinned checkout, reference startup, smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests and 127 Worker tests passed. Vite warned about large chunks. All 213 migration checks passed. The inventory covered 10,202 paths across 69 groups. Regeneration preserved all earlier manifest data. The release audit retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 611 operations and 85 files. The three new Admin operations reuse the comparison file counted under #127. Independent evidence review reconciled the test names, counts, dependencies and prior manifest records.

## Review and limits

Independent code review checked the audience mapping and earlier Email assertions. It flagged the need for separate changed-mode commands. The instructions now distinguish an altered Email link from an altered Web-to-Email transition and limit the audience guidance to a saved draft.

Independent visual review inspected 44 pairs in the ignored `packages/parity/test-results/newsletter-editor-web-share/` directory. Both widths showed the expected menu items, focus, tooltip, feedback and article text. In the first desktop Harbor Pass captures Ghost showed a focus ring on the tier picker while the Worker still showed the Share tooltip. Playwright’s native selection could leave focus on the prior button. The comparison now focuses each picker before selection and checks focus afterward. The Worker also uses a rounded focus indicator and borderless idle selectors.

Reinspection of seven refreshed desktop pairs found no stale Share tooltip. Public visitor and Harbor Pass had a visible focus outline on both sites. The Worker also showed an outline for paid, Channel Pass and the return to free where Ghost’s captures had none. The Worker control group sat about 25 pixels farther left. The focus assertion checks the active control before resizing. The browser uses the native selection API on the Worker and clicks Ghost’s options. Keyboard-only selection within those pickers remains unverified. The keyboard comparison covers the Share menu. Both sharing cases passed again on both sites after the focus changes. The Worker also passed the five affected cases for editor navigation, subjects, newsletter preview and enabled and disabled paid audiences.

The [Source subscription prompt](../gaps.md#g06) still differs for a guest simulating free or Channel Pass. Ghost offered Subscribe now and Sign in. The Worker offered Upgrade your account. Ghost also had a seeded related article absent from this Worker fixture. Compare related access with matched published posts. Keep the phone options button, menu implementation, surrounding spacing, Email upgrade layout, Comment and branding separate. The comparison covers this Owner’s paid-enabled post, Chrome viewport sizes and local substitutes. It does not establish behavior on physical devices, pages, other roles, live setting changes, bare UUID redirects or sharing metadata. No real mail, payment, exception, deployment, tag or release. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.
