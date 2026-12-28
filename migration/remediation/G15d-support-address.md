# Contact support for a suspended subscriber

[Phase 8.5 · #208](https://github.com/lukonik/ghostflare/issues/208) · 28 December 2026 · [G15d](../gaps.md#g15) · Stories 6, 15, 20, 21, 22 and 23 · Requires #19, #36, #177, #178, #179 and #207.

**Self-hosted Ghost saves the support address immediately.** A suspended subscriber reopening a Source article can tab to **Contact support** and see the new destination. On [the earlier Worker](https://github.com/lukonik/ghostflare/blob/1a5a204ed067fda5b604b1fe8f926b655e54d90c/apps/worker/src/source/comments.js#L693-L701), the link always used `noreply`. The first Worker comparison stopped because both support settings were absent from Admin. The corrected Worker uses the same saved address in Admin, the Content API and the disabled notice.

## What the owner and readers saw

[Batch 162](https://github.com/lukonik/ghostflare/blob/1a5a204ed067fda5b604b1fe8f926b655e54d90c/migration/sessions/phase-8.5.md#resume) identified [the missing custom case](G15d-suspension-expiry.md#a-configured-support-address). We ran the [same comparison](../../packages/parity/test/support-address.test.ts) with the packaged client and the client built from the Ghost 6.85.0 pin on local SQLite, then on the Worker with local D1. Each publication supplied its own origin, Content key and IDs. Mail stayed in the loopback mailbox.

Two free subscribers used one public Source article under **All members**. One asked “Which pier?” and the other answered with two links. The questioner replied “Thank you.” and reported the answer. In a separate browser session the owner signed in only to Admin with the questioner’s synthetic address. The owner suspended the answering subscriber with a reason, no expiry and `hide_comments: false`.

| Action | Both Ghost clients and the corrected Worker |
| --- | --- |
| Read the default | Admin group `members` returned `members_support_address` as `noreply`. Group `email` returned `support_email_address` as `noreply@127.0.0.1`. Full Admin and keyed Content settings included both values. |
| Attempt to change the address as the suspended subscriber | 403. The owner still read `noreply`. |
| Submit `invalid` as owner | 422 with `ValidationError`, property `members_support_address` and “Please enter a valid email address.” The saved value stayed unchanged. |
| Send `harbor+help@example.test` to `PUT /ghost/api/admin/settings/` | 200 with `X-Cache-Invalidate: /*`, both values set to the new address and empty metadata. The local mailbox contained the subscriber’s sign-in message and no verification request. There was no pending state or confirmation step. |
| Repeat the reads | Both Admin groups, the complete Admin response and the same public settings URL returned the new address. The commenting policy stayed `all`. |
| Visit at 1280 × 800 and 390 × 844 before and after the save | The suspended subscriber saw **Commenting disabled**. Tab reached **Contact support**, the next Tab left it and Shift+Tab returned with visible focus. The whole link fit inside the viewport. Its `mailto:` value changed from the full default to the exact custom address. No email client was launched. |

The answering subscriber had no editor, voting or reply buttons. The other author’s menus remained available. The questioner kept the editor and row controls. The guest, questioner and answer author all saw three messages. Their public reads matched the original discussion, including both links, timestamps and reply relationships. They omitted both member emails, the report ID and count, the restriction and posting permission. The owner retained the original report, one direct reply on the answer and the suspension.

## How the address reaches the link

- The [Ghost validation rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/validators/input/settings.js#L189-L199) accepts `noreply` or an email. The [settings service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings/settings-bread-service.js#L417-L475) consults the sender policy. The [self-hosted comparison](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/settings.test.js#L1033-L1063) explains the immediate save. The [managed mail case](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/settings.test.js#L870-L913) uses a different configuration.
- [Worker Admin](../../apps/worker/src/auth/settings.ts) validates the address and checks the staff role. [D1](../../packages/database/src/staff.ts) checks the active role again at write time. [Migration 0034](../../packages/database/migrations/0034_members_support_address.sql) gives existing and new publications the same default and refreshes the public revision. [Database tests](../../packages/database/test/publication.test.ts) cover rollback, lost permissions, partial edits and cache refresh. The [upgrade check](../../packages/database/test/comment-reports.test.ts) preserves a discussion with a report.
- Ghost [calculates the public field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings/settings-service.js#L288-L296) with [the support address helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/settings-helpers/settings-helpers.js#L129-L142). The [Worker helper](../../apps/worker/src/members/support-address.ts) expands the default using the publication hostname without the port or leading `www.`. Full addresses pass through. [Content settings](../../apps/worker/src/posts/public.ts#L257-L283) expose both forms.
- [Comments UI](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/api.ts#L413-L429) reads settings for the [notice](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/commenting-disabled-box.tsx#L17-L34). See the [upstream destination test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/test/e2e/disabled-member.test.ts#L38-L54). [Source](../../apps/worker/src/source/index.ts) resolves the address at render time. The [template](../../apps/worker/src/source/post.liquid) escapes the value for the [link](../../apps/worker/src/source/comments.js#L693-L702) only when commenting is disabled. The [installed theme test](../../apps/worker/test/source-signup-access.test.ts) checks the previous complete template set and rejects a modified copy.

## Reproduce

Follow the [reference setup](../../docs/reference.md), [workspace checks](../../docs/workspace.md) and [focused commands](../../packages/parity/README.md#check-the-support-address-for-suspended-commenters). Use disposable local publications and Chrome. Repeat the [first five adjacent groups](G15d-view-on-post.md#reproduce) and [next two groups](G15d-return-last-reply.md#reproduce) with the pinned bundle. Run each group on Ghost before the Worker. Add these two groups on each site.

```sh
pnpm parity test/hidden-only-answer.test.ts test/bulk-suspension.test.ts test/suspension-expiry.test.ts --reporter=verbose
pnpm parity test/settings-api.test.ts test/settings.test.ts --reporter=verbose
```

Repeat the [database, content, inventory, manifest and audit checks](G15d-comment-sorting.md#reproduce) and the [preview and serial Worker checks](G05f-read-more.md#worker-preview-startup).

## Verification and review

After the packaged run, the pinned client and Worker each detected 12 deliberate differences. For each address, changed mode alters the saved and public values and the link and return focus at both widths. Only copies of observations change. Both restored runs passed. The first typecheck caught a potentially absent Content key inside a nested function. We captured the validated parameter, strengthened the guest text, denied-write and mailbox checks, then repeated all five runs.

Independent code review checked the settings write, permissions, validation, cache refresh, public projections and previous Source package. No blocking finding remained in this scope. Independent visual review matched 12 scenes across 36 captures in `packages/parity/test-results/support-address/`. The final runs reproduced all 36 byte for byte.

- Compare `suspended-custom-390` and `suspended-default-1280` across `packaged`, `ghost` and `worker`. The black outline surrounds the link on all three. The focused views omit part of the lower discussion. The DOM and HTTP checks cover all three messages.
- The questioner and guest have no disabled notice. Small vertical offsets of roughly one or two pixels remain in some discussion sections, including `guest-default-390`. Screenshots alone cannot show the destination or keyboard sequence.

The reference pin, startup, smoke check and shutdown, both frozen installs and builds, typecheck, lint and formatting passed. All 25 content comparisons, 195 database tests, 132 Worker tests and 353 migration tests passed. The unconfigured preview passed at the default timeout alone and in the serial suite. The reference build warned about pnpm settings, the Node range for i18next-parser and Vite configuration. The Worker build warned about large chunks.

Across 48 comparison files, all 119 shared cases passed on both sites across attempts. Eight additional cases passed on the Worker. Different groups ran concurrently on isolated publications. In the fourth group on pinned Ghost, [the response link](../../packages/parity/test/middle-reply.test.ts#L191-L196) landed about 343 pixels from the expected center after the four-second wait. The tolerance was six pixels. Running `pnpm parity test/middle-reply.test.ts --reporter=verbose` separately with the same pinned client and assertions passed in 63 seconds. The cause remains unconfirmed. The Worker passed on the first attempt.

Independent inventory review confirmed 13 operations on 13 pinned paths across Comments UI and Ghost. Ten are ports. D1 replaces default initialization and storage, and Source resolves the address during rendering in place of a second browser fetch. Regenerating the [manifest](../manifest.json) preserved earlier work and reproduced the same file. It covers 10,202 paths in 69 groups with six decisions pending. The historical audit retains 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation adds 1,266 operations and 128 comparison files.

## Support in Portal

Independent review found another consumer of this setting. [Worker Account](../../apps/worker/src/members/account.tsx#L79-L80) constructs its own default address for the [account footer](../../apps/worker/src/members/account.tsx#L295-L299) and the [newsletter help page](../../apps/worker/src/members/account.tsx#L142-L168). The [Portal settings response](../../apps/worker/src/members/preferences.ts#L32-L49) lacks the support field. The [existing comparison](../../packages/parity/test/member-portal.test.ts#L118-L135) checks the default and two mentions of the newsletter sender.

Ghost’s [Portal helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/utils/helpers.js#L734-L765) reads the calculated support address. [Account Home](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/AccountHomePage/account-home-page.tsx#L37-L49) and [newsletter help](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/portal/src/components/pages/email-receiving-faq.tsx#L16-L18) distinguish the support recipient from the sender.

This source finding needs running evidence under [G15d](../audit/follow-ups.md#g15--admin-and-discussion-surfaces) and [member preferences](../gaps.md#g16). After #19, #31, #36, #108 and #208, compare the same free subscriber’s account footer and **Manage → Get help** link on fresh visits with the default and custom address. Check the displayed address, focus, both destinations and the two sender instructions at both widths. Keep the Source discussion comparison as a control. Do not launch a mail client.

Managed mail, multiple origins, delivery, notifications, changes within an open tab, exact timing, spoken output and other Portal screens remain separate. The open decisions on [#131](G15d-first-comment.md#whitespace-refusal), [#155](G15d-pending-sort.md#late-page-decision), [#169](G15d-reply-draft.md#draft-loss-decision) and [#205](G15d-moderation-keyboard.md#accessibility-decision) are unchanged. [Release readiness](../sessions/phase-9.md) remains blocked.
