# G08b · Newsletter preheaders by audience

24 December 2026 · [#82](https://github.com/lukonik/ghostflare/issues/82) · [Audit proposal](../audit/follow-ups.md#g08--newsletters-and-jobs) · [G08](../gaps.md#g08)

A preheader is the short text some inboxes display beside the subject. The [original Worker](https://github.com/lukonik/ghostflare/tree/7d04673bad3e5ccdf81af1aab1308a4f7c64ad73) put a paid invitation in that text even when Ghost showed only the public paragraphs. It also used the email version of a file card in full-access previews. See the [paid CTA](G03b-email-cta.md#g08b--paid-preheaders-and-footer-spacing) and [file](G03b-files.md#g08b--paid-preheaders) findings.

[Stories 12, 13 and 18](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md) and [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) require audience-specific preview and delivery behavior. The comparison used disposable publications, synthetic subscribers and local mail receivers.

## Selection rule

Ghost [prefers a custom excerpt](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259). Without one it checks the [stored web text](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L847-L860). Empty web text gives the title followed by a space, en dash and space. Otherwise the first 500 UTF-16 code units come from one of two sources.

- A free preview, a segment without post access or a document with [restricted cards](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L65-L97) uses the [filtered email](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L593-L644). An empty result stays empty.
- Other renders use the saved web text. A [CTA segment](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/email-cta/email-cta-renderer.ts#L19-L39) alone does not set card visibility. A paid invitation can appear in the article while the preheader uses the web text.

The [delivery job](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/batch-sending-service.js#L630-L669) uses [one render](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L473-L523) when the email has no divider or segmented cards. In that case even a free recipient gets the web preheader for an unrestricted document. The [Worker](../../apps/worker/src/posts/email.ts) applies the same choice per recipient using the saved HTML, [original tree](../../apps/worker/src/posts/lexical.ts) and [CTA content](../../apps/worker/src/posts/email-cards.ts). It resolves marked helpers after truncation and before link tracking. The article still follows the selected email audience.

## Paired results

The [reference tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/email-service/email-renderer.test.js#L2037-L2195) cover excerpts, gated text, restricted cards and stored text. The [Admin comparison](../../packages/parity/test/newsletter-preheaders.test.ts) exercised 27 previews of 14 drafts. The [saved-rendering case](../../packages/parity/test/stored-rendering.test.ts) added two more previews. The [delivery test](../../packages/parity/test/newsletter-preheader-delivery.test.ts) inspected six submissions independently of Admin. The finished comparisons failed on 14 preheaders in an offline build of `7d04673`. Nine differed in the new preview test, one after a metadata edit and four in captured mail.

| Case | Ghost 6.85.0 and corrected Worker |
| --- | --- |
| Public post with a paid CTA | Paid article contains the CTA. Free and unfiltered articles omit it. All three preheaders contain just the two web paragraphs. |
| File | Free preview contains the email table text with the draft URL. Paid and unfiltered preheaders contain the web filename, size and download label. |
| Card visibility | A web-only callout and a free-only callout force regeneration, including for paid readers who see neither. A web-only card by itself leaves the paid preheader empty. An unrestricted callout retains web text. A restriction on an inline descendant forces regeneration. |
| Paid post and tier | Free readers see only the introduction before the divider. Paid readers with the matching tier get web text including the protected paragraph. A different paid tier sees the paid invitation above the divider and no protected text in the preheader, HTML or plaintext. |
| Excerpt, fallback and length | Both explicit audiences use the excerpt. An email-only invitation with no web text gives the title fallback. At 500 units, free includes the email note and 493 letters. Paid includes 499 letters and the next character. Marked first names resolve in both the web preheader and the excerpt. |
| Saved rendering | After a title edit both articles show the editable version. The free preheader follows that article. The paid preheader retains the earlier web text. |
| Shared, paid CTA and paywall editions | Each went once to the free and complimentary subscribers, never to the unsubscribed member. Both shared preheaders use the web paragraph. A paid CTA or divider gives the free preheader the email-only note. Paid preheaders omit that note and include the protected web paragraph only in the paywall edition. |

[Tracked media tests](../../apps/worker/test/newsletter.test.ts) retain direct links in the free preheader of a segmented edition and check the stored player text for a shared edition. In both cases tracked destinations reach the article and plaintext. Seven additional free-only local submissions per target covered audio and video with and without a paid CTA, an empty CTA, a blank segment and an unrecognized segment. The original Worker differed on the two shared players, the empty CTA and the unrecognized segment. All seven preheaders now match after replacing the fixture origin.

## Independent review and remaining differences

Independent code review checked the source choice, tier denial, card metadata, CTA presence, marked helpers, captured messages and direct media links. It found no blocker for these cases and suggested the earlier-rendering control above. A separate evidence review reconciled the changed results, restored runs, additional media cases and the saved-rendering test. There was no interface layout change. No inbox, hosted provider, custom design, localization or general card visibility claim follows from these comparisons.

### G03e · Mixed visibility fields

Use a public paragraph, an email-only note and a button. Give the button a public `visibility.web` with `nonMember: true` and `memberSegment: "status:free,status:-free"`. Omit `visibility.email`. Compare the article and preheader for free, paid and unfiltered previews. The [legacy migration](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L141-L205) and [node import](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250) treat omitted and explicit flags differently.

| Other fields inside visibility | Ghost | Worker |
| --- | --- | --- |
| `showOnEmail: true`, `segment: "status:free,status:-free"` | No email preview shows the button | All three include the button and its label in the preheader |
| `segment: "status:free"` with no flag | All three show the button | Only free shows the button |
| `showOnEmail: true`, `segment: "status:free"` | Only free | Only free |
| `showOnEmail: false` with the free segment, or true with an unknown segment | Button omitted in all previews | Button omitted in all previews |

Keep G03e open for the mixed fields. Check actual delivery and supported conversions before changing who receives the button. These observations concern the card itself as well as its preheader. They do not change the CTA defaults verified in #81.

### G08b · Helpers and template output

In an ordinary paragraph, `Welcome %%{first_name}%% and {name}` produces a preheader with the example first name and a literal second token on both publications. Ghost also replaces the marked token in the article. The Worker keeps it literal there. The [footer spacing](G03b-email-cta.md#g08b--paid-preheaders-and-footer-spacing) and [malformed personalized hostname](G03b-email.md#g08b--malformed-personalized-hostnames) differences remain separate. No exception was granted.

## Reproduce

Follow the [workspace](../../docs/workspace.md), [reference](../../docs/reference.md) and [local delivery](../../packages/parity/README.md#compare-newsletter-delivery) instructions. Use no live provider bindings. To reproduce the original failures, export `7d04673` separately, copy only the three comparisons from this batch into its parity test directory and run them against that build without changed mode. The preheader tests use ports 37200, 37300 and 37301 on Ghost.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts test/stored-rendering.test.ts --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-preheaders.test.ts test/newsletter-preheader-delivery.test.ts test/stored-rendering.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-delivery.test.ts test/newsletter-analytics.test.ts test/mobiledoc-email-cta.test.ts test/mobiledoc-email.test.ts test/mobiledoc-files.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-video.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-buttons.test.ts test/mobiledoc-images.test.ts test/restricted.test.ts test/paragraph-api.test.ts test/list-api.test.ts test/alignment-api.test.ts test/nested-list-api.test.ts test/rich-card-api.test.ts --testTimeout=420000 --reporter=verbose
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

Both publications caught five deliberate changes. The controls added a paid invitation to a preview and a protected phrase to the free delivery, then substituted the editable text for the saved paid preheader and two saved web responses. Both passed after restoration.

## Verification

Both publications passed 21 distinct shared cases. The Worker also passed the delivery retry and lost receipt case skipped on Ghost. All 25 audit observations matched, including the public API protocols, listing caps, two draft writes, uploaded archives and private setting readback.

The Ghost tag, reference smoke and shutdown, frozen install, build, typecheck, lint and formatting passed. Vite retained its large chunk warning. All 98 Worker, 172 D1 and 126 migration tests passed. Inventory and manifest verification and the release index passed. The original 37 scenarios still cover 359 operations in 66 files. Remediation adds 220 operations in 60 files. No whole group or broader G08b completion is claimed.
