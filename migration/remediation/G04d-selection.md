# G04d · Automatic editing of media cards

23 December 2026 · [#61](https://github.com/lukonik/ghostflare/issues/61) · [Audit proposal](../audit/follow-ups.md#g04--images-and-files) · [Release observation](../release/d9cfa0e.md#browser-verification) · [Earlier recovery comparison](G04d-recovery.md)

## Scope and source

[Stories 6–8](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0011](../../docs/adr/0011-port-admin-to-tanstack-start.md) require familiar editor controls and editable uploads. The [earlier publishing test](https://github.com/lukonik/ghostflare/blob/405d5b79b0eb18e092a4f3f5a69efe6d0f1c9369/packages/parity/test/media-cards.test.ts#L52-L58) could click a card to enter edit mode before filling its fields. The [revised workflow](../../packages/parity/test/media-cards.test.ts) checks selection and editing at each picker and after each upload without those extra clicks.

The pinned [file](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/file-card.test.ts#L56-L91), [audio](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/audio-card.test.ts#L55-L90) and [video](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/video-card.chrome.test.ts#L111-L130) tests expect the card to be selected and editing when the file chooser opens. Koenig [clicks the file input](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/utils/openFileSelection.ts). The [click handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/components/KoenigCardWrapper.tsx#L99-L116) enters edit mode on an already selected card. The [wrapper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/components/ui/CardWrapper.tsx#L57-L65) marks selection with a 2px green shadow. Hover alone can produce a 1px edge.

Ghost [chooses the visibility groups](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/card-config.ts#L102-L164) from the document type and checks for [configured Stripe keys](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/api/settings.ts#L200-L213). Koenig defaults to [web and email](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/hooks/useVisibilityToggle.ts#L14-L17) with [paid controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/utils/visibility.ts#L106-L145) when the host omits those settings. The [video panel](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/components/ui/cards/VideoCard.tsx#L119-L129) requires a thumbnail, an idle uploader and edit mode.

## Expected and observed

An Owner opened a post and a standalone page on disposable Ghost 6.85.0 and the local Worker. Both used the same [text, WAV and MP4 fixtures](../../packages/parity/media-fixture.ts) and no Stripe connection. The [comparison](../../packages/parity/test/media-selection.test.ts) moves the pointer away and captures the full 1280 × 800 viewport. It observes the picker before supplying the file. The retry uses the visible placeholder button. Only the video requires switching tabs to inspect Visibility.

| Step | Ghost and original Worker at 405d5b7 |
| --- | --- |
| Insert each card from the slash menu | The correct chooser opens. The card is selected and editing with a 2px green outline. Focus stays in the editor. |
| Reject the executable, choose an eight-byte WAV or reject the generated thumbnail with 415 | The card remains selected and editing. The file and video pickers show errors. Unreadable audio returns to the picker without an error. |
| Open the retry picker | The placeholder button takes focus. Selection and editing persist. |
| Accept a replacement | Focus returns to the document body. The file description, audio title and video caption are editable. The video panel opens on Design after the poster loads. |
| Click the final paragraph | Focus returns to the editor. The outline and panel disappear. The audio title becomes read-only. |

The original Worker failed **18 audience comparisons**. File and audio each showed the extra options at insertion, failure, retry and success. Video showed them on the Visibility tab after retry. That makes nine observations per document. All other state checks agreed.

| Visibility panel | Ghost | Original Worker |
| --- | --- | --- |
| Post | Web for public visitors and free members. Email for free members. | Also offered paid members for Web and Email. |
| Page | Web for public visitors and free members. | Also offered paid members for Web and the entire Email group. |

The [editor](../../apps/worker/src/admin/editor/body.tsx) now passes the channel and billing capability to the same Koenig 2.5.5 components. The Worker currently supports [Stripe webhook processing](../../apps/worker/src/members/stripe.ts) but has no direct or Connect key pair in [Admin settings](../../apps/worker/src/auth/settings.ts). Enabling the paid controls when a publication connects Stripe belongs with [G09b](../gaps.md#g09). The change leaves document serialization, upload API responses, storage and permissions intact.

Both targets passed all 32 selection and panel checks in the restored runs. The publishing workflow passed five consecutive times per site with the caret and picker checks in place and the extra edit clicks removed. The Worker passed it again after the file error correction. Both sites also passed the API, cancellation, recovery, Source layout, rich-card and newsletter preview comparisons. The Worker passed its separate deletion check.

## Review and limits

Independent visual review of 26 pairs found another difference on both the post and the page. After rejecting the executable, the Worker showed the API’s ZIP suggestion beneath the panel. Ghost’s [response handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/utils/api/handle-response.ts#L34-L35) treats a 415 body as text. The [upload hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/hooks/use-koenig-file-upload.ts#L239-L263) consequently uses the [default message](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/utils/errors.ts#L85-L88). Both new message assertions failed before the [picker correction](../../apps/worker/src/admin/editor/upload.ts). Both refreshed pairs show “Request contains an unknown or unsupported file type.” The message fits beside the panel. The [API check](../../packages/parity/test/media-api.test.ts) still expects the ZIP suggestion.

The selected audio panel and video outline were present on both sites at matching steps. Earlier crops alone cannot establish the cause of the apparent missing panel or green edge. The surrounding editor still differs. Ghost shows the staff avatar and feature-image row. The Worker’s populated video card and panel sat about 14px higher and the scrolled title faded under its header. These wider Admin layout differences remain under [G15g](../gaps.md#g15). The captures do not cover native dialogs or mobile editing.

Independent code review prompted a visibility check for the panel and metadata controls. The comparison now checks rendered visibility before classifying the state. It checks default audiences only. Saving restricted web cards still fails closed in the [Worker renderer](../../apps/worker/src/posts/lexical.ts). See [G03e](../gaps.md#g03) and [G06b](../gaps.md#g06) for audience changes and enforcement. No exception was approved.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) prerequisites with PARITY_TARGET unset. Leave the [fixture ports](../../packages/parity/README.md#compare-file-audio-and-video-cards) free. Use the same built Worker throughout each run.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity media-selection.test.ts --mode changed --testTimeout=240000
  PARITY_WORKER=$target pnpm parity media-selection.test.ts media-recovery.test.ts media-cancellation.test.ts media-api.test.ts file-card-layout.test.ts --testTimeout=240000
  for attempt in 1 2 3 4 5; do
    PARITY_WORKER=$target pnpm parity test/media-cards.test.ts --testTimeout=240000
  done
  PARITY_WORKER=$target pnpm parity rich-cards.test.ts rich-card-api.test.ts newsletter-preview.test.ts --testTimeout=240000
done
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

On each target the changed run must fail twice in one test. It makes a copy of the post audio title state read-only and removes the page video audience options from the observed result. The first changed Ghost attempt timed out waiting for a chooser after the audio assertion while other suites ran. The next run caught both intended changes. The chooser error now identifies the card, document type and step.
