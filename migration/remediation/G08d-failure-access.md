# G08d · Who can see a newsletter failure

30 December 2026 · [#348](https://github.com/lukonik/ghostflare/issues/348) · Requires [#342](G08d-temporary-failure.md) and #18 · [G08](../gaps.md#g08)

**Only the Ghost Owner and Editor saw the temporary failure.** The Worker returned eight empty 404s for signed-in requests. Those responses leave staff permissions untested on the Worker.

## One subscriber, two editions

Ghost’s [browseFailures](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/emails.js) checks browse permission and passes the edition ID to the query. The [output mapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/email-failures.ts) can include the recipient address. The [comparison](../../packages/parity/test/newsletter-failure-access.test.ts) adapts the [edition and include tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/emails.test.js) to two publications with isolated local receivers.

Each edition had one accepted attempt to the same synthetic address. The two distinct message identifiers matched the respective editions. Only the first had a temporary 450 event. Ghost processed one event. The [Worker adapter](../../apps/worker/src/analytics/newsletters.ts) rejected the enriched event with 400 and accepted the reduced fields with 204. Neither response proves diagnostic storage. On both sites both editions stayed submitted with one sent, zero failed and zero delivered before and after ingestion.

| Caller in request order | Ghost 6.85.0, first edition | Ghost, second edition | Worker, both editions |
| --- | --- | --- | --- |
| Owner | 200, one failure | 200, empty list | 404 |
| Author | 403 | 403 | 404 |
| Same staff member promoted to Editor | 200, one failure | 200, empty list | 404 |
| Guest | 403 | 403 | 403 |
| Owner again | 200, one failure | 200, empty list | 404 |

The profile read checked identity and role before each pair. Each allowed first-edition record matched the event, timestamp, severity, code, message and included address. Every denial returned a single NoPermissionError. No denial or second-edition read disclosed the diagnostic or address. The Ghost responses and both Worker guest denials used JSON with private, no-store caching. The [Worker dispatcher](../../apps/worker/src/auth/index.ts) lacks this detail route. The eight staff responses had no body, content type or cache directive.

## Reproduce

Use the [workspace](../../docs/workspace.md), Chrome and [disposable reference](../../docs/reference.md) with ports 28274–28275, 28547–28548 and 2510–2512 free. Isolate Ghost on a network without a default route, expose only loopback forwards, disable container logging and keep the mailbox and local provider on its private network. Allow the fixture’s local analytics poll. Never forward captured requests or retry accepted recipients. Leave PARITY_TARGET and PARITY_WORKER unset, run on Ghost, build with `pnpm build`, then repeat with PARITY_WORKER set to 1.

~~~sh
pnpm parity test/newsletter-failure-access.test.ts --mode strict
pnpm parity test/newsletter-failure-access.test.ts --mode changed
pnpm parity test/newsletter-failure-access.test.ts --mode changed-guest
pnpm parity test/newsletter-failure-access.test.ts
pnpm parity test/newsletter-temporary-failure.test.ts test/newsletter-roles.test.ts
~~~

Strict mode requires the Ghost results. Ordinary mode checks the exact Worker omissions. Adding a copied failure to the Editor’s second edition and separately changing the first guest status each failed only the intended comparison on both targets. Independent review checked edition association, role changes, anonymous isolation and the limits of the 204. Storage, staff authorization on the missing route, permanent failures, suppression and provider policy remain open. No runtime change or exception.
