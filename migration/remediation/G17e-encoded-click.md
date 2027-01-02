# Encoded click IDs

2 January 2027 · [#409](https://github.com/lukonik/ghostflare/issues/409) · [G17e](../gaps.md#g17) · Requires #390 and #381

**Ghost recorded four clicks. The Worker recorded two.** Replacing the final digit 1 with `%31` preserved the ID on Ghost and caused a 422 on the Worker. Both sites kept the untouched recommendation and the directory unchanged. There were no subscription events.

## Request and storage

The [members route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/members/app.js#L188-L190) loads the session. The [API framework](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/http.ts#L129) receives the route parameters and [checks the ID](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/validators/input/all.ts#L27). The [endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/recommendations-public.js) selects 204 and the [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/recommendations/service/recommendation-service.ts) records the recommendation. The [Worker router](../../apps/worker/src/members/index.ts) passes the encoded path segment to the [click handler](../../apps/worker/src/members/recommendation-clicks.ts), which checks the origin before validating its raw 24 hexadecimal characters.

The [comparison](../../packages/parity/test/recommendation-click-path.test.ts) made four same-origin POSTs with redirects disabled, checking the exact response URL each time. A guest and a verified reader used separate local contexts. Each row gives cumulative anonymous and member counts for the same ID, checked independently in storage.

| Input | Ghost status and counts | Worker status and counts |
| --- | --- | --- |
| Guest, literal | 204 · 1 and 0 | 204 · 1 and 0 |
| Guest, encoded | 204 · 2 and 0 | 422 · 1 and 0 |
| Reader, literal | 204 · 2 and 1 | 204 · 1 and 1 |
| Reader, encoded | 204 · 2 and 2 | 422 · 1 and 1 |

Success had no body. No response redirected. Ghost returned `no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0`. The Worker omitted the last three directives on success. Its 422 used the full header and returned ValidationError with message `Validation (matches) failed for id` and context `undefined.id`.

## Reproduce

Reserve 28351–28352, 2652 and 2372–2373. Use [local fixtures](../../packages/parity/README.md) with loopback mail and inert destinations. Start on sealed Ghost with target variables unset. Give every command a fresh site, build with `pnpm build`, then repeat with `PARITY_WORKER=1`. Never replay an accepted or uncertain request.

~~~sh
pnpm parity test/recommendation-click-path.test.ts --mode strict
pnpm parity test/recommendation-click-path.test.ts --mode changed-status
pnpm parity test/recommendation-click-path.test.ts --mode changed-count
pnpm parity test/recommendation-click-path.test.ts
pnpm parity test/recommendation-clicks.test.ts
pnpm parity test/content-recommendations.test.ts
pnpm parity test/member.test.ts
~~~

## Review and limits

Strict Worker mode reports four response differences and three cumulative count differences. Ordinary mode verifies the observed counts and both refusals. One change substitutes a copied final status of 205. Another increments only the total in the final storage check. On both sites each change failed only its intended final check. Independent review confirmed the exact encoded path, verified identity, peer and subscription exclusions and absence of redirects or replays.

An earlier Ghost [canonical control](G17e-record-clicks.md) failed at its Reader event check for an unknown reason. A separate comparison on a fresh publication passed. A different run of this new test encountered a SQLite lock at the first guest check. The fixture now gives each Ghost SQL connection a five-second busy timeout. This does not explain the earlier failure. No runtime code changed. Other encodings, cross-origin requests, subscriptions and live session races remain open.
