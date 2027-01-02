# Recommendation clicks by guest and member

2 January 2027 · [#381](https://github.com/lukonik/ghostflare/issues/381) · [G17e](../gaps.md#g17) · Requires #19, #40, #31 and #56

[The clicked endpoint now records both kinds of event](G17e-record-clicks.md). The results below describe the Worker before #390. Use the [current checks](G17e-record-clicks.md#reproduce) for reproduction.

**The directory worked on both sites. Only Ghost recorded the clicks.** An empty 404 on the Worker leaves the permission and attribution rules untested there.

The [members route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js) calls the [public endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/recommendations-public.js). The [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/recommendation-controller.ts) passes an optional member ID. The [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/recommendation-service.ts) checks that the recommendation exists before storing the click. The [pinned test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/recommendations.test.js) checks click and subscription effects. The [Worker members handler](../../apps/worker/src/members/index.ts) has no clicked route. Its [event tables](../../packages/database/migrations/0027_content_recommendations.sql) use the member profile as the foreign key.

## Two clicks on one entry

The [comparison](../../packages/parity/test/recommendation-clicks.test.ts) read both synthetic entries through the public directory. The guest had no account or session. An independent browser verified a free member and signed identity. Only the first recommendation received a POST to `/members/api/recommendations/{id}/clicked/` from each context. Both responses on each site had zero bytes and no Location.

| After | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Setup | No clicks or subscriptions | Same |
| Guest POST | 204 and one click with a null member | 404 and zero clicks |
| Member POST | 204 and two clicks, one anonymous and one for the verified reader | 404 and zero clicks |

Each storage check compared the total with counts restricted to the first recommendation and the expected identities. The signed-in reader’s UUID selected the local member row. These counts account for every click. The second entry and subscription counts stayed at zero. No recommendation destination was visited.

## Reproduce

Use [local fixtures](../../packages/parity/README.md), Chrome, a loopback mailbox and isolated Ghost networking with no default route. Reserve ports 28351–28352, 2652 and 2372–2373. Unset `PARITY_TARGET` and `PARITY_WORKER`. Run each command on Ghost first, build with `pnpm build` and repeat with `PARITY_WORKER=1` on disposable local D1.

~~~sh
pnpm parity test/recommendation-clicks.test.ts --mode strict
pnpm parity test/recommendation-clicks.test.ts --mode changed-reader
pnpm parity test/recommendation-clicks.test.ts --mode changed-count
pnpm parity test/recommendation-clicks.test.ts
pnpm parity test/content-recommendations.test.ts
pnpm parity test/member.test.ts
~~~

## Review and limits

Independent review checked both session contexts and all count constraints. The integrated check labels the two database failures independently and avoids printing the fixture command on failure. The strict Worker result records both HTTP differences and both missing event deltas. The changed member count and changed total each failed at the second snapshot. The restored run checks the measured outcomes. The directory and same-address member controls passed.

Missing IDs, subscription requests, repeated clicks, attribution after sign-out and outbound navigation remain separate. No runtime change or exception.
