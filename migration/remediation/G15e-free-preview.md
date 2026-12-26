# G15e · Email preview with paid memberships disabled

27 December 2026 · [#126](https://github.com/lukonik/ghostflare/issues/126) · [Browser comparison](../../packages/parity/test/newsletter-editor-test-audiences.test.ts) · [Open work](../gaps.md#g15)

**With paid memberships off, an Owner can preview and test the newsletter as a free member only.** The [previous Worker](https://github.com/lukonik/ghostflare/blob/b62f0fd/apps/worker/src/admin/editor/post-preview.tsx#L129-L146) offered Paid member and Specific tier on a publication with two saved paid tiers. The desktop comparison found one Preview as selector where Ghost had none. The [corrected editor](../../apps/worker/src/admin/editor/post-preview.tsx) uses the paid membership setting for both the selector and the audience passed to Preview and Test.

## Paired results

The [fixture](../../packages/parity/newsletter-editor-helpers.ts) created Harbor Pass and Channel Pass, a Harbor Pass draft with a public preview divider, and two newsletters. Only the second list, Dockside Dispatch, had a subscriber. Each disabled publication started without a billing provider. Chrome opened Email at 1280 × 800 and 390 × 844 with the Desktop preview device selected. At each width the Owner chose Dockside Dispatch and sent one test to a different synthetic nonmember through the loopback receiver.

| Check | Ghost 6.85.0 on MySQL 8.4.13 | Worker on local D1 after the fix |
| --- | --- | --- |
| Admin settings and Email controls | `paid_members_enabled` was false. No Preview as or Tier selector at either width | Same. Opening Preview options on the phone also revealed no audience or tier control |
| Selected preview GET | 200 with `newsletter=dockside-dispatch` and `member_status=free` only | Same |
| Visible article, HTML and plaintext | Introduction present, protected paragraph absent. The frame showed the upgrade prompt | Same |
| Test description and POST | “You’ll receive this as a free member.” on one line. 204 with the same newsletter and status, one address and no tier | Same |
| Local submissions | Two attempts and two acceptances, one per width. Both formats included the introduction and omitted the protected paragraph | Same |
| State after each send | Unchanged draft, one unchanged subscriber, no subscriber message or edition. Anonymous web and keyed Content slugs returned 404 | Same |

The receiver checked the test prefix and title, recipient, disabled tracking and absence of an edition ID. The article check requires an HTML paragraph, so preheader text alone cannot satisfy it. Fresh Admin reads checked the title, subject, timestamp, Lexical, visibility and tier. The draft had no publication date, newsletter or email. Both newsletters kept their member and post counts.

With [paid memberships enabled](G15e-test-audiences.md) through the local Stripe substitute, both sites returned true for the setting. The Owner selected paid, Harbor Pass, Channel Pass and free at desktop width and repeated the sequence with a resize before each phone send. Only paid and Harbor Pass included the protected paragraph. The final free requests dropped the tier. Each enabled site accepted eight proofs, separate from the two on each disabled site.

## Sources

- Ghost’s [calculated setting](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings/settings-service.js#L239-L251) reaches Admin through [usePaidMembersEnabled](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/settings.ts#L149-L155). [PostPreviewModal](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.tsx#L283-L334) starts Email with free and only displays a selector for multiple choices. The Worker already exposed [the setting](../../apps/worker/src/auth/settings.ts) to [publishSettings](../../apps/worker/src/admin/editor/newsletter.ts).
- The [pinned preview examples](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L570-L586) and [free test request](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/preview/post-preview-modal.component.test.tsx#L895-L936) informed the browser checks. The Worker shares `emailPreviewParams` between the GET and [Test form](../../apps/worker/src/admin/editor/send-test-email.tsx). Four [manifest operations](../manifest.json) cover [G15e](../audit/follow-ups.md#g15--admin-and-discussion-surfaces) under stories 6, 10 and 13 and ADRs 0004, 0005, 0011 and 0013.

## Reproduce

Use the [workspace and reference checks](G15h-scheduled.md#reproduce) and the [two audience comparisons](../../packages/parity/README.md#compare-test-audiences-in-email-preview) from the repository root. To isolate the disabled case add `-t "memberships disabled"`. Changed mode added Channel Pass to a copy of each case’s last free POST. Both targets failed both cases at **Test follows the selected preview audience** and passed both restored cases. No modified request was sent.

Run the adjacent comparisons on fresh publications.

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

The 13 adjacent files passed 20 shared cases per site, plus the Worker’s directory recovery case. Including the two focused cases, 22 shared cases passed on each target. All 25 content observations agreed. The reference pin, startup, smoke check and shutdown passed. Frozen installation, build, typecheck, lint, formatting, 188 database tests and 127 Worker tests passed. The initial test used a regular expression helper unavailable in the workspace’s ES2022 types. Selecting the other newsletter by label fixed that check. Vite warned about large chunks.

All 211 migration checks passed. The inventory covered 10,202 paths across 69 groups. Removing the four new operations and their #126 records from a copy of the regenerated manifest reproduced the previous manifest. The release audit retained 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 606 operations and 84 files. This comparison extends the file introduced in #125.

## Review and limits

Independent code review found no outstanding blocker for a fresh Owner preview. The first Ghost desktop capture preceded the article render. Moving the capture after the visible paragraph and upgrade checks fixed the timing. Independent visual review of four pairs confirmed the missing selectors, visible prompt, free description, focused address and Send control. See the ignored `packages/parity/test-results/newsletter-editor-test-audiences/{ghost,worker}-{disabled,disabled-free}-{1280,390}.png` files. HTTP and receiver checks establish the submitted content separately.

[Share](../gaps.md#g15) is absent from the Worker’s Email header. The Worker adds a phone options button. Its desktop upgrade section starts higher. Its phone upgrade heading takes two lines and the description takes three, compared with one and two on Ghost. Sender width and spacing differ. Live setting changes while Preview is open, the enabled phone options menu, Web tab controls, existing-member personalization and billing remain unverified here. No real mail, payments, deployment, tag, release or exception. Keep [#45](https://github.com/lukonik/ghostflare/issues/45) open.
