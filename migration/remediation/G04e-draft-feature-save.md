# G04e · Save a local feature image in the draft editor

30 December 2026 · [#319](https://github.com/lukonik/ghostflare/issues/319) · [#306](https://github.com/lukonik/ghostflare/issues/306) · [Original comparison](G04e-draft-feature-editor.md) · [G04](../gaps.md#g04)

A desktop Owner can now choose a local PNG above the title of a draft post or page, open **Alt**, edit the text and see it on reopening. Selecting the image preserves any alternative text already stored on the draft.

## What changed

The [pinned binding](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/feature-image-binding.ts) changes the URL on selection. Clearing a feature is a separate operation. The first Worker implementation discarded saved text when the draft had no image. Independent review raised this case. An extra post and page on Ghost retained the text, while the first patch sent null and reopened with empty fields.

The [feature control](../../apps/worker/src/admin/editor/feature-image.tsx) uses the existing editability checks and lets keyboard users return to the chooser from the title. The [upload handler](../../apps/worker/src/admin/editor/upload.ts) uses the current session, rejects redirects and checks the local image path before staging. On exit the control cancels an in-flight upload. A pending save or navigation can proceed only after staging or failure. The [draft queue](../../apps/worker/src/admin/editor/use-draft.ts) takes alt from the live draft when the upload finishes. It saves against the last acknowledged revision and omits unchanged title, slug and body on feature-only edits. No new endpoint, role, schema or dependency.

## Observations

The original strict comparison passed on Ghost 6.85.0. The original Worker failed eight checks. Each draft type lacked the action, enabled file input, seeded image and Alt toggle. No API write substituted for a missing interaction. Both strict and ordinary [comparisons](../../packages/parity/test/editor-feature-image.test.ts) now require the reference results for all eight observations.

| Owner state on both post and page | Ghost and corrected Worker |
| --- | --- |
| Open an empty feature area | Visible action and one enabled, labeled file input. No draft write. |
| Choose the synthetic PNG | One upload returned 201. A same-origin URL served the image. PUT returned 200 with the expected feature and the submitted prior revision matched. Fresh GET and reload showed the decoded image and empty alt. |
| Enter quotes and an ampersand, then blur | The next save, readback, reopened image and Alt field retained the exact string. |
| Open an independently seeded draft | Both the image and its saved text appeared without a write. |
| Choose an image with text already saved | Both types kept the text in the live preview, first PUT, response, fresh reads and reloaded image and field. |

Identity, draft status, slug, title, parsed Lexical and enabled page header survived. Anonymous permalink and keyed Content reads gave 404 without the draft title or body. Revision timestamps may share a second. The test checks the submitted revision and readback and counts uploads separately from repeated PUTs.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), Chrome and the [pinned reference](../../docs/reference.md). Leave PARITY_TARGET unset and free ports 28479–28480 and 28579–28580. Run on Ghost with PARITY_WORKER unset, then build with `pnpm build` and set PARITY_WORKER to 1 for the Worker.

~~~sh
pnpm parity test/editor-feature-image.test.ts --mode strict
pnpm parity test/editor-feature-image.test.ts --mode changed
pnpm parity test/editor-feature-image.test.ts --mode changed-alt
pnpm parity test/editor-feature-image.test.ts
~~~

The two deliberate failures are specific. Inverting visibility fails the two empty pickers. Changing the copied seeded alt fails the first seeded Admin read. The independent prefilled case still passes. Restoring the comparison passes both tests.

Run the [upload tests](../../apps/worker/test/editor-feature-image.test.ts) with `pnpm --filter @ghostflare/worker exec vitest run test/editor-feature-image.test.ts test/local-feature-metadata.test.ts`. The two legacy Ghost controls use the [isolated transport](G04e-local-feature-metadata.md#reproduce) with the existing feature and draft-slug assertions, no default route, local aliases and loopback forwarding. Check teardown. Keep the title-only and editorial permission controls on both sites. On the Worker also run the image, editor race, Admin editor, draft, pages, publishing and media cancellation comparisons.

## Independent review and limits

Code review confirmed the prefilled fix, original strict checks, permission boundaries and save ordering. Separate local browser probes covered keyboard selection, same-file retry after a lost session and a foreign URL, shortcuts and navigation during a held upload, a disabled page header, save refusal and retry, newer edits during an older save, conflict isolation, focused autosave and the flush before publishing. A synthetic foreign saved feature triggered no remote fetch. These probes supplement the committed comparison.

Independent visual review matched twelve 1280 × 720 pairs across both draft types. Pick, selected, edited, seeded and both prefilled states had the expected controls and text without overlap. Ghost also showed an external provider icon. Worker images were about one pixel higher. Header spacing and text weight differed and the Worker title was slightly wider. Stills alone do not verify persistence or focus.

Keep [#286](https://github.com/lukonik/ghostflare/issues/286), remote providers, removal, captions, body cards, public sizing, legacy rendering, other roles, mobile and published or scheduled editing separate. No exception.
