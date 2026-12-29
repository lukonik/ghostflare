# Admin browse response fixtures

[Phase 8.5 · #252](https://github.com/lukonik/ghostflare/issues/252) · 29 December 2026 · [G18c](../gaps.md#g18) · Stories 25 and 26 · Requires #7, #17 and #249.

The [Admin acceptance helpers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/test-utils/acceptance/index.ts#L144) expose `browseResponse`. It wraps an already selected set of rows under the requested key. This [host helper](../../packages/parity/host/browse-response.ts) translates the pin’s [slice and pagination logic](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/src/envelopes.ts#L26-L48). The [tests](../../packages/parity/host/test/envelopes.test.ts) cover all three cases in [envelopes.test.ts](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/testing/test-data/test/envelopes.test.ts) with synthetic rows. Three additional cases exercise empty and out-of-range inputs.

## Reproduce

The three-file count below applies at [db9bcd7](https://github.com/lukonik/ghostflare/commit/db9bcd77749ffcbcb6083d30331b985463ab6b41). The later [active-theme comparison](G18c-active-theme.md) adds seven cases and a fourth host file.

Use the [verified checkout](../../docs/reference.md), Node 26.15.0 and [frozen dependencies](../../docs/workspace.md). Compare the complete results from the two local TypeScript modules, then run each command separately from the root. The changed modes each fail once.

```powershell
@'
import assert from "node:assert/strict";
import {browseResponse as pin} from "./upstream/ghost/packages/testing/test-data/src/envelopes.ts";
import {browseResponse as local} from "./packages/parity/host/browse-response.ts";
const members = Array.from({length: 25}, (_, n) => ({n}));
for (const [key, rows, options] of [
  ["tags", [{name:"A"},{name:"B"}], {limit:100}],
  ["members", members, {page:2,limit:10}],
  ["members", members, {limit:"all"}],
  ["members", [], {}],
  ["members", members, {page:4,limit:10}],
  ["members", members, {page:2,limit:"all"}]
]) {
  const expected = pin(key, structuredClone(rows), options);
  assert.deepStrictEqual(local(key, structuredClone(rows), options), expected);
}
'@ | node --input-type=module
pnpm --filter @ghostflare/parity exec vitest list --config host/vitest.config.ts
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode changed-next
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts --mode changed
pnpm --filter @ghostflare/parity exec vitest run --config host/vitest.config.ts
```

## Expected and observed

The pin and local responses matched exactly. Member numbers begin at zero.

| Rows | Page | Limit | Pages | Total | Next | Previous |
| --- | --- | --- | --- | --- | --- | --- |
| Tags A and B | 1 | 100 | 1 | 2 | null | null |
| Members 10–19 | 2 | 10 | 3 | 25 | 3 | 1 |
| Members 0–24 | 1 | all | 1 | 25 | null | null |
| No members, defaults | 1 | 15 | 1 | 0 | null | null |
| No members, beyond the end | 4 | 10 | 3 | 25 | null | 3 |
| Members 0–24 | 2 | all | 1 | 25 | null | 1 |

The copied next link changed from 3 to 2. Only `meta.pagination.next` failed, with the original still at 3. The earlier mode failed only at `settings.title`. Both runs passed the other 23 tests. All 24 passed after restoration. Repeating the [worker limit probe](G18c-admin-fixtures.md#reproduce) found boot, envelopes and workers in the host project for all four configurations. The resolved limits remained 4, 2, 1 and 2.

Independent review checked the pin, full responses, mutation isolation and separate discovery. The publication suite stays serial. This translates the envelope fixture suite only. Keep resource selection, filters, query parsing, live API pagination, active themes and other builders separate.
