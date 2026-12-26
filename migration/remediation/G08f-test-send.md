# G08f and G08g · A test newsletter from a draft

27 December 2026 · [#120](https://github.com/lukonik/ghostflare/issues/120) · [Open cases](../gaps.md#g08) · [Paired test](../../packages/parity/test/newsletter-test-send.test.ts)

**Five intentional sends produced five distinct local messages and no newsletter edition.** On [64d349b](https://github.com/lukonik/ghostflare/commit/64d349b), the Worker returned an empty 404 for every POST in the initial probe. Ghost 6.85.0 accepted a single test address and returned 204. The Worker now handles POST separately from a read-only preview. All requests used disposable sites and the [loopback receiver](../../packages/parity/staff-mail.ts).

## Expected and observed

The Owner creates a draft with public visibility, attributes it to an Author and registers one subscriber. The test address belongs to a synthetic nonmember. The same staff session changes roles. The [upstream staff cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/email-previews.test.js#L614-L750) and [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-controller.js#L118-L137) give the expected outcomes. Each row below uses the same post. The table follows request order.

| Action | Ghost on MySQL 8.4.13 | Worker on local D1 | Cumulative requests to the receiver per site |
| --- | --- | --- | --- |
| Missing emails, then an empty array | Two 422 responses, no emails provided | Same | 0 |
| Two addresses, then an invalid member status | Two 422 responses, one-address limit then invalid audience | Same | 0 |
| Author and Contributor each try one address | Two 403 responses, no permission to send a test | Same | 0 |
| Owner sends twice to the same address | Two empty 204 responses | Same | 2 |
| Editor, Super Editor and Administrator each send once | Three empty 204 responses | Same | 5 |
| Owner immediately repeats the request | 429 with the ten-test limit message | Same | 5 |
| Owner reads the preview | 200 with the original subject | Same | 5 |

The comparison checks the full error envelope including the exact message, type and null fields. Only generated error IDs vary. Before the POSTs, after denials, after each acceptance and after the final GET, the Admin post retained its ID, slug, revision, title, Lexical document, public visibility and draft status. It had no publication date, newsletter or edition. A separate count found zero edition IDs for the post. The web and keyed Content API slugs returned 404 without the title or body. The directory retained one free member on the original newsletter, one active subscription and zero posts.

Each accepted submission had the test recipient alone, the `[TEST]` prefix, draft sentence, personalized email address and direct timetable link in HTML and plaintext. Raw requests and parsed attempts both totaled five. None were waiting. No submission went to the subscriber. The receiver found no edition ID or request for open or click tracking. It treats omitted Ghost flags and explicit negative settings alike. The Worker explicitly set both flags to false. This does not establish how an external provider would configure tracking.

## Source and review

- The [POST route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/routes.js#L615-L623) charges the [site-wide limit](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/shared/middleware/api/spam-prevention.ts#L303-L308) before checking the user. An extra validation case originally pushed the Administrator request to position 12, where Ghost returned 429. The paired test now exercises that boundary explicitly after all role checks. With the [default policy](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/config/defaults.json#L243-L248), attempt 11 opens a six-minute wait. [Admin routing](../../apps/worker/src/auth/index.ts) and the [D1 budget](../../apps/worker/src/auth/limits.ts) apply it to all callers of this POST. The check covers rapid requests only.
- [Ghost](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L609-L632) selects a segment and an example member. The [Worker](../../apps/worker/src/posts/email-preview.ts) reads the audience from the POST body and [uses the supplied address](../../apps/worker/src/posts/email-cards.ts) for personalization. GET retains the example name and address.
- Ghost uses a [fresh prefix for each test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/mailgun/mailgun-recipient-message-id.ts#L21-L36). Its substituted Message-Id contains a UUID, a hex suffix and a domain. The [Worker transport](../../apps/worker/src/posts/delivery.ts) uses a fresh UUID as the local provider’s idempotency key. Ordinary sends keep their saved job IDs. The test checks both formats and uniqueness separately. No test submission enters the queue.
- Independent review found that the hidden preheader could satisfy a check for the greeting. Both the draft text and the expanded greeting must now appear in the article paragraph containing the direct link. Reinspection cleared the finding. Both sites failed at **Distinct test message identities** when the second observed ID was replaced with the first. Restored runs passed, including after review.
- The [manifest](../manifest.json) records the six ported rules and the identity replacement. [Stories 3, 10, 13 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md), [0010](../../docs/adr/0010-use-better-auth-for-staff-and-members.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply.

## Reproduce

Start at the repository root with Docker, Node, pnpm and Chrome. Use the [reference and workspace commands](G15h-scheduled.md#reproduce) for checkout verification, smoke, frozen install, build, content audit, unit and migration checks. Run the [focused comparison](../../packages/parity/README.md#send-a-test-newsletter-without-publishing) first. The clock fixture enables independent edition counts without triggering publication. For the regression groups, leave `PARITY_TARGET`, `PARITY_WORKER` and `PARITY_SCHEDULE_SQLITE` unset before starting.

```powershell
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts --reporter=verbose
        pnpm parity test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-cards.test.ts test/newsletter-analytics.test.ts test/newsletter-limit.test.ts test/newsletter-rollback.test.ts test/editorial-permissions.test.ts test/scheduling-api.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

Each target passed 26 shared cases across ten files. These comprise one test-send comparison, 17 ordinary and timed delivery cases and eight preview, permissions, rollback, pagination, scheduling and reporting cases. Two additional Worker recovery cases passed and were skipped on Ghost. All 25 content observations agreed. The pinned reference passed smoke and shut down. Frozen install, build, typecheck, lint, formatting, 188 database tests, 127 Worker tests and 195 migration tests passed. Vite warned about large chunks. Inventory covered 10,202 paths in 69 groups. Manifest regeneration was repeatable. The release check retained 37 scenarios, 359 operations, 66 files and 95 proposals. Remediation adds 574 operations and 79 comparison files.

## Adjacent screens

Independent review covered seven fresh pairs under the ignored `packages/parity/test-results/` directory. The API test itself uses captured mail and HTTP responses.

- In `newsletter-preview/{ghost,worker}-email-{desktop-1280,mobile-390}.png`, the Worker lacks the Test control at both widths. The desktop subject treatment, share action and tier controls differ. The visible desktop tier and article content agreed. On the phone the Worker showed only part of the Upgrade button at the lower edge. The selected mobile audience was outside the captures.
- In `newsletter-preview/{ghost,worker}-audience-1280.png`, the list and one-subscriber selection agreed. Ghost showed Publish and email while the Worker showed disabled web publication with newsletter delivery off. The two modes do not establish equivalent placement.
- In `newsletter-delivery/{ghost,worker}-{review,submitting,partial-failure,submitted}-1280.png`, review text, counts and actions were similar. After confirmation, Ghost showed a completion dialog or analytics while the Worker showed a delivery card. Retry was visible for the refusal. Focus and keyboard behavior need separate checks. Keep [G15e and G15f](../gaps.md#g15) open.

## Limits

Only a synthetic nonmember and a public draft were compared. Ghost can [personalize for an existing member](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L507-L541). The Worker keeps the example UUID and empty name for tests. Compare existing members, other address formats, sender policies, more complex audiences, cooldown expiry and the budget shared with automation routes separately.

An additional Ghost probe with a local refusal returned 400 and `BULK_EMAIL_SEND_FAILED` with provider details. The Worker returns a generic error with that code on an explicit refusal and keeps the provider payload private. Exact failure detail remains open under [G08g](../audit/follow-ups.md#g08--newsletters-and-jobs). [Worker unit checks](../../apps/worker/test/delivery.test.ts) cover nonlocal configuration, invalid destinations, redirects, throttling and lost receipts. No real mail, payment, exception or release occurred. Leave [#45](https://github.com/lukonik/ghostflare/issues/45) open.
