# Ordered tag lists in Admin

[Phase 8.5 · #250](https://github.com/lukonik/ghostflare/issues/250) · 29 December 2026 · [G12c](../gaps.md#g12) · Stories 9, 23 and 26 · Requires #20, #21, #39, #41, #57 and #65.

An owner asks for two fields on a list of 101 tags. The response must retain both names and slugs, including on page two. The [earlier listing comparison](G12c.md) covered posts and pages. This comparison exercises the [Admin tag endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/tags.js#L15-L31).

## Reproduce

Verify the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md). Build the Worker and leave loopback port 28250 free. Use a disposable owner session and no external target. The [comparison](../../packages/parity/test/admin-tag-listing.test.ts) creates the 101 names in reverse order and uses their slugs to exclude starter data.

```powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost', 'worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/admin-tag-listing.test.ts --mode changed --reporter=verbose
    pnpm parity test/admin-tag-listing.test.ts test/tags-api.test.ts test/listing-options.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
```

## Expected and observed

The initial Worker at [cc1aa19](https://github.com/lukonik/ghostflare/commit/cc1aa19960a8768893ba8156a0a64803129cc4df) failed 11 assertions on the four projected query pairs and three malformed scalar options. To reproduce, add only the new comparison to a disposable copy of that revision. Keep the later field-shape checks separate when counting the original failures.

| Owner request | Ghost 6.85.0 | Original Worker |
| --- | --- | --- |
| Limit 101, ascending, name and slug | 100 rows then one, in order from 001 to 101 | Same |
| Limit all, descending, uppercase name and spaced slug | Both fields from 101 to 001 | Empty objects |
| Nonnumeric limit, ascending | 100 then one, with a total of 101 and two pages | Default of 15 |
| Limit 101, descending, repeated fields | Name and slug on both pages | Name alone |
| Limit `1x`, page `-1`, order `name!` separately | Three 422 ValidationError responses with field-specific context | 200, 200 and 400 |

The [limit middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/max-limit-cap.ts) caps the limit before [option validation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/validators/input/all.ts). The [serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/api-framework/src/utils/options.ts) trims and folds field names. [Tag browse](../../apps/worker/src/posts/tags.ts) now shares the [page and order checks](../../apps/worker/src/posts/listing.ts) with existing listings. Single-record, write and Content handlers retain their previous paths.

The anonymous request gets 403. Before and after all owner reads, the two full pages include 101 zero post counts and identical records. The altered comparison reports limit 101 on page one and puts the wrong tag on descending page two. Both targets detected both changes.

## Review and limits

Independent review identified a mixed scalar and object that could expose the full projection. The pin rejected all three extra probes with 400 IncorrectUsageError. The object alone (`fields[x]=slug`) required “Params must be a string or array”. Appending that parameter after `fields=name` required “Params must contain only strings”, as did two values at `fields[0]`. The first mixed probe expected the object message. The observed context corrected the comparison. The Worker now rejects these forms before fetching records. The reviewer rechecked the change and the complete readback. Reversed mixed parameters, deeper nesting, booleans, invalid combinations, other filters and wider Admin schemas remain open.
