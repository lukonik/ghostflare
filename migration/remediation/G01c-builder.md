# Escaped post titles in a grouped Content API query

[Phase 8.5 · #251](https://github.com/lukonik/ghostflare/issues/251) · 29 December 2026 · [G01c](../gaps.md#g01) · Stories 22, 25 and 26 · Requires #39 and #41.

An integration needs to find two posts by title within one tag. Text inside the title includes both kinds of quote, backslashes, a comma, a plus sign and something that looks like a tag condition. The second title ends in a backslash. A third published post has the first title but a different tag.

The [pinned builder](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/nql-string/src/index.ts) escapes both quote characters and leaves backslashes alone. Its grouping function drops an absent condition and brackets each remaining expression. [Content browse](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/posts-public.js) also limits the response to posts. The [previous client check](https://github.com/lukonik/ghostflare/issues/39) used handwritten filters.

## Reproduce

Verify the [pin](../../docs/reference.md) and [workspace](../../docs/workspace.md). Use Node 26.15.0, a local build, disposable publications and no target override. Leave PARITY_GHOST_ROOT unset to use the verified checkout. Only the explicit NQL modes of the [Content client comparison](../../packages/parity/test/content-client.test.ts) load the builder. It runs in the test process. Neither application imports it.

```powershell
Remove-Item Env:PARITY_TARGET, Env:PARITY_GHOST_ROOT -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost', 'worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    pnpm parity test/content-client.test.ts --mode changed-nql --reporter=verbose
    pnpm parity test/content-client.test.ts --mode nql --reporter=verbose
    pnpm parity test/content-client.test.ts --reporter=verbose
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
pnpm --filter @ghostflare/database test test/content-query.test.ts --maxWorkers=1
```

The [larger slug lists](G01c-slug-lists.md) add a third mode for a copied list in reverse order.

## Results

| Request through the unchanged Content client | Ghost 6.85.0 and the local Worker |
| --- | --- |
| Exact first title | Two saved IDs in slug order, including the post with the other tag. No near match, draft or page. |
| Exact second title | Only the saved post with the trailing backslash. |
| Either title, plus the bare tag slug | Two matches. One per page in both slug directions with the expected next and previous page. Every row has just the saved ID, title and slug. |
| Empty title or a quoted tag after the trailing backslash | HTTP 400, BadRequestError, FILTER_SYNTAX and “Error parsing filter”. The client exception retains the response and message. |

The quoted tag case is a limitation of the observed input combination. Quoting the tag changes the result even though the title works by itself. The comparison checks the full error envelope, allowing the generated error ID to vary. The deliberate change removes grouping so the off-tag post also matches. The page total then rises from two to three.

## Local database cost

The [repository check](../../packages/database/test/content-query.test.ts) applies the wire form of the successful grouped query to one projected page, omitting HTML. It records SQL text sizes and binding counts separately from the client result. The five prepared statements measured 676, 258, 840, 992 and 816 UTF-8 bytes, 3,582 bytes in total. The peak was six parameters. The titles and tag were bound values in each statement.

These are local observations for this projection. Larger lists, more joins, deeper nesting, longer ordering expressions, full response sizes and hosted costs remain open under [G01c](../audit/follow-ups.md#g01--post-storage-and-queries).

## Review and limits

Independent review verified the builder path, compared the wire form with the database fixture and checked the byte total. The injected grouping error failed at the pagination assertion on Ghost and the Worker. Both restored runs passed with the original client. No production query change or new exception was required.
