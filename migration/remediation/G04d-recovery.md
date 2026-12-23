# G04d · Recovering media uploads in Admin

23 December 2026 · [#60](https://github.com/lukonik/ghostflare/issues/60) · [Audit proposal](../audit/follow-ups.md#g04--images-and-files) · [Earlier findings](../gaps.md#g03) · [File-card results](G04d.md)

An uploaded file can remain available at its URL even if the editor shows an empty card. For a video, the saved draft can also include that file. The Owner should preview the draft and replace or remove an unwanted recording before publishing.

## Scope and source

[Stories 7 and 8](../../docs/specs/ghostflare-migration.md#creating-and-distributing-content), [ADR 0004](../../docs/adr/0004-preserve-ghost-behavior.md) and [ADR 0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require preserving uploads, saved content and recovery in Koenig. [#26](https://github.com/lukonik/ghostflare/issues/26) supplied uploads and media rendering after [#24](https://github.com/lukonik/ghostflare/issues/24). [#20](https://github.com/lukonik/ghostflare/issues/20) supplied standalone pages.

- **Audio.** Ghost’s [upload hook](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/hooks/use-koenig-file-upload.ts) posts supported files to the [media endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/media.js). [audioUploadHandler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/utils/audioUploadHandler.ts) assigns the source only after reading duration. The [Worker adapter](../../apps/worker/src/admin/editor/upload.ts) now checks duration after upload and releases its save guard if the browser cannot read it. A failed read leaves the picker ready for another file.
- **Video.** [handleVideoUpload](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/VideoNodeComponent.tsx) writes the video source before the thumbnail PUT. The [web renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/video/video-renderer.ts) needs only the source. The [Worker serializer](../../apps/worker/src/admin/editor/content.ts) now retains a sourced video regardless of the poster. The [editor](../../apps/worker/src/admin/editor/body.tsx) still guards pending uploads and abandons frame extraction on card deletion.
- **Feedback.** Ghost’s [HTTP handler](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/utils/api/handle-response.ts) reads a 415 as text. [UnsupportedMediaTypeError](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/src/utils/errors.ts) supplies the picker message. The [error tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin-x-framework/test/unit/utils/errors.test.ts), [audio tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/audio-card.test.ts) and [video tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/video-card.chrome.test.ts) cover the message and upload controls. The following comparisons add fresh reads after failure.

## Expected and observed

An Owner used the same [media fixtures](../../packages/parity/media-fixture.ts) in local Chrome against disposable Ghost 6.85.0 with SQLite and the Worker with local D1 and R2. Each target issued its own URLs. The assertions compare them to that publication’s upload responses.

| Action | Ghost | [Worker before #60](https://github.com/lukonik/ghostflare/commit/6a259dff380ebd5265ae4de2f375d384925113f7) | Corrected Worker |
| --- | --- | --- | --- |
| Choose the first eight bytes of the WAV | 201, eight bytes retrievable, empty picker without an error | No POST, local error | Same as Ghost |
| Save and replace the recording | No playable audio in saved Lexical or HTML. The valid replacement reopens | Replacement worked, no first object | Same as Ghost, including original bytes after retry |
| Upload an MP4 and intercept the generated thumbnail PUT with 415 | Video POST 201. The picker reports “Request contains an unknown or unsupported file type.” | Video POST 201. The picker showed “Please select a valid image.” | Same as Ghost |
| Save after the failed thumbnail | Original video URL in Lexical and HTML, no thumbnail | Missing video in both. The file still downloaded | Same as Ghost |

The [post comparison](../../packages/parity/test/media-recovery.test.ts) also checks the first video bytes before and after replacement. The replacement POST returns 201 and its poster PUT returns 200. The new source, poster and valid audio survive saving and reopening. The Worker additionally holds frame generation during selection and drop, checks the pending guard, reads playback metadata in the preview and deletes a pasted card before its upload starts.

The [page comparison](../../packages/parity/test/media-cancellation.test.ts) opens the replacement chooser after the failure and returns with an empty selection. No additional media request occurs. A title edit saves the same video. Reopening offers a retry while the draft preview loads the original MP4 and reads its duration. After retry the new poster decodes on reopen, the preview uses the new source and both MP4 URLs still serve the exact fixture. The pre-fix Worker failed the saved video check.

All four shared cases passed on both targets in the restored runs, including [media API requests](../../packages/parity/test/media-api.test.ts) and [published downloads and playback](../../packages/parity/test/media-cards.test.ts). The additional Worker-only deletion case passed. Both targets detected three deliberately changed observations. A copy of the WAV response lost one byte, a copy of the saved post lost its video source and the replaced page video reverted to its first URL in a copy of the result.

## Review and limits

Independent code review checked the 415 mapping, URL validation, guards and audit assignments. The first Ghost post attempt missed the caret. The test now uses the platform-specific end shortcut and verifies the last paragraph as in the [published media workflow](../../packages/parity/test/media-cards.test.ts). The first page attempt timed out waiting for a picker during page load. The comparison now waits for the editable text first. On both sites a one-second poll expired before the reloaded image mounted. Specialist review confirmed the timing issue. The test now waits for the visible image, verifies its exact URL and decodes it. The initial Worker run also timed out reading preview duration. It now waits for the player to mount before polling its metadata.

Independent visual review compared four pairs of card captures at 1280 × 800. The failed thumbnail and reopened audio and video agreed on controls, labels and placement. The Worker showed a thin green edge above the failed video and its caption sat about a pixel lower. The empty audio picker matched, but part of an audience panel appeared at the edge of the Ghost capture only. Keep selection, automatic edit mode and panel presentation open under G04d. These crops do not cover the whole editor or mobile layout.

The page test exercises an empty file selection through Playwright. It does not operate a native OS dialog. The preview checks metadata, while the published media test checks playback with a successful poster. The failed thumbnail is an intercepted response. Hosted storage lifecycle, other codecs and automatic editing state after insertion remain unverified.

## Reproduce

Follow the [reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) prerequisites. Leave PARITY_TARGET unset. Expect two failing tests with three assertion failures in each changed run. Omit the mode to restore the original comparisons.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity media-recovery.test.ts media-cancellation.test.ts --mode changed --testTimeout=240000
  PARITY_WORKER=$target pnpm parity media-recovery.test.ts media-cancellation.test.ts media-api.test.ts media-cards.test.ts --testTimeout=240000
done
node migration/audit/content.mjs
node --test migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```
