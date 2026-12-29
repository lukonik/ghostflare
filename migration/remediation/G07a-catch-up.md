# Late web publication and replay

[Phase 8.5 · #259](https://github.com/lukonik/ghostflare/issues/259) · 29 December 2026 · [G07a](../gaps.md#g07) · Stories 11, 24 and 26 · Requires #23 and #42.

The [scheduled publish service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/posts/post-scheduling.js) rechecks saved state when a callback arrives. [Event listeners](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/webhooks/listen.js) include post.published. The [Worker](../../apps/worker/src/worker.ts) calls [publishDue](../../packages/database/src/index.ts) for the injected tick. [Delivery](../../apps/worker/src/webhooks/delivery.ts) receives the previous and current versions for each updated post.

## Reproduce

Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Keep ports 28559–28560, 2392–2394, 2396, 2377 and 2538 free. Use the [disposable comparison](../../packages/parity/test/scheduled-webhooks.test.ts) with its own loopback receiver and synthetic owner. Only the new visit opts into the [webhook fixture clock](../../packages/parity/webhook-ghost-target.ts). Do not use an external target. Keep credentials and payloads private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
pnpm build
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/scheduled-webhooks.test.ts --mode changed
    pnpm parity test/scheduled-webhooks.test.ts test/publication-webhooks.test.ts
    pnpm parity test/scheduling-api.test.ts test/scheduling-admin.test.ts test/withdrawal.test.ts test/webhook-permissions.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Expected and observed

Choose the next whole minute plus 20 minutes. Schedule thirteen web posts for that time. Before the edit, advance only the Ghost clock to 15 minutes before the slot so the saved version changes. A call with zero copies leaves the [Worker clock](../../packages/parity/worker-target.ts) alone. The edit uses wall time there, with injected times applying only to actual Cron invocations. Move the last post half an hour later with a revised title. Its edit must change the saved version. Keep the original callback for the stale job on Ghost. An invocation delivers callbacks for that slot on Ghost and scans due rows on the Worker.

| Injected time | Published posts and cumulative receipts on each target |
| --- | --- |
| One minute before the first slot | Zero. All thirteen are scheduled in Admin. Direct and Content reads return 404. |
| First slot plus nine minutes | Twelve. The revised post remains private. |
| Replay | Twelve, with no new version or receipt. |
| Later slot plus nine minutes | Thirteen. Only the moved post is new. The old title never appears in the published response. |
| Replay | Thirteen, again without a new version or receipt. |

Each public URL and Content item contains the matching title and marker. The saved publication date remains the chosen slot. The updated time is nine minutes later. Email and newsletter stay null. Each receipt matches one distinct live ID, the chosen time and URL, and the previous scheduled version. The receiver returns 204. Compare the complete set without imposing order. Poll for up to ten seconds, then check again after 1.1 seconds of quiet. Altering the first twelve-receipt count to thirteen fails on both sites.

## Review and limits

Independent review requested checking the public update time against Admin after every invocation and checking that unique article text stays private before publication. The restored comparison checks both. Only Ghost receives individual callbacks. The fixture uses zero callbacks at the early observation, then delivers all thirteen original jobs including the stale job and later the one replacement. It uses force when late. The Worker gets one early tick and one tick per later invocation or replay.

Use --reporter=verbose --silent=false to see wall-clock offsets from the trigger at the local receiver. In the author’s retained run, the first twelve receipts arrived after 326–713 ms on Ghost and 14–105 ms on the Worker. The later receipt arrived after 225 ms and 10 ms respectively. Those observations include fixture overhead and set no latency target.

The simulated clock and quiet interval cannot establish real timer sweeps, long-term uniqueness or behavior under an outage. Keep overlap, key changes, callback policy, larger backlogs, newsletter delivery, hosted execution and [the scheduling screen decision](https://github.com/lukonik/ghostflare/issues/248) separate. No production change or exception.
