# G15e · Share a draft from Email preview

27 December 2026 · [#127](https://github.com/lukonik/ghostflare/issues/127) · [Keyboard comparison](../../packages/parity/test/newsletter-editor-share.test.ts) · [Open work](../gaps.md#g15)

**An Owner can now copy a draft link or open the website article from Email preview.** Both actions use the audience shown in the editor. The [previous header](https://github.com/lukonik/ghostflare/blob/9f2aa74/apps/worker/src/admin/editor/post-preview.tsx) had no Share control on Email. The browser check failed there on the original Worker.

Treat the link as private. The audience in the URL selects a view. Anyone with the draft UUID can change that choice. The ordinary post slug and keyed Content slug remained unavailable.

## Paired results

The [fixture](../../packages/parity/newsletter-editor-helpers.ts) created a Harbor Pass draft with an introduction and a protected paragraph separated by a preview divider. The publication had two paid tiers and one subscriber on its second newsletter. A local billing substitute enabled the audience controls. The Owner had no reader session. Chrome used 1280 × 800 and 390 × 844. Ghost hides the audience selectors on phones, so the second pass selected each audience at desktop width before resizing and using Share. The opened tabs were checked at the same two sizes.

On Ghost 6.85.0 with MySQL 8.4.13 and the Worker with local D1, all ten successful copies per site matched the corresponding new tabs. Both used the publication’s own origin and `/p/{uuid}/`, followed by exactly the query below. The browser compared absolute addresses using each publication’s generated UUID. Neither the newsletter nor any credential was in the query. The opened response was 200, the title and introduction were visible and the new window had no opener. The last two columns report the protected paragraph in both response HTML and visible article content.

| Selection | Query | Ghost | Worker |
| --- | --- | --- | --- |
| Free member | `member_status=free` | Hidden | Hidden |
| Paid member | `member_status=paid` | Visible | Visible |
| Harbor Pass | `member_status=paid&member_tier=harbor-pass` | Visible | Visible |
| Channel Pass | `member_status=paid&member_tier=channel-pass` | Hidden | Hidden |
| Return to free | `member_status=free` | Hidden | Hidden |

- **Keyboard.** Shift+Tab from Close reached Share. Enter focused Copy preview link. Escape returned to Share without writing. Arrow Down from Copy reached Open in new tab. Enter opened the selected article. The menu closed and focus returned to Share with Email still selected.
- **Feedback.** A page-local substitute refused the first clipboard write at each width. Both sites showed “Could not copy the preview link”. A retry produced “Preview link copied”. Each site attempted 12 writes, two refused and ten successful. The system clipboard was untouched. An invalid address in Test before the paid copy produced no POST. The next copy confirmation was on top.
- **Side effects.** Fresh Admin reads after each article checked the title, slug, saved revision, document, visibility, tier, subject and draft state. The subscriber and newsletter counts stayed unchanged. Both anonymous slug requests returned 404 without the text. Neither site received a Test POST, attempted a provider submission or created an edition.

## Sources

[PostPreviewModal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.tsx#L329-L398) enables sharing after preparation and uses the same URL for both actions. [browserPreviewUrl](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/preview-url.ts#L24-L40), the [selected audience example](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L552-L568) and the [stale tier case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/preview-url.test.ts#L25-L48) supplied the expectations. The [Worker menu](../../apps/worker/src/admin/editor/share-preview.tsx) and [audience mapping](../../apps/worker/src/admin/editor/newsletter.ts) port those operations for Email. See [manifest](../manifest.json), [G15e](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), stories 6, 10 and 13 and ADRs 0004, 0005, 0011 and 0013.

Ghost’s [preview endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/previews.js#L16-L46) simulates the chosen audience. The [Worker route](../../apps/worker/src/posts/public.ts) already performed that check. This change leaves the server, permissions, cache policy and Web tab unchanged.

## Reproduce

Use the [workspace, reference and audit commands](G15h-scheduled.md#reproduce) and the [Share comparison](../../packages/parity/README.md#share-a-draft-from-email-preview). Changed mode added Channel Pass to a copy of the observed final free URL at 390 pixels. Both targets failed at **Opened preview follows the selected audience** and passed after restoration. No altered link was followed.

Run the adjacent cases with OpenSSL on the process path for the private HTTPS fixture.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test-audiences.test.ts test/newsletter-editor-test-refusals.test.ts test/newsletter-editor-refusals.test.ts test/newsletter-editor-subject.test.ts test/newsletter-editor-test.test.ts test/newsletter-test-send.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/newsletter-directory.test.ts test/tier-access.test.ts test/default-drafts.test.ts test/editorial-permissions.test.ts test/draft.test.ts test/content-client.test.ts test/private-preview.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

The 16 adjacent files passed 24 shared cases per site and one additional Worker directory recovery case. Ghost’s private preview first stopped before setup because OpenSSL was missing from the process path. It passed separately with Git’s OpenSSL. The Worker’s private fixture logged local certificate warnings and passed. With Share, the total is 25 shared cases on each target plus one Worker-only case. All 25 content observations agreed.

The pinned checkout, reference startup, smoke and shutdown, frozen installation, build, typecheck, lint, formatting, 188 database tests, 127 Worker tests and 212 migration checks passed. Vite warned about large chunks. The unconfigured Worker smoke case timed out once at five seconds during the final browser run. The full Worker suite passed on rerun at the default timeout. The inventory covered 10,202 paths in 69 groups. Removing only the #127 additions from a regenerated copy recovered the previous manifest. Independent evidence review reconciled the counts and assignment. The historical audit retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 608 operations and 85 files.

## Review and limits

Independent code review found that an earlier invalid Test address could cover the new copy result. A browser hit test reproduced it. The [dialog notice](../../apps/worker/src/admin/editor/preview-notice.tsx) now shows the latest result. Both widths passed the hit test, and reinspection cleared the finding. Ghost stacks the earlier notice behind the new one. Timing and stacking remain separate.

During test development, the article selector also matched related posts. The comparison now uses the heading, article content and raw response. Reopening the editor could preserve the browser document. The clipboard substitute now resets its count per width and uses a typed binding. After resizing, the test waits for visible Email content and checks trigger focus before pressing Enter. Moving the pointer onto Ghost’s confirmation paused dismissal, so the overlap check uses the element at the message center without hovering.

Independent visual review covered 26 pairs under the ignored `packages/parity/test-results/newsletter-editor-share/`. At both widths the reviewer compared Copy and Open focus for free and Harbor Pass, refused and successful writes, the invalid Test sequence and all five articles. The first comparison found Ghost showed a tooltip when focus returned to Share. The initial Worker hid it. A new assertion caught the missing label. The Worker now opens its tooltip on keyboard focus return. The updated comparison passed on both sites. Independent reinspection confirmed the tooltip and feedback in all four refreshed refusal and successful free-copy pairs.

The denied Source articles still differ. Ghost showed Subscribe now and Sign in. The Worker showed Upgrade your account. Keep [reader controls](../gaps.md#g06) separate from the verified article text. The fixtures also differ in related posts and footer content. The phone options button, selectors, email spacing, upgrade layout, Comment, branding, [Web preview and other Share cases](../gaps.md#g15) remain open. These are Chrome viewport checks. Physical touch devices and other engines were not tested. No real mail, payment, exception, deployment, tag or release. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.
