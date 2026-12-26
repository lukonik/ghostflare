# G15e · Send a draft newsletter test from the editor

27 December 2026 · [#121](https://github.com/lukonik/ghostflare/issues/121) · [Paired browser test](../../packages/parity/test/newsletter-editor-test.test.ts) · [Remaining work](../gaps.md#g15)

**Each valid test produced one local acceptance. Pressing Enter again while the request was pending sent no additional message.** At [88323c5](https://github.com/lukonik/ghostflare/commit/88323c5), the Worker had the [direct test endpoint](G08f-test-send.md) and [lacked the editor control](G08f-test-send.md#adjacent-screens). The new [Test form](../../apps/worker/src/admin/editor/send-test-email.tsx) uses that endpoint through the shared Admin client. The draft remained unpublished in both runs.

## Paired results

The Owner saved a public-visibility draft credited to an Author. Of two active newsletters, only the second had a subscriber. Both staff opened the same post in Chrome at 1280 × 800 and 390 × 844. The screen width changed while the preview device stayed at its default. These results apply at both widths on disposable sites with the [loopback receiver](../../packages/parity/staff-mail.ts).

| Action and expectation | Ghost 6.85.0 on MySQL 8.4.13 | Worker on local D1 |
| --- | --- | --- |
| Author opens Preview → Email | Article visible, no Test button or submission | Same |
| Owner selects the second newsletter and presses Enter on Test | Address focused with the Owner’s email. The form describes a free member | Same |
| Submit a malformed address and an address with 65 ASCII characters before the at sign | Each reports “Please enter a valid email”. No POST or provider request | Same |
| Enter a different synthetic nonmember address with surrounding spaces | One POST to the draft preview with only the trimmed address, the second slug and free member status | Same |
| Hold the request in the browser and press Enter again | Disabled “Sending...” button. One POST in total for this width | Same |
| Release the request | 204, confirmation naming the recipient, edited address retained, one local acceptance | Same |
| Press Escape | The form closes and focus returns to Test inside Preview | Same |

After both widths, each site had two POSTs and two accepted messages to different synthetic addresses. No requests were waiting. Each message had the test prefix and draft title, the sentence in HTML and plaintext, no edition ID and no request for open or click tracking. The subscriber received nothing. The checks count both raw requests and parsed attempts. They repeat after invalid input and after closing the preview.

Before preview and after each send, the draft retained its ID, title, slug, revision, public visibility, Lexical document and subject. It had no publication date, associated newsletter or email. The independent edition count was zero. The web and keyed Content API slug each returned 404 without the title or body. One free member remained subscribed to the second list alone. Active subscriber counts stayed at zero and one. Both newsletter post counts stayed at zero.

## Sources and review

- [Ghost checks the role separately for Test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.tsx#L134-L142) and [places it beside From](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/email-preview.tsx#L182-L254). The Worker [assigns the permission](../../apps/worker/src/admin/staff-access.ts) to Owners, Administrators, Editors and Super Editors. The [editor](../../apps/worker/src/admin/editor/index.tsx) supplies the staff address when newsletter sending is available. The [preview](../../apps/worker/src/admin/editor/post-preview.tsx) disables submission while the selection is loading or unavailable. The API still enforces permissions.
- The [upstream journey](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-publish-journeys.acceptance.test.tsx#L437-L477) checks the [payload](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/email-previews.ts#L53-L80). Preview and Test use [the same audience mapping](../../apps/worker/src/admin/editor/newsletter.ts). The mutation has no retries. Both sites detected the first newsletter substituted into a copy of the observed phone POST and passed restored comparisons.
- Independent code review found the first validation rule allowed an overlong local part. The Worker now uses the [popover’s validator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/send-test-email.tsx#L63-L99) at the [pinned version](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/pnpm-workspace.yaml#L248). Review also prompted a synchronous guard before React displays the pending state. The revised test covers another Enter while the button is disabled. Reinspection cleared both findings.
- Independent visual review compared 12 pairs under the ignored `packages/parity/test-results/newsletter-editor-test/` directory. Compare `{ghost,worker}-{author,default,invalid,pending,sent,closed}-{1280,390}.png`. Reinspection confirmed the adjusted focus ring, selection, spacing and pale disabled state. The label weight and native newsletter selector still differ slightly. Neither obscured an action or message.
- The [manifest](../manifest.json) records four Admin operations and one Admin framework operation under [G15e](../audit/follow-ups.md#g15--admin-and-discussion-surfaces). Stories 3, 6, 10 and 13 and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

## Reproduce

Use [reference and workspace checks](G15h-scheduled.md#reproduce) for the pin, smoke, frozen install, build, content audit, unit tests and migration checks. Run the [focused browser comparison](../../packages/parity/README.md#send-a-draft-test-from-the-editor) on Ghost first, then the Worker. Run these adjacent cases from the repository root with the same prerequisites.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-test-send.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/editorial-permissions.test.ts test/draft.test.ts test/newsletter-rollback.test.ts test/subscription-access.test.ts test/subscription-controls.test.ts test/newsletter-directory.test.ts --reporter=verbose
    }
} finally { Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue }
```

The focused case and 14 adjacent cases passed on both sites. A Worker-only directory recovery case passed and was skipped on Ghost. The first Ghost rollback setup hit a SQLite lock while installing its failure trigger. The full adjacent run passed on retry. An install during the first comparisons rewrote the Windows test launcher, which printed a command error and reran tests. Subsequent focused runs and the final frozen install completed separately. The Worker browser comparison, preview, roles and direct test send passed after the visual adjustments.

All 25 content observations agreed. Reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 188 database tests, 127 Worker tests and 197 migration checks passed. Vite warned about large chunks. The inventory covered 10,202 paths across 69 groups. Regeneration preserved the manifest. The release audit retains 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 579 operations and 80 files.

## Limits

This browser case covers Owner and Author, a free audience, one public draft and local test addresses. [API coverage](G08f-test-send.md) includes all six roles. Other audiences in Test, existing member personalization, unavailable settings, provider errors, session renewal, simultaneous scripted submissions and live delivery remain unverified here. The [Worker transport](../../apps/worker/src/posts/delivery.ts) remains limited to loopback and synthetic addresses.

The [subject field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/email-subject.tsx) is editable on Ghost’s desktop preview. The Worker still displays text. The share action, audience controls, spacing, Comment label and footer branding differ too. Keep [G15e](../gaps.md#g15), [G08](../gaps.md#g08) and [#45](https://github.com/lukonik/ghostflare/issues/45) open. No real mail, payment, deployment, exception or release.
