# Emphasis in an earlier draft

2 January 2027 · [#412](https://github.com/lukonik/ghostflare/issues/412) · [G15c](../gaps.md#g15) · Requires #395, #379 and #380

**Post history now shows the exact words that were bold or italic in the earlier draft.** The [previous preview](G15c-saved-preview.md) kept the words but displayed the entire paragraph in plain text. The newer draft and both stored documents were already correct.

## From a saved revision to its preview

The [pinned history list](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/post-history.ts) puts the newest entry first. The [preview](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/settings/revision-preview.tsx) loads the selected revision into read-only Koenig. [ExtendedTextNode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/ExtendedTextNode.ts) imports the saved format. The [converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/lexical-to-mobiledoc.ts) maps numeric values 1 and 2 to strong and em. The [history acceptance test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/editor-settings-post-history.acceptance.test.tsx) checks ordering and selection.

The [Worker preview](../../apps/worker/src/admin/editor/post-history.tsx) renders these two values as React text children inside strong and em. It preserves line and paragraph breaks, ignores arbitrary styles and keeps other format values plain. An unsupported block still prevents rendering the document. The [unit tests](../../apps/worker/test/post-history.test.ts) check literal markup, escaped characters, an ignored style URL and a rejected image block.

## Two saved drafts

The [comparison](../../packages/parity/test/draft-history-emphasis.test.ts) aged only the first snapshot by eleven minutes, using the existing disposable history fixture. It then saved a different title and paragraph. Both databases and the authorized Admin detail contained the two exact Lexical strings in chronological order.

| Interaction | Ghost 6.85.0 and updated Worker |
| --- | --- |
| Open Post history with Enter | Latest selected first. The evening sentence was plain |
| Select the older row with Enter | The **morning ferry** leaves at *seven* sharp. Computed styles matched the five runs including intervening spaces |
| Press Escape and reload | Focus returned to Post history on Escape. The editor continued to show the newer title and body after reload |
| Check writes and storage | No post mutation during preview. The current revision and both saved documents were unchanged |
| Read as a guest | 403 on private detail and 404 on the public slug. Neither draft was disclosed |

The first Ghost probe counted Koenig wrapper whitespace. The final comparison measures computed styles within the saved paragraph and independently checks the entire visible preview text.

## Reproduce

Reserve 28660, 28460 and 28178–28179. Use [isolated sites](../../packages/parity/README.md) and Chrome at 1280 × 720. Run the commands on sealed Ghost with both target variables unset. After `pnpm build`, repeat with `PARITY_WORKER=1`. Keep the captures from the ordinary run private.

~~~sh
pnpm parity test/draft-history-emphasis.test.ts --mode strict
pnpm parity test/draft-history-emphasis.test.ts --mode changed-style
pnpm parity test/draft-history-emphasis.test.ts --mode changed-revision
pnpm parity test/draft-history-emphasis.test.ts
pnpm parity test/draft-history-preview.test.ts --mode strict
pnpm parity test/draft-revision-read.test.ts --mode strict
~~~

On the Worker also run `pnpm parity test/draft-history-preview.test.ts --mode guards` and `pnpm --filter @ghostflare/worker exec vitest run test/post-history.test.ts test/draft-reauth.test.ts`.

## Review and limits

Changing only the copied bold flag and replacing the current timestamp with the earlier one each failed the intended comparison. Independent review checked the two numeric format values, escaped text, unsupported block refusal, writer and revision checks, Escape focus and guest denials.

Independent visual review checked the current editor, latest selection, earlier selection and reloaded editor in four Owner pairs at 1280 × 720. Both sites emphasized the same words. The Worker outlined the selected row and omitted Ghost’s Restore button. The snapshot clocks differed across fixtures. Title typography and the feature image icon differed. On reload the Worker exposed history and shortcuts where Ghost showed URL, publication date, excerpt and feature controls. The browser checks establish focus return and the absence of writes.

The existing [writer safeguards](G02c-timed-draft-recovery.md) still apply. Other formats, combined marks, cards, mixed histories, continuous session checks, Restore, deletion and purge remain outside this result.
