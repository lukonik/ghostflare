# G15h · Changing subscription access during newsletter delivery

26 December 2026 · [#114](https://github.com/lukonik/ghostflare/issues/114) · [Earlier direct sends](G15h-delivery.md) · [Open work](../gaps.md#g15)

**Saving Nobody left the current edition running.** On Ghost 6.85.0 and the [Worker at 4e0865f](https://github.com/lukonik/ghostflare/commit/4e0865ffc7fd44cca47a090a8b47d29d7bf9ab5e), the Owner could retry a refusal with Nobody still saved. The receiver saw one new request for the refused address. Each selected reader had exactly one acceptance per edition. No product change was needed.

## Expected and observed

The [earlier comparison](G15h-delivery.md) set Nobody before publication. The [new case](../../packages/parity/test/newsletter-delivery.test.ts) changes it **after** one submission succeeds and while a second request is waiting for the provider. The pinned submission and retry paths check the edition and batch state independently of signup access. We expected the article to remain public, the same edition to finish and the retry to skip the accepted address.

On each disposable site the Owner published two different drafts through the Admin API. Each request specified the second newsletter and `email_segment=all`. A free reader and a complimentary reader subscribed to it. A free reader on the default newsletter and an unsubscribed reader served as controls. Before the second publication the Owner restored Public. The [loopback receiver](../../packages/parity/staff-mail.ts) held both addresses and accepted the first arrival, leaving the other waiting. The request count below includes waiting requests.

| Step | Ghost 6.85.0 | Worker | Cumulative requests per site |
| --- | --- | --- | --- |
| Publish first edition under Public | 200, submitting 1 of 2 while held | 200, submitting 1 of 2 while held | 2 |
| Save Nobody, read back before release | 200, submitting 1 of 2 | 200, submitting 1 of 2 | 2 |
| Accept the held request | Submitted 2 of 2 | Submitted 2 of 2 | 2 |
| Publish second edition under Public and save Nobody while held | Both writes returned 200, submitting 1 of 2 before and after the change | Both writes returned 200, submitting 1 of 2 before and after the change | 4 |
| Refuse the held request with HTTP 400 | Failed during submission, retryable, 1 of 2 | Failed during submission, retryable, 1 of 2 | 4 |
| Owner retries under Nobody and the receiver holds the new request | 200 pending, then submitting 1 of 2 | 200 pending, then submitting 1 of 2 | 5 |
| Accept the retry | Submitted 2 of 2 | Submitted 2 of 2 | 5 |

Fresh Admin reads confirmed `members_signup_access`, the corresponding `members_enabled` flag and each member’s status and exact subscriptions. The two posts had distinct email IDs. Each reread identified the original post, title, newsletter, email ID, subject, count and current state. The sending status reported no time estimate while held or failed and zero seconds on completion. Anonymous GETs to the article under test returned 200 with its unique paragraph. Each submission included that paragraph in HTML and plaintext.

The receiver counted five raw provider requests and five parsed outcomes per site. Neither control address appeared. The test compares the cumulative sequence of subjects, addresses and outcomes, including the refusal. It checks waiting addresses separately until their responses are released. Each site uses its own IDs and origin. [Ghost](../../packages/parity/staff-ghost-target.ts) uses a batch size of one and the local Mailgun fixture. The Worker uses its local queue. No real mail or payment service participated.

## Sources

[Stories 11, 13, 17 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) apply. The [manifest](../manifest.json) records four operations in the Ghost group.

- [PostEmailHandler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-email-handler.js#L33-L93) resolves the requested list and filter. The Worker uses [publicationEmail](../../apps/worker/src/posts/newsletter.ts) and [queueNewsletter](../../packages/database/src/newsletters.ts).
- [BatchSendingService](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/batch-sending-service.js#L1528-L1596) locks pending or failed batches and skips submitted batches. The [upstream test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/email-service/batch-sending-service.test.js#L1282-L1303) checks duplicate prevention. The Worker [claims and finishes each recipient](../../apps/worker/src/posts/delivery.ts).
- [EmailService.retryEmail](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L398-L436) claims the failed email as pending. The [Admin retry test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/post-email-segments.test.ts#L411-L423) checks a 200 response and intended recipients after a different configuration change. The Worker [retry transaction](../../packages/database/src/newsletters.ts) resets eligible failed recipients.
- [SendingStatusService](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/sending-status-service.ts#L22-L52) reads the edition and its batches. The [Worker status endpoint](../../apps/worker/src/posts/newsletter.ts) reads stored recipient totals.

## Reproduce

Use [reference setup](../../docs/reference.md), [workspace prerequisites](../../docs/workspace.md), Docker and Chrome. Keep ports 37460 and 37461 free for the focused Ghost comparison. Start at the repository root with `PARITY_TARGET` and `PARITY_WORKER` unset. The changed runs should fail at **Only the refused recipient is retried**. They append a second acceptance for the already successful address in memory after the retry. Both targets detected it and passed the restored comparison.

```powershell
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
try { node reference/smoke.mjs } finally { docker compose -f reference/compose.yaml down }
pnpm install --frozen-lockfile
pnpm build
try {
    foreach ($target in 0, 1) {
        $env:PARITY_WORKER = "$target"
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner saves Nobody' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner saves Nobody' --reporter=verbose --mode changed
        pnpm parity test/newsletter-delivery.test.ts -t 'Owner saves Nobody' --reporter=verbose
        pnpm parity test/newsletter-delivery.test.ts --reporter=verbose
        pnpm parity test/newsletter-analytics.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-rollback.test.ts test/newsletter-limit.test.ts test/subscription-policy.test.ts test/subscription-controls-api.test.ts --reporter=verbose
    }
} finally {
    Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
node migration/audit/content.mjs
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/database test --maxWorkers=1
$previousCache = $env:NODE_COMPILE_CACHE
$previousWorkers = $env:VITEST_MAX_WORKERS
try {
    $env:NODE_COMPILE_CACHE = Join-Path $env:TEMP ("ghostflare-" + [guid]::NewGuid())
    $env:VITEST_MAX_WORKERS = "3"
    foreach ($run in 1, 2) {
        @'
import {preview} from "vite";
import assert from "node:assert/strict";
const server = await preview({preview: {host: "127.0.0.1", port: 0}});
try {
    const origin = "http://127.0.0.1:" + server.httpServer.address().port;
    const home = await fetch(origin);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-type"), /text\/html/);
    assert.ok((await home.text()).includes("<h1>Ghostflare Worker is running</h1>"));
    const setup = await fetch(origin + "/ghost/api/admin/authentication/setup/");
    assert.equal(setup.status, 503);
    assert.equal(await setup.text(), "Admin is not configured");
} finally {
    await server.close();
}
'@ | pnpm --filter @ghostflare/worker exec node --input-type=module
    }
    pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=3 --reporter=verbose
    pnpm --filter @ghostflare/worker test
} finally {
    $env:NODE_COMPILE_CACHE = $previousCache
    $env:VITEST_MAX_WORKERS = $previousWorkers
}
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node migration/audit/check.mjs --release
```

The seven adjacent files passed ten shared cases on each site. The delivery file passed six shared cases and skipped two Worker-only cases on Ghost. All eight passed on the Worker. The separate direct publication, retry and republication checks remain in place. All 25 content observations agreed. The reference smoke check and shutdown, frozen install, build, typecheck, lint and formatting passed. Vite warned about large chunks.

All 184 database tests passed. The unconfigured Worker preview exceeded five seconds during concurrent checks, on standalone and serial retries and on an isolated run. A timed preview returned the expected homepage and Admin setup refusal, closing after 5.88 seconds. With a temporary Node compile cache the second probe closed after 4.88 seconds. An isolated test still timed out, as did the default parallel build and test run. With the warmed cache and three test workers, both the direct suite and the rebuild with tests passed all 126 cases. The verbose run measured 4.817 seconds for the preview. The time limit and assertions stayed unchanged. Startup remains sensitive to local timing.

The 189 migration checks, inventory and manifest verification passed. Repeating manifest generation preserved the result. The release audit retained the original 37 scenarios, 359 operations, 66 comparison files and 95 proposals. Remediation now accounts for 541 additional operations and 78 additional files.

## Review and limits

Independent code review found that the original test assumed the free recipient went first. The revised receiver controls allow either reader to arrive first. The reviewer also identified a possible false pass if a redirect led to a listing with the test paragraph. The public article checks now disallow redirects. Reinspection cleared both findings. Independent evidence review confirmed the totals and prompted dated links from the [earlier delivery](G15h-delivery.md) and [settings](G15h-controls.md) reports.

The new comparison uses HTTP. Two independent visual reviewers inspected 47 fresh pairs in the ignored `packages/parity/test-results/` directory. The 20 editor and 16 republication pairs showed no new material differences at 1280 × 800 or 390 × 844. Ghost still offers Email only, and the Worker’s spacing and typography differ slightly. The other four delivery, three preview and four analytics pairs still show [G15e and G15f differences](../gaps.md#g15). The audience screenshots use different publication modes. The Worker lacks Ghost’s Test and sharing controls in preview and clips the mobile upgrade button. The partial failure screens both show one of two and offer retry, but Ghost opens analytics and the Worker stays in the publication flow. The displayed analytics values agree where compared. Listing metrics and report controls still differ.

This evidence covers immediate publication, a definite refusal and an Owner retry with the article still published. Scheduled sends, complex filters, changes to the actual subscriptions during submission, ambiguous provider outcomes under Nobody and delivery beyond local acceptance remain separate. No exception was approved.

**27 December 2026 follow-up.** [#115](G15h-scheduled.md) covers scheduled public articles with one selected newsletter under Public and Nobody. Cancellation, restarts and other [G08f cases](../gaps.md#g08) remain open.

**27 December 2026 follow-up.** [#117](G08f-deadline.md) covers a later deadline without cancellation and an Owner retry after one of two scheduled submissions failed under Public and Nobody.
