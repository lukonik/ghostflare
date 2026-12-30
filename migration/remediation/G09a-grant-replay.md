# An unrelated complimentary grant during subscription replay

[Phase 8.5 · #321](https://github.com/lukonik/ghostflare/issues/321) · 29 December 2026 · [G09a](../gaps.md#g09) · Stories 12, 17, 18 and 26 · Requires #33 and its prerequisite #32.

**Harbor survived an incomplete subscription on Channel.** Both publications removed Harbor on activation. Replaying an earlier event restored neither the grant nor paid access.

## Comparison

The [member repository](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/repositories/member-repository.js) distinguishes incomplete subscriptions from conversions. The [projection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/services/member-bread-service.js#L126-L145) hides incomplete records and represents a publication grant as a subscription. The [Worker handler](../../apps/worker/src/members/stripe.ts) reads current provider state before applying the [database update](../../packages/database/src/subscriptions.ts).

The [local comparison](../../packages/parity/test/billing-access.test.ts) uses a separate publication from the original same-product case. One signed-in reader and two raw Source articles remain fixed throughout. An anonymous reader receives only previews immediately before and after each subscriber read.

| State on Ghost 6.85.0 and Worker | Admin tier and status | Subscription in both APIs | Paid text | Harbor text |
| --- | --- | --- | --- | --- |
| Before grant | None, free | None | Hidden | Hidden |
| Harbor granted | Harbor, comped | One annual zero-price grant | Visible | Visible |
| Channel incomplete and repeated | Harbor, comped | Same grant | Visible | Visible |
| Channel active and stale incomplete replay | Channel, paid | One active monthly Channel subscription | Visible | Hidden |
| Channel canceled and stale active replay | None, free | One canceled Channel record | Hidden | Hidden |

The grant had empty provider identifiers and no period end. The active record had the Channel price and expected renewal date. The canceled history row conveyed no current access. Admin exposed the exact active tier list. The member account identified the tier through the subscription. Each read checked the same identity and exact row count.

The local fake changed only for the three real transitions. Six signed webhook deliveries returned empty 200 responses. Each replay reused the original event body with a fresh signature. Six independent reads of the fake matched the latest stored state. Those reads do not establish how often the server contacted the fake.

## Reproduce

Use the [local reference](../../docs/reference.md) and [frozen workspace](../../docs/workspace.md). Use only the fixture's loopback provider and local mailbox with synthetic credentials. Leave ports 28621–28623 and 2490–2491 free. Keep identifiers, signatures, bodies and logs private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    if ($site -eq 'worker') { pnpm build }
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/billing-access.test.ts
    foreach ($mode in 'changed-grant','changed-activation','changed-replay') {
      pnpm parity test/billing-access.test.ts --mode $mode -t 'A Harbor grant'
    }
    pnpm parity test/billing-access.test.ts test/tier-access.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/database test test/subscriptions.test.ts test/tiers.test.ts
~~~

## Review and limits

Independent review checked distinct products, replay bodies, current provider state and the raw access checks. Removing the copied Harbor tier during incomplete status, inserting Harbor text at activation and inserting paid text after the final replay each failed just its intended assertion on both targets. Both billing scenarios, tier access and the adjacent subscription and tier database controls passed after restoration.

No runtime change, live payment or exception. Expiry, price ties, other legacy grants, provider changes and cancellation policy remain separate.
