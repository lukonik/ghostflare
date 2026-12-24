# G03b · Local audio on direct Admin writes

24 December 2026 · [#78](https://github.com/lukonik/ghostflare/issues/78) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

An integration can supply a Mobiledoc recording on a new publication. An author must be able to edit its title in Koenig and publish it. Readers need a working player, and free newsletter readers need the link to that player. [Stories 7–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require this behavior. The comparison uses a local WAV and PNG on disposable publications.

## How the recording reaches each view

- Ghost's [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L775-L853) converts changed Mobiledoc and clears the original field. The [converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L435) keeps the audio payload. The [AudioNode declaration](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/audio/AudioNode.ts#L5-L11) and [node tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/nodes/audio.test.ts#L135-L139) mark only `src` as a URL. The [model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L206-L275) processes Lexical and HTML separately.
- The Worker [checks the revision and submitted document](../../apps/worker/src/posts/admin.ts) before [expanding recording paths](../../apps/worker/src/posts/card-html.ts). Its [media renderer](../../apps/worker/src/posts/media-cards.ts) validates the upload and artwork, supplies defaults for rendering and expands a relative thumbnail only on the web. The editable document keeps omitted fields and nulls.
- The [editor action](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/AudioNodeComponent.tsx#L53-L59) and [title test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/audio-card.test.ts#L166-L191) informed the [Koenig comparison](../../packages/parity/test/mobiledoc-audio-editor.test.ts). The [Source controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/js/audio.js#L93-L168) and [Worker controls](../../apps/worker/src/source/media.js) use the recording's actual duration after loading metadata.
- Ghost's [audio renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/audio/audio-renderer.ts#L186-L265), [renderer tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/audio-renderer.test.ts#L29-L179) and [media link selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L99-L117) distinguish the web player from a linked table in email. The Worker [selects the audience](../../apps/worker/src/posts/lexical.ts), applies the [default design](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-templates/partials/styles.hbs#L687-L744) and reads the resulting links for the [preheader and message](../../apps/worker/src/posts/plaintext.ts).

## Paired results

The [API comparison](../../packages/parity/test/mobiledoc-audio.test.ts) and editor comparison passed on Ghost 6.85.0. On the [original Worker](https://github.com/lukonik/ghostflare/tree/267109c3400f37dec85f383cb8be6dac2004d090), the API comparison failed four newsletter assertions and the integration replacement. The editor draft with a local site path returned 422 before Koenig could open it. Two focused [newsletter tests](../../apps/worker/test/newsletter.test.ts) failed on the escaped title and omitted clip.

| Action | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Create a post and page from 0.3.1 audio with absolute recording and artwork URLs. Rename and reread each | 201 then 200. Mobiledoc cleared. Lexical retains the title, MIME type, URLs and 63.9 seconds. The web player, plaintext and excerpt survive the rename | Same fields on both resources |
| Replace both drafts using the Admin integration client and 0.3.2 sections | The whitespace-only source remains in Lexical and yields no web or email player. The next source expands from a site path. The missing artwork uses a placeholder | Same integration responses and fresh staff reads |
| Submit a stale body, then a section referencing an absent recording | 409 with changed Lexical and the saved timestamp, then 422 for invalid Mobiledoc. Neither changes the winner | Same errors and unchanged title, status, document, HTML, text and revision |
| Read the UUID preview, public slug and keyed Content slug | Draft preview 200. Both draft slugs 404. After publication both slugs return 200 and only the visible player. Content omits editable formats | Same on posts and pages. Both local assets return the uploaded bytes and MIME types. The media URLs themselves are public |
| Preview a default free newsletter on the draft and published post | Five links go to the draft preview or published article. The preview shows 60px artwork or a 24px icon with 18px padding. The stored durations display as `1:03` and `0:03` | Same link targets and text, thumbnail sizes, play control, preheader and plain text. No recording URL in the message |
| Write Lexical directly with a null source, a second path with a repeated slash, null title and duration and a site-relative thumbnail | One player with a blank title and zero duration. The thumbnail remains relative in Lexical and email and becomes absolute in web HTML | Same saved fields and both views |
| Edit the title in Koenig, save, reopen, publish and play the clip | Both paragraphs and recording metadata survive. The reader sees three seconds. Home on the volume slider sets volume to zero. Playback advances and Pause stops it | Same saved post, audio source, slider values, playback and pause |

## Independent review

Code review reconciled 34 exploratory draft pairs, including missing or null metadata, blank sources, path normalization, adjacent recordings, artwork, entities, literal markup, line breaks, fractional seconds and durations over an hour. Ghost accepted all writes. The original Worker refused 17. After correction all 34 matched on status, saved nodes, selected player attributes, plaintext, excerpt, free preview status and links. Each site used its own origin and generated UUID. Two adjacent-card preheaders ended at different points within a link because the Worker origin was one character longer. Both cut off at 500 characters. The Worker tests also check audience filtering, rejection of unrelated media and distinct tracked destinations in the message without delivering mail.

The visual reviewer compared the reopened editor at 1280 × 720 and the Source article at 1280 × 800. The first comparison changed the media element's volume directly. Ghost listens to slider input, while the Worker also reacts to volume changes on the element. The final test uses the visible slider. Both pairs show the initial level at the right and the reduced level at the left. The title, duration and controls align closely. The Worker editor card sits about one pixel higher. The published player uses different placeholder icon strokes and shows a blue keyboard focus outline that Ghost suppresses in [its stylesheet](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/src/cards/css/audio.css#L208-L216).

Ghost shows an Add feature image control absent from the Worker capture. A discussion area on the Worker shifts the subscription section and footer. Discussion settings and load state were not independently compared. The newsletter table has the same five links with and without artwork. Some fallback styles, alignment and Outlook attributes differ. Keep these presentation limits visible. No new exception or whole-group completion is claimed.

## Reproduce

Follow the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) instructions. The API comparison disables scripts and blocks network requests while inspecting rendered markup. Changed mode substitutes a relative source in the saved post and page observations and the published player, and a direct recording link in the newsletter. Both sites detected all four changes and passed both restored comparisons. The desktop captures stay in `packages/parity/test-results/mobiledoc-audio-editor/`.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-audio.test.ts test/mobiledoc-audio-editor.test.ts --testTimeout=420000 --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-audio.test.ts test/mobiledoc-audio-editor.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-files.test.ts test/mobiledoc-files-editor.test.ts test/mobiledoc-buttons.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-images.test.ts test/mobiledoc-cards.test.ts test/media-api.test.ts test/media-cards.test.ts test/media-selection.test.ts test/media-recovery.test.ts test/media-cancellation.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/rich-card-api.test.ts test/pages.test.ts test/stored-rendering.test.ts test/unchanged-draft.test.ts test/admin-client-input.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

## Verification and limits

The pinned reference passed its smoke check and shut down. Frozen installation, build, typecheck, lint and formatting passed with the existing Vite chunk size warning. All 82 Worker and 172 D1 tests passed. All 25 observations in the [content audit](../audit/content.mjs) agreed, including privacy, both draft types, archive pages, listing limits and the protocol results. The inventory, manifest regeneration and verification, 109 migration tests and release index passed. The 37 original scenarios still cover 359 operations in 66 files. Remediation adds 186 operations in 52 files.

All 21 earlier shared cases passed on both sites across attempts. The [stored rendering comparison](../../packages/parity/test/stored-rendering.test.ts) initially stopped on Ghost with SQLite error 5 while writing the fixture's earlier HTML. It passed unchanged on a fresh database with `PARITY_WORKER=0 pnpm parity test/stored-rendering.test.ts --testTimeout=420000 --reporter=verbose`. The Worker passed all 22 on the first run, including the [pasted video cancellation control](../../packages/parity/test/media-recovery.test.ts) that Ghost skips.

These results cover local unrestricted recordings on new writes, desktop editing and the default free newsletter preview. Existing legacy rows, other card families, remote media, restricted web cards, mobile editor appearance, custom newsletter designs, paid preheaders, actual inbox rendering and hosted storage remain open.
