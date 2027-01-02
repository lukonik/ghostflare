# Record recommendation clicks

2 January 2027 · [#390](https://github.com/lukonik/ghostflare/issues/390) · [G17e](../gaps.md#g17) · Requires #381, #31 and #40

A guest and a signed-in reader can now record a click without opening the recommendation. Both local sites recorded two anonymous clicks and two clicks for the reader. Neither recorded a subscription.

## Source and implementation

The pinned [members route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js) loads an optional member session. The [public endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/recommendations-public.js) validates the ID. The [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/recommendation-controller.ts) takes identity from the member context. The [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/recommendation-service.ts) reads the recommendation before writing a click. The [API test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members/recommendations.test.js) checks attribution and subscription counts.

The [Worker route](../../apps/worker/src/members/index.ts) accepts `POST /members/api/recommendations/{id}/clicked/`. Its [handler](../../apps/worker/src/members/recommendation-clicks.ts) keeps the local origin check and reads only the verified member session. The [repository](../../packages/database/src/recommendations.ts) validates the entry with the directory rules and requires its ID at insertion. The insert rechecks the session ID, member UUID and expiry to resolve the profile. Without a matching active session the event is anonymous. The [existing tables](../../packages/database/migrations/0027_content_recommendations.sql) suffice.

## What changed

Before editing, the [original comparison](G17e-recommendation-clicks.md) reproduced two Worker 404s and two missing event totals. Ghost accepted both. Extending the Ghost probe also distinguished a malformed ID from an absent entry. The final [paired test](../../packages/parity/test/recommendation-clicks.test.ts) requires the following sequence on both sites.

| Request | Status | Anonymous clicks | Reader clicks |
| --- | --- | --- | --- |
| Guest | 204 | 1 | 0 |
| Signed-in reader | 204 | 1 | 1 |
| Unknown 24-hex ID | 404 | 1 | 1 |
| Malformed ID | 422 | 1 | 1 |
| Reader naming another member | 204 | 1 | 2 |
| Signed out, same fields | 204 | 2 | 2 |

Each success had an empty body and no redirect. The errors matched in type, message and context. The second recommendation, public directory and subscription counts stayed unchanged. A copied reader UUID and a separately inflated total each failed only the reader snapshot. Restored runs and the directory and member controls passed. [Local database tests](../../packages/database/test/recommendation-clicks.test.ts) also checked mismatched, expired and removed sessions and unusable recommendations.

## Reproduce

Use fresh disposable publications with local mail and blocked outbound traffic. Leave `PARITY_TARGET` unset. Run against the sealed Ghost pin first. Build with `pnpm build` and repeat with `PARITY_WORKER=1` for the local Worker. The two changed modes must fail separately.

```sh
pnpm parity test/recommendation-clicks.test.ts --mode strict
pnpm parity test/recommendation-clicks.test.ts --mode changed-reader
pnpm parity test/recommendation-clicks.test.ts --mode changed-count
pnpm parity test/recommendation-clicks.test.ts
pnpm parity test/content-recommendations.test.ts
pnpm parity test/member.test.ts
pnpm --filter @ghostflare/database test test/recommendation-clicks.test.ts test/recommendations.test.ts test/members.test.ts
```

Independent review checked the request boundary, nullable attribution, insert conditions and absence of outbound requests or subscription writes. The [manifest](../manifest.json) and [audit](../audit/remediation.mjs) trace four operations. The existing comparison remains assigned to #381. Cross-origin requests, encoded IDs, changes between validation and insertion, live expiry races, subscription actions and hosted behavior remain open. No visual or navigation claim.
