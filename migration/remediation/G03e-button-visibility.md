# G03e · Button audiences in newsletter previews and deliveries

24 December 2026 · [#83](https://github.com/lukonik/ghostflare/issues/83) · [Original difference](G08b-preheaders.md#g03e--mixed-visibility-fields) · [Audit](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

## Source and decision

A publisher can save a Lexical button with current web settings and older email settings. The [original Worker](https://github.com/lukonik/ghostflare/tree/8fdfc5c8f85f2b780c061c3727d87e1a26c2f9d9) showed the button to both subscriber groups when Ghost hid it. It also withheld buttons that Ghost included. [Stories 7, 12, 13, 18 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require the saved fields, post access and newsletter audience to match the reference.

The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823-L860) stores a web rendering. During rendering, [Koenig imports the card](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250) and [migrates its visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L206). The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) applies the result to that button. See the [legacy and current controls](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L269-L346).

All tested cards have public web settings. A complete email object takes precedence. Otherwise a legacy segment only applies when either `showOnEmail` or `emailOnly` is present, including `emailOnly: false`. With neither flag, even a lone paid or unknown segment leaves the button visible to everyone with post access. The [Worker filter](../../apps/worker/src/posts/lexical.ts) uses that interpretation for card output and for the saved-tree restriction check. It keeps the submitted JSON and existing validation of web audiences.

Ghost [checks access and filters the article](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L593-L644) before [choosing preheader text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259). A free preview or a restricted card uses filtered text in the fixtures below. A shared delivery with no restricted card uses stored web text for both recipients. A paid divider [splits the send](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L523). The [delivery job](../../apps/worker/src/posts/delivery.ts) and Admin preview use the same [Worker renderer](../../apps/worker/src/posts/email.ts).

## Paired results

The [Admin comparison](../../packages/parity/test/newsletter-button-visibility.test.ts) uses a paragraph, an email-only note and a button with an external test link. Using one button per draft isolates the preheader source. The Owner saved and reread 16 drafts. Both targets kept the Lexical children, web button, web text and any post divider. The note stayed out of web output. Each draft had free, paid and unfiltered previews. The [delivery comparison](../../packages/parity/test/newsletter-preheader-delivery.test.ts) used a local receiver and synthetic subscribers. A complimentary subscription exercises the paid audience.

| Button settings | Previews showing the button | Local recipients seeing it |
| --- | --- | --- |
| Explicitly enabled legacy email with combined segment | None | Neither |
| Legacy `status:free`, `status:-free` or unknown segment without either flag | All three | Both |
| Explicitly enabled legacy free segment | Free | Free |
| Disabled legacy email with free segment, or enabled with unknown segment | None | Neither |
| Legacy exclusion expression | None | Preview only |
| Enabled legacy email with blank segment | All three | Preview only |
| Legacy `emailOnly: false` with free segment | Free | Preview only |
| Enabled legacy `status:paid` | Paid | Preview only |
| Legacy `emailOnly: false` with `status:paid` | Delivery only | Complimentary |
| Current blank or current `status:paid` | None | Preview only |
| Current combined with old email disabled | All three | Both |
| Current `status:-free` with old free segment | Paid | Preview only |
| Lone free segment below a paid divider | Paid and unfiltered | Complimentary |

The original Worker differed on 13 of 48 previews and nine of 20 submissions. Every affected result had a different preheader. Twelve previews and seven submissions also differed on the button itself. The ten editions each reached exactly the two subscribers once and skipped the unsubscribed member. The free reader never saw the button below the paid divider.

## Independent review

Review found that the first correction also filtered [code samples](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/codeblock/codeblock-renderer.ts#L13-L43) and [horizontal rules](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/horizontalrule/horizontalrule-renderer.ts#L38-L55). Neither renderer uses the button audience. Four additional posts put identical metadata on a code sample, a rule and a button. Ghost showed the first two in all 11 previews with post access and omitted the button throughout. The first Worker revision hid all three in those 11 previews. Both omitted all three below a paid divider for the free reader.

The corrected Worker renders code and rules before checking card audiences. It still validates web settings before saving and gates the entire article. The reviewer cleared the correction. The fixtures use an explicit combined segment, disabled legacy email or a blank current email segment. They include a restricted button, so they do not isolate which node caused the [saved-tree check](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L65-L97) to select filtered text.

All 12 additional previews agreed after correction. Two additional editions reached the same two subscribers once each. Both received the public sample and rule. Only the complimentary subscriber received them below the paid divider. All four messages omitted the button. Across both comparisons, Ghost and the corrected Worker agreed on all 60 previews and 24 local submissions. The three earlier editions from [#82](G08b-preheaders.md) also passed and are separate from those counts.

The [local unit test](../../apps/worker/test/newsletter.test.ts) also catches a callout appearing in email with an explicit combined legacy segment. The [Admin refusal control](../../packages/parity/test/rich-card-api.test.ts) requires 422 and an unchanged saved revision for an unsupported web restriction on the Worker. This batch does not enable restricted web cards. There was no change to Admin layout. Audience controls in the editor, repeated dividers, nested restrictions, other legacy shapes and inbox rendering remain unverified. No live provider was used.

## Reproduce

Use the [workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and [local mail setup](../../packages/parity/README.md#compare-newsletter-delivery). Use disposable publications with ports 37300, 37301, 37400 and 37500 available. To reproduce the original button differences, build `8fdfc5c` separately with the two comparison files from this batch and select the tests matching `saved button audiences|Button audiences`. The last two editions in the delivery test also check the code and rule cases added after review.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-preheaders.test.ts test/stored-rendering.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-delivery.test.ts test/newsletter-analytics.test.ts test/mobiledoc-email-cta.test.ts test/mobiledoc-email.test.ts test/mobiledoc-buttons.test.ts test/mobiledoc-files.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-images.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-video.test.ts test/rich-card-api.test.ts test/media-api.test.ts test/restricted.test.ts test/mobiledoc-cards.test.ts --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

Changed mode adds a hidden link to a free preview, appends a protected link to a free preheader, removes a horizontal rule, inserts a button label in a free delivery and appends a protected offer to the original paywall delivery preheader. The alterations affect disposable comparisons only.

## Verification

Both publications caught all five deliberate changes and passed the restored comparisons. The original four controls ran on Ghost before the separate rule check and expanded delivery rerun. All five ran together on the final Worker. Across runs, all 23 shared cases passed on both targets, including the original three preheader editions and the [code and rule regression](../../packages/parity/test/mobiledoc-cards.test.ts). The Worker also passed the delivery retry and lost receipt case skipped on Ghost.

One [Worker analytics check](../../packages/parity/test/newsletter-analytics.test.ts#L391-L404) timed out while polling a displayed count after its API checks had passed. The same file passed twice in isolation with unchanged assertions and timeouts. The first run did not identify which count was late. All 25 content audit observations matched.

The Ghost pin and reference smoke and shutdown, frozen install, build, typecheck, lint, formatting, 99 Worker tests, 172 D1 tests, 128 migration tests, inventory, manifest regeneration and verification and release audit passed. Vite still warns about large chunks. The original audit checks 37 scenarios, 359 operations and 66 files. Remediation now accounts for 227 additional operations and 61 additional comparison files. Independent evidence review reconciled the original failures, review correction, deliberate changes, paired results and audit assignments. G03e remains open for the untested behavior above.
