# G15e · Refused newsletter tests in Preview

27 December 2026 · [#124](https://github.com/lukonik/ghostflare/issues/124) · [Browser comparison](../../packages/parity/test/newsletter-editor-test-refusals.test.ts) · [Remaining work](../gaps.md#g15)

**The Owner can retry a refused test without retyping the address.** When the API supplied both a summary and a reason, Ghost showed the reason. The [previous Worker](https://github.com/lukonik/ghostflare/blob/afcae31/apps/worker/src/admin/editor/send-test-email.tsx#L49-L54) used the summary and failed the reason check at both widths. The [Test form](../../apps/worker/src/admin/editor/send-test-email.tsx) now prefers the first error’s nonempty context and falls back to its message.

## Paired results

Each run used a fresh publication in Chrome at 1280 × 800 or 390 × 844. The [fixture](../../packages/parity/newsletter-editor-helpers.ts) created two public-visibility drafts and two lists. One free member subscribed only to the second list. The Owner opened Email preview with the first newsletter and a free audience and entered a synthetic nonmember address. All four POSTs below included only that recipient, the first list’s slug and `member_status=free`.

| Owner action | Ghost 6.85.0 on MySQL 8.4.13 | Worker on local D1 |
| --- | --- | --- |
| Delete one draft through Admin while the browser saves its subject | DELETE 204, PUT 404, alert visible, Test disabled. Clearing the field and pressing Enter restored the title and enabled Test | Same |
| 1. Submit Test on that deleted draft | 404 `NotFoundError`, null context and “Post not found.” in the response and notification. No local submission | Same |
| 2. Open the surviving draft and submit Test with a controlled 422 carrying both fields | “Check the test recipient.” appeared. The generic “Validation failed.” did not. No submission | Same after the correction |
| 3. Reopen the surviving draft and submit Test with the pinned message-only 422 | “Email could not be sent, verify mail settings” appeared. No submission | Same |
| 4. Press Enter in the retained address field | 204 and a confirmation naming the recipient. One local acceptance | Same |

After each refusal the form remained open with the edited address and Send enabled. Of the four Preview POSTs, Playwright answered only the two 422 requests. The deleted post and retry reached the actual Admin API. Each target made exactly one bulk submission to the loopback receiver per width. The receiver recorded one acceptance with the test prefix and saved title, the draft paragraph in HTML and plaintext, no edition ID and no open or click tracking request. No submission remained pending. The subscriber received nothing.

Fresh Admin reads found the saved ID, title, subject, draft status, visibility, `updated_at`, slug and Lexical intact, with no publication date, newsletter or email. The deleted ID still returned 404. Neither draft had an edition. Both web and keyed Content API slugs returned 404 without the respective title or paragraph. The free member’s subscription, both active subscriber counts and both newsletter post counts stayed unchanged.

## Sources and review

- [Ghost’s pinned 422 case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L937-L954) checks a rejection in the [Test form](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/send-test-email.tsx). [The framework handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/hooks/use-handle-error.ts) uses [getErrorMessage](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/utils/errors.ts#L172-L185). The [Worker Admin client](../../apps/worker/src/admin/api.ts) already captured both strings. Only the notification’s choice of text changed.
- [The POST endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/email-previews.js#L26-L43) passes the ID to [the email controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-controller.js#L79-L137). The [Worker endpoint](../../apps/worker/src/posts/email-preview.ts) also stops before rendering or sending when the post is missing. The [earlier check](G15e-refusals.md#paired-results) ended at Test availability.
- Independent code review confirmed the fallback and separate counts for browser POSTs and local attempts. Evidence review clarified which requests reached the API and which counted as submissions. No blocking finding remained. The [manifest](../manifest.json) links four operations across Admin, the Admin framework and core to [G15e](../audit/follow-ups.md#g15--admin-and-discussion-surfaces). Stories 6, 10 and 13 and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.
- Independent visual review covered eight pairs under the ignored `packages/parity/test-results/newsletter-editor-test-refusals/` directory. Compare `{ghost,worker}-{deleted,context,refused,retry}-{1280,390}.png`. The feedback, retained address and retry focus ring were visible on both. At phone width the form covered the inline subject warning on both sites. Ghost showed another notification edge behind the retry confirmation. The Worker showed one notification. Stacking and lifetime remain open, as do the sender width, Share and audience controls, vertical spacing, Comment label and footer branding.

## Reproduce

Follow the [workspace and reference steps](G15h-scheduled.md#reproduce) and [focused comparison](../../packages/parity/README.md#check-refused-test-emails-in-preview). Run the adjacent cases from the repository root.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test-refusals.test.ts test/newsletter-editor-refusals.test.ts test/newsletter-editor-subject.test.ts test/newsletter-editor-test.test.ts --reporter=verbose
        pnpm parity test/newsletter-test-send.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/newsletter-directory.test.ts test/editorial-permissions.test.ts test/draft.test.ts test/admin-editor.test.ts test/editor-draft-slugs.test.ts test/stored-rendering-editor.test.ts test/admin-client-errors.test.ts test/editor-race.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Both sites caught a different recipient substituted into a copy of the observed retry payload at both widths. The altered value never went over the wire. Restored runs passed 21 shared cases per site in 16 files. The Worker also passed the directory recovery case. The reference pin, startup, smoke check and shutdown passed, as did frozen installation, build, typecheck, lint, formatting, 188 database tests and 127 Worker tests. Vite warned about large chunks. All 25 content observations agreed. The inventory covered 10,202 paths across 69 groups without duplicates or missing entries. The regenerated manifest and 205 migration checks passed. Historical coverage retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation now covers 596 additional operations and 83 files.

## Limits

These two synthetic validation responses establish browser behavior. Actual [provider failures](G08f-test-send.md#limits), session expiry, other audiences and existing-member personalization remain open. So do [lease transitions](../gaps.md#g14), explicit conflict retry and [revision history](../gaps.md#g09). Only the loopback receiver and synthetic accounts were used. No real mail, payment, exception, deployment, tag or release. [#45](https://github.com/lukonik/ghostflare/issues/45) remains open.
