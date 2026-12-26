# G15e · Edit the draft email subject in Preview

27 December 2026 · [#122](https://github.com/lukonik/ghostflare/issues/122) · [Browser comparison](../../packages/parity/test/newsletter-editor-subject.test.ts) · [Remaining work](../gaps.md#g15)

**The Owner’s corrected subject reached one local test message on each site.** The draft title and body stayed unchanged. At [1e980ca](https://github.com/lukonik/ghostflare/commit/1e980cadeac76832f3d2bb6a2e1ce67e68ccbbe2), [Ghost offered an input and the Worker displayed text](G15e-test-send.md#limits). The Worker now edits the saved post’s `email_subject` in Desktop preview at both browser widths. Switching the preview device to Mobile shows the subject as text.

## Paired results

The [shared fixture](../../packages/parity/newsletter-editor-helpers.ts) created two active newsletters, one free member subscribed to the second list only and one public-visibility draft on each disposable publication. An Owner used Chrome at 1280 × 800 and 390 × 844. The sites used the same long title, paragraph and preview settings. The test selected Mobile at 1280 before resizing to 390. It tested Desktop separately at each width.

| Owner action and expected behavior | Ghost 6.85.0 on MySQL 8.4.13 | Worker on local D1 |
| --- | --- | --- |
| Open Email with no custom subject | Full title in the input. Clearing exposes the first 37 characters and three dots as the placeholder | Same |
| Type a subject, press Tab, hold the PUT, then enter a second subject and press Enter | Test disabled during editing and the pending write. Two PUTs in order. Test enabled on completion. The second value survived reopening | Same |
| Select Mobile and resize the browser | Saved subject as text with no input at either width. Switching back to Desktop restored the input | Same |
| Clear the field, first with Tab and later with Enter | Each update sent null. The full title returned | Same |
| Enter 301 Unicode code points, switch to Web and click Publish | Length error and invalid field on Email, no write or Test submission. Preview stayed open | Same |
| Remove the final character, leaving 299 letters and one ship emoji | 300 code points saved. The error cleared and Test became available | Same |
| At 390, close from Web with a new invalid subject and reopen Preview | The error screen retained the 301 characters. No frame or Test button. Enter on the correction restored Email and Test | Same |
| Send the corrected subject to one synthetic nonmember | One preview POST and one local acceptance with `[TEST] The autumn ferry timetable`, the article paragraph in HTML and plaintext, and no tracking requested | Same |

Ten ordinary subject PUTs omitted `save_revision`. The one correction during preview preparation requested `save_revision=true`. A first version of the extended check expected eleven omissions. Ghost failed it on the last request. The [explicit save before Preview](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header-actions.tsx#L280-L286) and [post write options](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/post-contract.ts#L63-L83) explain the difference. The revised comparison checks each query. It does not measure stored revision history.

Fresh Admin reads checked the saved subject, draft identity, slug, status, visibility, title and Lexical document. The test send preserved the last update timestamp. Both public web and keyed Content API slugs returned 404 without the title, paragraph or saved custom subject. Neither site attached a publication date, newsletter or email. The independent edition count stayed zero. The only member kept the same subscription, active member counts stayed at zero and one and both newsletter post counts stayed zero. The loopback receiver had no waiting attempts or subscriber delivery.

## Sources and implementation

- [Ghost’s subject input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/email-subject.tsx) and [settings validation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/settings-fields.ts#L134-L138) govern the [Worker input](../../apps/worker/src/admin/editor/email-subject.tsx) and [draft checks](../../apps/worker/src/admin/editor/use-draft.ts). A subject-only write leaves the stored body untouched even if Koenig normalized it on load.
- [Ghost’s editor](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header-actions.tsx#L298-L307) shares staged values with [the email frame](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/email-preview.tsx#L238-L264). The [Worker editor](../../apps/worker/src/admin/editor/index.tsx) and [preview](../../apps/worker/src/admin/editor/post-preview.tsx) use the existing save queue and [Admin client](../../apps/worker/src/admin/editor/content.ts). The [test endpoint](G08f-test-send.md) reads the saved post.
- The [manifest](../manifest.json) records five Admin operations and one Admin framework operation for [G15e](../audit/follow-ups.md#g15--admin-and-discussion-surfaces). Stories 6, 7, 10 and 13 and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

## Reproduce

Follow [the reference and workspace checks](G15h-scheduled.md#reproduce) for the pin, reference smoke, frozen install, build, unit tests, content observations and migration checks. Run the [subject comparison](../../packages/parity/README.md#edit-a-draft-newsletter-subject) on Ghost first. Run these related cases from the repository root.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-editor-test.test.ts test/newsletter-test-send.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/newsletter-directory.test.ts test/editorial-permissions.test.ts test/draft.test.ts test/admin-editor.test.ts test/editor-draft-slugs.test.ts test/stored-rendering-editor.test.ts test/subscription-controls.test.ts test/default-drafts.test.ts --reporter=verbose
    }
} finally { Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue }
```

Both targets detected a copy of the observed proof with the post title substituted for the saved subject. Both passed after restoration. The focused case and 18 related cases passed per site across 14 files. One extra directory recovery case ran only on the Worker. All 25 content observations agreed. Pin, reference startup, smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests and 199 migration checks passed. Vite warned about large chunks. The inventory covers 10,202 paths in 69 groups. Regeneration preserved the manifest. The historical audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 585 operations and 81 files.

All 127 Worker tests passed with the default timeout on a warm Node compile cache. The unconfigured preview initially exceeded five seconds in the three-worker suite, in isolation and in the serial suite. With a 30-second limit the isolated check passed in 6.42 seconds. The full suite then passed with the extended limit and again with the default. The final preview took 4.56 seconds. It served the smoke page and returned 503 on unconfigured Admin setup. Startup timing varies. No timeout or assertion changed in the repository.

To repeat the two full runs in a fresh PowerShell session, use the same local compile cache for both.

```powershell
$env:CLOUDFLARE_CF_FETCH_ENABLED = "false"
$env:WRANGLER_SEND_METRICS = "false"
$env:npm_config_offline = "true"
$env:NODE_COMPILE_CACHE = Join-Path $env:TEMP ("ghostflare-" + [guid]::NewGuid())
$env:VITEST_MAX_WORKERS = "3"
pnpm --filter @ghostflare/worker test --testTimeout=30000 --reporter=verbose
pnpm --filter @ghostflare/worker test --reporter=verbose
```

## Review and limits

Independent code and visual review found that the Worker disabled Publish when an invalid subject was hidden on Web. [Ghost returns the writer to the rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header.acceptance.test.tsx#L1110-L1134). The revised comparison verifies that behavior and [correction on reopening](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header.acceptance.test.tsx#L812-L851). Review also led to checking every revision flag and looking for the subject on both private slug responses. Code reinspection cleared the scoped changes.

Visual reinspection covered 16 pairs under the ignored `packages/parity/test-results/newsletter-editor-subject/` directory. Compare `{ghost,worker}-{fallback,pending,reopened,mobile,empty,invalid,corrected}-{1280,390}.png` and `{ghost,worker}-{recovery,sent}-390.png`. The first Ghost Mobile capture at 1280 had a blank body. Waiting for the paragraph resolved that mismatch. Recovery spacing, text weight and visible field text still vary slightly. Share and audience controls, the newsletter selector, mobile frame dimensions, comment label and footer differ.

Independent evidence review confirmed the operation, comparison and capture counts and traced stored revision history to [G09e](../gaps.md#g09). The six operations here cover the editor and request contract.

**Refused writes remain open.** Source review found that [Ghost keeps a collision or deletion visible and stops later writes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-header.acceptance.test.tsx#L853-L910). The Worker can retry on a second Enter. The paired case exercised client-side length validation and successful requests. It did not induce API refusals, session expiry, a concurrent writer or deletion. Keep these under [G15e](../gaps.md#g15) along with other preview differences. No real mail, payment, deployment, release or exception. [#45](https://github.com/lukonik/ghostflare/issues/45) stays open.
