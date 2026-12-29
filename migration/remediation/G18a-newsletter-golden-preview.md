# The contributor golden email preview

[Phase 8.5 · #316](https://github.com/lukonik/ghostflare/issues/316) · 29 December 2026 · [G18a](../gaps.md#g18) · Stories 7, 13, 25 and 26 · Requires #1, #7, #24 and #34.

## Expected and observed

The [contributor command](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/tools/gx/cli.ts) invokes the [golden preview generator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/tools/gx/generate-golden-email.ts). It creates a draft, requests an email preview for the selected segment and deletes the post in a finally block. The [comparison](../../packages/parity/test/newsletter-golden-preview.test.ts) uses an ordinary disposable Owner. It never invokes the configured CLI, writes rendered output or uses development privileges.

Before loading the fixture, the test verifies that the Ghost container has no external network or published port. It uses container loopback with requests piped through standard input. Miniflare disables remote configuration and telemetry. Each test Worker uses a local refusal handler. A canary must return 451 before setup and its call must remain the only outbound attempt. The test checks the hash of the parsed and reserialized pinned fixture before use.

Ghost created each draft with 201 and returned the exact tree with all 30 top-level nodes. The [preview route](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/email-previews.js) returned 200 for both `status:free` and `status:-free`. HTML heading elements and plaintext heading lines retained the original h2 and h3 text, comparing whitespace and apostrophe entities consistently. Both formats kept the opening paragraph. Only the free segment received the free-only call to action.

| Draft visibility | Free segment | Non-free segment |
| --- | --- | --- |
| Default public | Later button and paragraph, no paywall | Later button and paragraph, no paywall |
| Paid after an Owner edit | Paywall replaces access to both later markers | Later button and paragraph, no paywall |

The [Worker draft handler](../../apps/worker/src/posts/admin.ts) returned 422 ValidationError on `lexical` with `Invalid lexical structure.` twice. Neither response supplied a post or added a draft ID. Golden readback, audience rendering, the paid edit and deletion of a golden draft were unreachable there.

On both sites a supported plain draft checked guest 403 NoPermissionError with no previews, a real invalid-segment 422, and a separate 200 preview whose client copy was changed to 500 as in the [CLI failure test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/tools/gx/test/golden-email.test.ts). Both errors unwound through deletion. Each created draft was deleted with 204, then returned 404 and left the original ID list. This verifies client cleanup without inducing an internal renderer crash.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned Ghost 6.85.0 reference](../../docs/reference.md) with the image already local and the read-only checkout at `upstream/ghost`. This check needs no published Ghost ports. Keep all synthetic data, logs, captures and credentials private. Run the altered modes individually and check the failure labels before restoring.

~~~powershell
Remove-Item Env:PARITY_TARGET -ErrorAction SilentlyContinue
$test = 'test/newsletter-golden-preview.test.ts'
try {
  foreach ($site in 'ghost','worker') {
    $env:PARITY_WORKER = if ($site -eq 'worker') { '1' } else { '0' }
    if ($site -eq 'worker') { pnpm build }
    if ($site -eq 'ghost') {
      pnpm parity $test
      pnpm parity $test --mode changed-heading
      pnpm parity $test --mode changed-audience
    } else {
      pnpm parity $test --mode strict
      pnpm parity $test --mode changed-refusal
    }
    pnpm parity $test
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

Independent review checked the sealed transport and both cleanup paths. The copied 500 does not exercise a renderer crash. CLI retirement remains open. The two strict Worker failures are the two 422 responses in place of 201. Ghost detects a copied HTML heading change and a copied plaintext button after the free paywall. The Worker detects a changed refusal type. Retain `newsletter-preview`, `newsletter-roles` and `newsletter-cards` with the legacy Ghost publication on an internal network, no default route, loopback-only forwarding, local asset aliases and a fake provider. The extra isolation changes transport only. Keep G08b, CLI retirement, authorization, storage, styling, localization, inlining, mail clients and delivery open.

This comparison changes no runtime behavior and approves no exception.
