# Feature images in the post and page editor

[Phase 8.5 · #306](https://github.com/lukonik/ghostflare/issues/306) · 29 December 2026 · [G04e](../gaps.md#g04) · Stories 7, 9, 11, 15, 16, 23 and 26 · Requires #11, #20, #21, #25, #26, #41 and #103.

**The Worker stores a feature supplied through Admin but does not show it in the draft editor.** Both tested editors also lack the local selection action. The [paired comparison](../../packages/parity/test/editor-feature-image.test.ts) records those differences. Use strict mode to require the full Ghost behavior on the Worker.

## Expected and observed

The reference combines the [feature control](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/feature-image.tsx), [upload handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/use-image-field-upload.ts) and [editor session](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/feature-image-binding.ts). The comparison follows the visible controls in the [pinned acceptance test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-feature-image.acceptance.test.tsx). It checks the [Worker editor](../../apps/worker/src/admin/editor/index.tsx) separately from the [Admin fields](../../apps/worker/src/posts/admin-fields.ts).

Each site used four new Owner drafts. The post and page gave the same results in each pair. Page headers were enabled. The title and paragraph were distinct, with no image in the body.

| Operation | Ghost 6.85.0 | Worker |
| --- | --- | --- |
| Open an empty feature area | Add feature image visible with its own enabled file input | No action or labeled input. No editor upload or draft write |
| Choose a local 720 × 280 PNG | One upload returned 201 and a readable same-origin URL. A draft PUT returned 200. Fresh read and reload retained the URL, decoded image and empty alt | Unreachable |
| Enter alt containing quotes and an ampersand, then blur | Draft PUT returned 200. Fresh read and reload preserved the exact text on the image and in the field | Unreachable |
| Open a separate draft with saved URL and alt | Decoded image, exact alt and editable value. No write | Both fields retained on fresh Admin reads, no visible image or alt toggle, no write |

On both sites, drafts kept their ID, title, slug, status, paragraph and page setting through each reachable step. Guest permalink and keyed Content API reads returned 404 without the title or paragraph. The test compares parsed Lexical because the first save can reorder object keys. It checks the submitted revision, nondecreasing response time and exact readback because two saves can share a revision second. The write guard restricts observed editor requests to the upload and current draft paths. It counts uploads, but permits repeated PUTs to the same draft. The preloaded drafts form separate controls and do not supply missing editor actions.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md) and [pinned reference](../../docs/reference.md) with Chrome, Docker and free loopback ports 28479 and 28480. Leave PARITY_TARGET unset. Run the [older feature comparison](../../packages/parity/test/feature-images.test.ts) with the [isolated Ghost transport](G04e-local-feature-metadata.md#reproduce). Verify the disposable network is removed. Retain the [draft slug comparison](../../packages/parity/test/editor-draft-slugs.test.ts) and [editorial permissions](../../packages/parity/test/editorial-permissions.test.ts) on both sites.

~~~powershell
try {
  foreach ($site in 'ghost','worker') {
    if ($site -eq 'ghost') {
      Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
    } else {
      pnpm build
      $env:PARITY_WORKER = '1'
    }
    foreach ($mode in 'strict','changed','changed-alt') {
      pnpm parity test/editor-feature-image.test.ts --mode $mode
    }
    pnpm parity test/editor-feature-image.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Review and limits

The strict Worker run exposed eight differences, covering the visible action, file input, saved image and alt toggle for each type. Inverting action visibility failed on both draft types per site. Changing the saved Admin alt failed at the first seeded post on each. The restored comparisons require the measured outcomes above. A default pass on the Worker still leaves the editor gap open.

Independent code review checked selector scope, privacy, revision checks, the separate seeded controls and the missing-action branch. Independent visual review covered four desktop pairs at 1280 × 720 and four further Ghost states. The initial titles, paragraphs and word counts matched. Ghost showed the selection action and adjacent icon in both empty states. Only Ghost displayed the seeded image, quoted text and Alt control. Their absence placed the Worker title and body about 280 pixels higher. Header alignment and text weight also differed slightly. Ghost showed an empty alt field after selection and the entered value after editing. No corresponding Worker actions were available. Stills alone cannot establish decoding, writes, focus or persistence.

No runtime change or exception. Keep [#286](https://github.com/lukonik/ghostflare/issues/286), captions, removal, remote uploads, body images, legacy cards, public sizing, other roles, published edits and mobile behavior separate.
