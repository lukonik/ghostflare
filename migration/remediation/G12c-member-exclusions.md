# Excluding a member status from the Admin directory

[Phase 8.5 · #290](https://github.com/lukonik/ghostflare/issues/290) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 13, 23 and 26 · Requires #20, #21, #31, #32, #38, #39, #41, #57, #224, #266, #275 and #283.

The pinned [Member status field](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/members/member-fields.ts#L100-L109) offers Free, Paid and Complimentary. Its [is not operator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/shared/filters/semantics/scalar.ts#L6-L28) prefixes the value with a minus sign. Compare the [filter matrix](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/members-filter-matrix.test.ts#L66-L105) and the [browse path](G12c-member-listing.md).

The [Admin handler](../../apps/worker/src/auth/audience.ts) previously understood only the negative free status. It now passes the selected status and whether to exclude it to the [member repository](../../packages/database/src/members.ts). The same status comparison applies to both the count and the selected page. Newsletter audience filters remain separate.

## Expected and observed

The [comparison](../../packages/parity/test/admin-member-listing.test.ts) keeps the four readers and forty Owner requests from #283. A and C start free. B and D hold complimentary grants. Only A and B subscribe to the newsletter. The uppercase search matches C and D.

| Filter | Limit | Email ascending | After revoking D |
| --- | ---: | --- | --- |
| status:-paid | 2 | A, B, C, D | A, B, C, D |
| status:-paid with search | 1 | C, D | C, D |
| status:-comped | 1 | A, C | A, C, D |
| status:-comped with search | 1 | C | C, D |

The checks also reverse email order and verify each page, total and link. The [original Worker](https://github.com/lukonik/ghostflare/commit/5c303dbfd0b73e8f47eb476fc0d842a9294779ef) returned 400 for all 32 additional Owner requests. Ghost and the corrected Worker passed all 72 reads. Three guest requests returned 403. Listings left complete profiles and newsletter choices unchanged and sent no invalidations. A changed row and an inflated total in the two new search results failed independently alongside both previous controls. Restoration passed.

The [local D1 test](../../packages/database/test/subscriptions.test.ts) separately gives a synthetic reader both paid and complimentary access. Excluding paid omits that reader until cancellation of the paid subscription. Excluding complimentary includes the reader before cancellation and omits them afterwards. Each query checks the total and every one-row page, including the empty page after the last match. No provider is involved.

## Reproduce

Use the [member listing instructions](G12c-member-listing.md#reproduce) with free ports 28283 and 28284. Expect four deliberate assertion failures per site in changed mode, including the two from #283. Retain the two targets, restored listing, newsletter counts and directory, roles, member and tier checks and the full database run. For the initial 400 responses, run the extended parity test alone over the original build in a disposable checkout. Run the database comparison on the corrected revision.

~~~powershell
pnpm --filter @ghostflare/database test test/subscriptions.test.ts --maxWorkers=1
~~~

## Review and limits

Independent review checked the allowed status values, membership precedence, search intersection, count predicate and separation from newsletter selection. Real paid profiles on Ghost, other roles, larger lists, additional filters and the Admin interface remain separate.
