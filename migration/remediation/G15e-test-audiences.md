# G15e · Paid and tier audiences in Test

27 December 2026 · [#125](https://github.com/lukonik/ghostflare/issues/125) · [Browser comparison](../../packages/parity/test/newsletter-editor-test-audiences.test.ts) · [Remaining work](../gaps.md#g15)

**The test email follows the reader selected in Preview.** A general paid preview of a Harbor Pass draft includes the protected paragraph. Choosing Channel Pass hides it, even though the request still says paid. Returning to free removes the tier from both requests. The [Worker Test form](../../apps/worker/src/admin/editor/send-test-email.tsx) needed a typography correction for the Harbor Pass description. The existing audience mapping and delivery behavior passed.

## Paired results

Each site used a fresh publication, Chrome, one Owner and a draft with an introduction, a Koenig paywall and a second paragraph. The [shared fixture](../../packages/parity/newsletter-editor-helpers.ts) created two paid tiers and two newsletters. One free member subscribed only to Dockside Dispatch, the second newsletter. A local Stripe substitute enabled the paid controls. The Owner sent each test to a different synthetic address outside the member directory.

Ghost hides the audience selectors at 390 pixels. Each choice and its preview GET ran at 1280 × 800. For the second pass, the Owner resized to 390 × 844 after each choice and before checking the frame and sending the test. The browser used the Desktop preview device throughout. The comparison checked the sender control, the GET query, the Test description and the POST body. All eight selected GETs per site returned 200 with the second newsletter’s slug in the request. All eight POSTs used the same slug and returned 204.

| Test description after “You’ll receive this as a” | Status and optional tier in GET and POST | Ghost 6.85.0 on MySQL 8.4.13 | Worker on local D1 |
| --- | --- | --- | --- |
| paid member | `paid`, no tier | Full paragraph in preview and proof | Same |
| Harbor Pass tier member | `paid`, `harbor-pass` | Full paragraph in preview and proof | Same |
| Channel Pass tier member | `paid`, `channel-pass` | Upgrade prompt in preview, protected paragraph absent from both | Same |
| free member | `free`, no tier | Upgrade prompt in preview, protected paragraph absent from both | Same |

Both HTML and plaintext contained the introduction. The test checked the protected text in the actual HTML paragraph as well as in the full response and plaintext. Hidden preheader text alone cannot satisfy the paragraph check. The visible frame showed the corresponding article or upgrade prompt before Test opened.

After every send the loopback receiver showed one additional attempt and acceptance for the requested address, with the test prefix and post title, no edition ID, no tracking requested and nothing pending. No subscriber received a message. Fresh reads showed one member with the original subscription and unchanged list counts. Draft ID, title, slug, subject, timestamp, Lexical, visibility and allowed tier stayed intact. The draft had no publication date, attached newsletter, email or edition. Its web and keyed Content API slugs returned 404 without the title or either paragraph.

## Sources and review

- Ghost’s [preview and Test examples](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L570-L586) cover a tier GET and [a free POST](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L895-L936). [The audience functions](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/preview-url.ts#L43-L61) use the name in the form and the slug in the [requests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/email-previews.ts). [Worker Preview](../../apps/worker/src/admin/editor/post-preview.tsx) passes a tier only for Specific tier. Both requests use [emailPreviewParams](../../apps/worker/src/admin/editor/newsletter.ts).
- Ghost’s [email service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L581-L635) uses [getSegmentForAudience](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L533-L552) for both operations. The [Worker endpoint](../../apps/worker/src/posts/email-preview.ts) shares the [email renderer](../../apps/worker/src/posts/email.ts) for GET and POST. Six [manifest operations](../manifest.json) cover Admin, its API framework and core under [G15e](../audit/follow-ups.md#g15--admin-and-discussion-surfaces), stories 6, 10 and 13 and ADRs 0004, 0005, 0011 and 0013.
- Independent visual review found the [previous Worker](https://github.com/lukonik/ghostflare/blob/de824e7/apps/worker/src/admin/editor/send-test-email.tsx#L112) kept Harbor Pass on one line. The new assertion caught that difference. Switching to 12px Inter alone still failed. Matching [Admin’s inherited letter spacing](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/index.css#L41-L47) of 0.1px with [Shade’s small text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/shade/tailwind.theme.css#L194) fixed it. Reinspection of eight pairs confirmed both tier descriptions wrap before “member.” on both sites. Paid and free use one line. The visible recipient and focus ring agree. Independent code review prompted waiting for each selected GET separately so a late newsletter response cannot replace it. Reinspection cleared the change. Independent evidence review checked the case counts, both restored runs and the coverage totals.
- The surrounding controls still differ. The Worker has bordered selectors and a phone options button. Ghost has Share. The upgrade section starts higher on the Worker and its heading wraps on the phone. The mobile Comment label and footer branding also differ. Test obscures part of the title and the phone subject. The images alone cannot establish what was sent.

## Reproduce

Follow the [workspace and reference checks](G15h-scheduled.md#reproduce) and the [focused run](../../packages/parity/README.md#compare-test-audiences-in-email-preview). Inspect the private `packages/parity/test-results/newsletter-editor-test-audiences/{ghost,worker}-{paid,harbor-pass,channel-pass,free}-{1280,390}.png` pairs. From the repository root run the adjacent cases.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test-refusals.test.ts test/newsletter-editor-refusals.test.ts test/newsletter-editor-subject.test.ts test/newsletter-editor-test.test.ts test/newsletter-test-send.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/newsletter-directory.test.ts test/tier-access.test.ts test/default-drafts.test.ts test/editorial-permissions.test.ts test/draft.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Both targets detected the previous tier added to a copy of the last free POST. The modified value never left the test. Restored runs passed. The first Ghost regression process loaded the old helper with updated callers during refactoring. Draft creation returned 422 and the tier fixture was missing. All seven adjacent cases using the helper passed in fresh processes. Across the focused and adjacent checks, 21 shared cases in 14 files passed per target. The Worker passed one additional directory recovery case.

All 25 content observations agreed. The pin, reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests, 127 Worker tests and 208 migration checks passed. Vite warned about large chunks. Regeneration retained 10,202 paths across 69 groups and preserved earlier work. Release coverage retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 602 operations and 84 files.

## Limits

The phone pass covers the retained choice and the send. It does not exercise the separate Worker options menu. Paid membership was enabled on both sites. Availability when disabled, other reader settings, existing-member personalization, [provider failures](G08f-test-send.md#limits), session expiry and [notification timing](G15e-test-refusals.md#sources-and-review) remain open. No real mail, payment, deployment, tag, release or exception. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.
