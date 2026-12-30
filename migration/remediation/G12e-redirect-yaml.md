# Redirect uploads, capture groups and rollback

**Update, 30 December 2026.** [Temporary same-site redirects](G12e-temporary-redirects.md) now pass the upload, download, rollback and restart checks. Use the new reproduction steps for the current Worker. The results below describe the original comparison.

[Phase 8.5 · #310](https://github.com/lukonik/ghostflare/issues/310) · 29 December 2026 · [G12e](../gaps.md#g12) · Stories 15, 16, 23 and 26 · Requires #27 and #29.

**Ghost kept the last valid rule through a malformed upload and restart. The Worker lacks the Owner upload and download handlers.** The Worker’s slash redirect is independent of the uploaded rule.

## Source and observations

The [pinned endpoints](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/redirects.js#L27-L40) serialize the stored rules and parse YAML before replacement. The [service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/custom-redirects/redirects-service.ts) loads them again on activation. The [redirect manager](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/shared/dynamic-redirect-manager.js#L67-L94) substitutes the capture. The [Worker Admin dispatcher](../../apps/worker/src/worker.ts) checks access but has no matching operation. Its [public route](../../apps/worker/src/posts/public.ts) adds a trailing slash.

The [comparison](../../packages/parity/test/redirect-yaml.test.ts) adapts the [Admin redirect tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/redirects.test.js) to a new Owner and separate guest. It sends a multipart file with a comment and a temporary capture rule. All redirect observations disable automatic following.

| Request | Ghost 6.85.0 | Original Worker |
| --- | --- | --- |
| Guest download and attempted replacement | 403 each | 403 each |
| Owner valid upload | 200 with an empty object | 404 |
| Owner download | 200 YAML attachment named redirects.yaml | 404 |
| Guest GET `/old/blue` | 302 to `/archive/blue/` | 301 to `/old/blue/` |
| Owner upload with an unterminated sequence | 400 BadRequestError beginning “Could not parse YAML” | 404 |
| Guest homepage and `/old/blue2/` | 200 and 404 | 200 and 404 |

Repeat the downloads, capture and unrelated paths after the valid submission, the denied guest replacement, the malformed Owner submission and the restart with the Owner session restored. All four Ghost attachments have exactly 37 bytes, including the final LF. The original comment is absent. The first nonmatch probe omitted the trailing slash and reached normal canonicalization, so the control uses the slash form.

~~~yaml
302:
  ^/old/([a-z]+)$: /archive/$1/
~~~

On the Worker, the missing endpoints prevent a successful upload, byte comparison, custom capture, parser error, rollback or configured persistence check. Reopening verifies only the same missing endpoints and unrelated route behavior.

## Reproduce

Use the [local reference](../../docs/reference.md) and [frozen workspace](../../docs/workspace.md). Keep ports 28640, 2470, 2471 and 2638 free. Use disposable storage and keep raw responses, session state and logs private.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    $test = 'test/redirect-yaml.test.ts'
    if ($site -eq 'worker') {
      pnpm build
      pnpm parity $test --mode strict
    }
    pnpm parity $test --mode changed
    pnpm parity $test --mode changed-download
    pnpm parity $test
    pnpm parity test/content-protocol.test.ts test/archive-pages.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

The first version returned the same ten failures for the Worker even with altered observations. Independent review required a separate measured baseline. Strict mode still checks both uploads, four downloads and four capture redirects against Ghost. Changed mode alters only the reopened Location. Changed-download replaces the first copied byte on Ghost and changes the copied missing status from 404 to 200 on the Worker. Each alteration must fail one named comparison and the restored observations must pass. No custom result is supplied for a missing endpoint.

Custom routes, collection feeds, other redirect rules, role variants and permalink precedence remain open. No runtime change or exception.
