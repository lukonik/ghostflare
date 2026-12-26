# G15h · Immediate newsletter delivery when signup is disabled

26 December 2026 · [#109](https://github.com/lukonik/ghostflare/issues/109) · [Subscription policy](G15h.md) · [Reader controls](G15h-readers.md) · [Open controls](../gaps.md#g15)

**An Owner can still publish and send a newsletter through the Admin API with subscription access set to Nobody.** Ghost 6.85.0 and the [Worker at b11f80b](https://github.com/lukonik/ghostflare/commit/b11f80b19eb5ccbb242358c6893f5f28c34bf93d) each submitted two messages to the local provider. Both sites submitted the Public controls to those same two subscribers before and after the change. No product code needed a change.

## Expected and observed

The pinned [Admin test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/membership/access.acceptance.test.tsx#L212-L234) expects a [warning about all newsletter sending](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/settings/email/enable-newsletters.tsx#L71-L96). The server checks the requested newsletter, post transition and audience separately. The [paired test](../../packages/parity/test/newsletter-delivery.test.ts) used the direct publication request on Ghost first to establish the result.

Each disposable publication had two active newsletters. One free reader and one complimentary reader subscribed to the second. Another free reader subscribed only to the first. A fourth member had no subscriptions. The Owner saved only `members_signup_access`. Fresh Admin reads checked its value, `members_enabled`, member status and exact newsletter IDs before and after publication. The four readers retained their original choices. Neither settings save submitted a message.

| Saved policy | Request on a fresh draft | Ghost 6.85.0 | Worker | Cumulative provider requests per site |
| --- | --- | --- | --- | --- |
| Public · `all` | Publish to the second newsletter | 200, submitted 2 of 2 | 200, submitted 2 of 2 | 2 |
| Nobody · `none` | Publish on the web only | 200, no newsletter or email | 200, no newsletter or email | 2 |
| Nobody · `none` | Publish to the second newsletter | 200, submitted 2 of 2 | 200, submitted 2 of 2 | 4 |
| Public restored · `all` | Publish to the second newsletter | 200, submitted 2 of 2 | 200, submitted 2 of 2 | 6 |

All four drafts started with no email. Each publication used the draft’s current revision. Only the three requests with `newsletter=<slug>&email_segment=all` produced an email ID. All three IDs were distinct. Each status read settled at `submitted`, and a fresh post read returned the matching email ID, count, subject and newsletter. Anonymous requests returned 200 and the corresponding article text, including the web-only control.

The receiver accepted one message per selected subscriber for each edition. Each subject matched the title, and both HTML and plaintext contained the edition’s unique paragraph. It saw no attempts for the unsubscribed member or the other list’s reader. [Ghost’s disposable configuration](../../packages/parity/staff-ghost-target.ts) uses a batch size of one and a loopback Mailgun endpoint. A [local fixture](../../packages/parity/ghost-complimentary-tiers.cjs) supplies provider readiness only for complimentary tier updates. The Worker uses its local queue and the same [receiver](../../packages/parity/staff-mail.ts). These checks establish provider submission only. No external mail or payment service participated.

## Source and verification

[Stories 11, 13 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply. The [manifest](../manifest.json) adds five operations to the Ghost group, using the existing #35 comparison file. The group stays in progress.

- [PostEmailHandler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-email-handler.js#L33-L93) distinguishes the newsletter request from a web-only publication. [EmailService](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L143-L227) checks the active list and records the edition. The Worker uses [publicationEmail](../../apps/worker/src/posts/newsletter.ts) and [queueNewsletter](../../packages/database/src/newsletters.ts).
- [EmailSegmenter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-segmenter.js#L28-L85) and [newsletterRecipients](../../packages/database/src/members.ts) select existing subscribers. The request and exact recipient checks follow the [post email segment tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/post-email-segments.test.ts#L53-L105).
- [Batch submission](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/batch-sending-service.js#L1528) and [status reporting](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/sending-status-service.ts#L22-L52) correspond to [local delivery](../../apps/worker/src/posts/delivery.ts) and [Admin email status](../../apps/worker/src/posts/newsletter.ts).

## Reproduce

Use the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites, Docker and Chrome. Leave ports 37400 and 37401 free and start with `PARITY_TARGET` and `PARITY_WORKER` unset. Run the focused comparison from the repository root in PowerShell.

```powershell
node reference/checkout.mjs
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'under Nobody'
        pnpm parity test/newsletter-delivery.test.ts -t 'under Nobody' --mode changed
        pnpm parity test/newsletter-delivery.test.ts -t 'under Nobody'
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Both normal runs passed. Changed mode added the unsubscribed reader to the compared addresses for the Nobody edition only. Both sites failed at `Midday crossings provider recipients` and passed after restoration. The mutation changes the observation in memory and never submits an extra message.

## Adjacent browser checks

Run `pnpm parity test/newsletter-delivery.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/subscription-policy.test.ts` once per target. Nine shared cases passed on both sites. The additional throttling and lost-response case ran on the Worker only.

An independent visual reviewer compared the seven fresh pairs in the ignored `packages/parity/test-results/` directory. These existing #34 and #35 scenarios use their own settings. The new Nobody check exercises the HTTP interfaces directly.

- In `newsletter-delivery/`, the desktop review showed the same newsletter and two subscribers. During submission, failure and completion, Ghost showed Post analytics and the Worker stayed in the editor’s publication flow. A Ghost dialog partly covered the submitting state. Both failure screens offered retry.
- In `newsletter-preview/`, the audience counts agreed but the modes differed. Ghost showed Publish and email while the Worker showed Publish on site. The pair cannot establish layout parity. The desktop email content was similar. Ghost showed Test and sharing controls absent from the Worker captures. At 390 × 844 the Worker clipped the upgrade message and the button was below the visible area. The test scrolled to the link and verified its destination.

Keep [G15e](../gaps.md#g15) open for these controls, comparable interaction states and keyboard focus.

## Review and limits

The frozen install, build, typecheck, lint and formatting passed. Vite warned about large chunks. The Worker preview timed out at five seconds while the browser suite ran. An unchanged standalone `pnpm test` passed 181 database and 126 Worker tests. All 25 observations in `node migration/audit/content.mjs` agreed. All 178 migration tests, inventory and manifest verification and `node migration/audit/check.mjs --release` passed. The historical 37 scenarios, 359 operations, 66 files and 95 proposals remain intact. Remediation now covers 504 more operations and 75 additional files.

Independent code review found that the receiver can reject a malformed request before recording a parsed envelope. The comparison now checks raw request totals as well as every parsed submission. Reinspection cleared the change. This comparison left Admin controls, scheduled delivery and policy changes during a send open. No exception was approved.

**26 December 2026 follow-up.** See [Admin controls under Nobody](G15h-controls.md) and [#114 on changing policy during immediate delivery](G15h-in-flight.md). Scheduled delivery remains [open](../gaps.md#g15).

**27 December 2026 follow-up.** [#115](G15h-scheduled.md) covers scheduled public articles with one selected newsletter under Public and Nobody. Cancellation, restarts and other [G08f cases](../gaps.md#g08) remain open.
