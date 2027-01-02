# Reporter location when a sign-in lookup fails

2 January 2027 · [#386](https://github.com/lukonik/ghostflare/issues/386) · [G02e](../gaps.md#g02) · Requires [#370](G02e-negative-voters.md#separate-report-control), #36 and #33, with #32 through #33

**Ghost kept the session when the lookup failed. Its report contained JSON null. The Worker always returned the string `"{}"` there.** The [original report assertion](../../packages/parity/test/report-details.test.ts#L60-L77) still expects that string.

## Two existing readers

The [sign-in exchange](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-ssr.js#L264-L277) catches a failed lookup. The [member service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/members/members-api/members-api.js#L460-L485) serializes a successful result before updating the member. The [report endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/comment-reports.js) requires moderation access. The [pinned comment tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/comments.test.js) and the [paired comparison](../../packages/parity/test/report-location.test.ts) separate the reporter from the answer author.

Admin created each reader account before that reader exchanged a sign-in link. The reporter shared an address with the Owner but used a different browser session. One report on the other reader’s published answer returned 204. A read-only database query confirmed a single matching report, reporter and published answer. The Owner got one private report. The guest, reporter and answer author each received a private 403 with no checked identifiers. Their public discussions kept the answer and omitted report data. Repeated Owner and storage reads agreed.

| Local condition | Ghost database, report and Admin member | Worker report | Worker Admin member |
| --- | --- | --- | --- |
| Two refused lookups | SQL null, JSON null, JSON null | String `"{}"` | JSON null |
| Two 200 replies with an empty object | Text `{}` in storage and the string `"{}"` in both responses | String `"{}"` | JSON null |

Both API properties were present. The Worker made no location request in either run. Its [report](../../packages/database/src/comments.ts#L159) and [member](../../apps/worker/src/auth/audience.ts#L36) use different constants. The Worker storage check verifies report identity and moderation state. The absence of member location storage follows from the schema and source.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md), Chrome and isolated loopback mail. Leave `PARITY_TARGET` unset. Run the commands separately on fresh disposable Ghost installations with outbound traffic blocked and `PARITY_WORKER` unset. Then run `pnpm build` and repeat with `PARITY_WORKER=1`. Keep logs, identities, messages, credentials and captures private. Use Node 24 or 26, Docker Compose, the cached pinned image, OpenSSL on PATH and free loopback ports 28686–28687. Unset `PARITY_COMMENTS_BUNDLE`. No host or global trust changes are needed.

The [target](../../packages/parity/report-location-target.ts) starts Ghost with networking disabled and relays incoming connections through Docker exec. The [container fixture](../../packages/parity/report-location-fixture.cjs) requires loopback alone, no route and a container-only hosts entry. One run has no listener. The other serves an empty JSON object for the expected local requests only. Only that Ghost process trusts the disposable certificate. The fixture counts events without saving addresses. Chrome blocks external resolution. On the Worker only the local mailbox POST can leave the runtime.

~~~sh
pnpm parity test/report-location.test.ts --mode strict
pnpm parity test/report-location.test.ts --mode changed
pnpm parity test/report-location.test.ts --mode changed-guest
pnpm parity test/report-location.test.ts
~~~

Strict mode reported two Worker differences, the report after refusal and the member after success. Removing the copied field detected absence in both cases. Substituting a guest 200 failed only the refusal check. Restored measured runs passed on both sites.

## Original controls

Use the same sealed transport for the [unchanged report](../../packages/parity/test/report-details.test.ts), [Saved votes](../../packages/parity/test/deep-replies.test.ts) and [negative voter](../../packages/parity/test/staff-dislike-details.test.ts) controls. A private Vitest transform replaced only fixture startup in [member-helpers](../../packages/parity/member-helpers.ts). In the Ghost branch substitute `locationGhost("refused")` for the normal publication, await `start()`, use its origin and mail URL and check `state().lookups` before awaiting `stop()` in cleanup. Repeat the report with `locationGhost("empty")`. Disable the ordinary Ghost launcher. Use the same Chrome resolver restriction and Worker outbound mailbox restriction as the new target. Run one file at a time with a fresh publication, filtering deep replies by `Saved votes`. Keep screenshots private.

With two refusals the original comparison failed at its first report object. Its later denial, dialog and keyboard checks were unreachable on that run. With two successful local responses, the unchanged comparison reached and passed the desktop and phone checks. The Worker passed that control without a lookup. The saved-vote comparison passed in both themes. The [separate staff list control](G02e-negative-voters.md) confirmed the Owner’s list on Ghost and the missing route on the Worker.

Independent visual review found similar report dialog content, position and controls at 1280 × 800 and 390 × 844. The surrounding filters and navigation, including the phone actions, still differed.

Independent review checked fixture isolation, process-local trust, reporter identity, the database queries and the unchanged original assertion. The two projection differences, other lookup results, additional staff roles and the missing Worker voter list remain open. No change to runtime behavior, trust policy or original assertions. No exception.
