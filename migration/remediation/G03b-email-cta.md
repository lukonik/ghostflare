# G03b · Email calls to action on direct Admin writes

24 December 2026 · [#81](https://github.com/lukonik/ghostflare/issues/81) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [Gap register](../gaps.md#g03)

An author can reopen an email call to action saved through the Admin API, edit the message and button, then publish the web article without revealing the invitation. A free subscriber sees the default invitation. A paid subscriber does not. [Stories 7, 9–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md), [0009](../../docs/adr/0009-render-themes-with-liquidjs.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require this behavior on new post and page writes.

## Source and callers

- The [post model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L790-L845) converts a changed Mobiledoc. The [converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L435) copies the supplied fields. The [node](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/email-cta/EmailCtaNode.ts#L4-L17) declares separate HTML and button targets for [URL transformation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/lexical.js#L147-L168). The Worker [expands both fields](../../apps/worker/src/posts/card-html.ts) on changed input.
- Ghost [applies defaults on import](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L153-L159). The [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/email-cta/email-cta-renderer.ts#L20-L70) and [tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/renderers/email-cta-renderer.test.ts#L27-L149) distinguish the web, blank cards, hidden buttons, dividers and alignment. The [newsletter service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L617-L647) filters the cards before selecting the preheader. The Worker [selects the audience and builds the card](../../apps/worker/src/posts/email-cards.ts), then [resolves the links](../../apps/worker/src/posts/email.ts) and [preserves the text boundaries](../../apps/worker/src/posts/plaintext.ts).
- The [Koenig node](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/src/nodes/EmailCtaNode.tsx#L18-L102) hides insertion by default but loads the nested editor for an existing card. The [upstream editor tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/koenig-lexical/test/e2e/cards/email-cta-card.test.ts#L48-L85) and [paired browser comparison](../../packages/parity/test/mobiledoc-email-cta-editor.test.ts) exercise the saved card. No insertion command was added.

## Paired results

The [original Worker](https://github.com/lukonik/ghostflare/tree/866b8a19712eaad83e1b75d7fa892b03fe60994f) showed a card with `segment: ""` in paid and unfiltered previews. It retained relative site URLs, used a bare link for the button and rejected nullable fields. The [API comparison](../../packages/parity/test/mobiledoc-email-cta.test.ts) failed on those differences. Four editor assertions failed on relative links. Four [focused tests](../../apps/worker/test/newsletter.test.ts) failed before correction. The [shared workflow](../../packages/parity/legacy-email.ts) also exercises the earlier [email-only case](G03b-email.md).

| Operation | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Owner creates and renames a 0.3.1 post and page | 201 then 200. Fresh reads contain the supplied CTA fields, null Mobiledoc and only the two public paragraphs in web HTML, text and excerpt | Same. A button with both fields but no enabled flag stays hidden in the newsletter |
| Integration replaces the body with 0.3.2 cards | Empty and incomplete cards keep their fields. Both site links become absolute with repeated slashes folded. The button query, HTML entity, fragments, document-relative link and empty segment survive | Same on the integration response and staff read |
| Owner submits a stale revision, then a missing card reference | 409 with the changed Lexical field and server revision, then 422 for invalid Mobiledoc | Same errors. Each subsequent read retains the winning title, document, rendering, status and revision |
| Read UUID previews, public slugs and keyed Content slugs before and after publication | UUID returns 200. Both slugs change from 404 to 200. No raw response contains the CTA text or links. Published Content omits both editor fields | Same for posts and pages. Publication retains the editable document |
| Preview a draft and published post as a free subscriber | Jamie sees a bold link, a centered invitation and a button-only follow-up with an `align="left"` table. Both full-width tables center the link in its cell. Two rules surround the first card. The second has none. Both buttons have a spacer. The relative destination resolves against the UUID or slug in the message | Same article structure, title attribute, links, helper cleanup, preheader and article text. The relative link stays relative in the preheader |
| Preview the same post as paid or without a status | Both the default and explicit empty segment select free subscribers. Only the public paragraphs remain | Same before and after publication, including the preheader |
| Write a CTA-only Lexical draft | Nullable and missing properties are preserved. Empty HTML adds no rules. Whitespace alone keeps two rules. An unknown helper retains its delimiters. The web body and excerpt are null | Same, including the title and dash fallback for the preheader |
| Owner edits a converted post in Koenig, saves, reopens and publishes | Edited button label and sentence, bold text, site links, rules and free audience survive. The newsletter shows the edits. The article contains only the public paragraphs | Same. The web-only publication creates no email and leaves the local mailbox count unchanged |

Worker tests also checked that a paid recipient's message and tracking list omit blank-segment CTAs. A free recipient's personalized button stays direct while a separate shared link can be tracked. The URL checks run on the original and decoded destination even for a hidden button. These are local renderer tests.

## Independent review

The first 54 exploratory draft pairs covered omitted and nullable fields, blank and explicit segments, button visibility, left, center and right alignment, inline helpers, entities, link schemes, queries and fragments. Ghost saved all 54. The original Worker differed on 52, including 11 refusals. All 54 now agree on the compared save fields, web output and free previews. The paid control below had a separate preheader difference.

The reviewer requested a final button-only card without rules. Another 57 pairs placed 19 variants first, last or twice together. All compared free preheaders and article markup agreed. The last button contributes two trailing newlines to the preheader. The [focused test](../../apps/worker/test/newsletter.test.ts) retains that boundary and the 500-character cutoff before helper substitution. Review compared the saved CTA, status, web HTML, plaintext, excerpt, decoded preheader, article markup and text between public paragraphs when both were present. The comparison normalized fixture origins, UUIDs, individual unsubscribe parameters, outer template markup, inline styles and whitespace between tags. It did not require byte-identical email templates.

Independent code review found no remaining blocker for these writes. Desktop review compared 1280 × 800 reopened editors and full-page Source captures. The envelope, audience label, rules, bold text, pink link and updated button align within about one pixel. The Worker lacks the visible Add feature image control and has minor header differences. Both public pages omit the CTA. The Worker capture includes a discussion section that shifts the subscription area and footer down about 394 pixels. The cause remains unverified.

### G08b · Paid preheaders and footer spacing

A paid preview reproduced the [earlier preheader observation](G03b-files.md#g08b--paid-preheaders). Put a CTA with `segment: "status:-free"`, a short paragraph and a complete enabled button between two public paragraphs. Leave the custom excerpt empty and request `member_status=paid`. Both newsletters include the CTA in the article. Ghost uses only the two web paragraphs in the preheader. The Worker also includes the CTA. The [preheader selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259) tests [card visibility](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L65-L97) separately from the CTA segment. Compare a restricted card and a custom excerpt before changing this rule.

The complete plaintext templates also differ before the Comment footer link. End the draft with an enabled button and no rules after a public paragraph. Ghost has 24 newlines after the destination and the Worker has four. With just a whitespace-only CTA and no rules after the paragraph, the counts are 22 and two. Both cases leave the same two-line difference between the controls. Keep full-template whitespace under G08b.

Existing legacy rows, other card families, audience changes, repeated preview dividers and nested access rules remain open. Focused toolbar appearance, mobile editing, customized newsletter designs, inbox presentation and hosted behavior were outside the comparison. No exception or whole-group completion was granted.

## Reproduce

Use the [workspace](../../docs/workspace.md) and [reference](../../docs/reference.md) instructions. The two new cases deliberately alter post and page Content responses, a newsletter destination, a paid message and the Source page. The shared email-only case changes two Content responses and a newsletter link. Expect all eight failures in changed mode. Captures remain local under `packages/parity/test-results/mobiledoc-email-cta-editor/`.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-email-cta.test.ts test/mobiledoc-email-cta-editor.test.ts test/mobiledoc-email.test.ts --testTimeout=420000 --reporter=verbose --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-email-cta.test.ts test/mobiledoc-email-cta-editor.test.ts test/mobiledoc-email.test.ts --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/mobiledoc-cards.test.ts test/mobiledoc-cards-editor.test.ts test/mobiledoc-images.test.ts test/mobiledoc-callouts.test.ts test/mobiledoc-buttons.test.ts test/mobiledoc-files.test.ts test/mobiledoc-audio.test.ts test/mobiledoc-video.test.ts test/mobiledoc-email-editor.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-delivery.test.ts test/newsletter-analytics.test.ts test/stored-rendering.test.ts test/unchanged-draft.test.ts test/paragraph-api.test.ts test/alignment-api.test.ts test/list-api.test.ts test/nested-list-api.test.ts test/rich-card-api.test.ts test/pages.test.ts test/admin-client-input.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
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

## Verification

Both implementations caught the eight deliberate differences and passed the three restored comparisons. Both passed 25 additional shared comparisons, including newsletter delivery and analytics with local receivers. The Worker also passed its delivery retry and unknown outcome case, which Ghost skips. An initial port collision with a disposable editor mailbox was resolved by assigning separate ports. All 25 content observations agreed, including both draft types, public protocol headers, capped listings, uploaded theme pagination and the privacy readback.

The Ghost 6.85.0 tag, checkout, reference smoke and shutdown, frozen install, build, typecheck, lint and formatting passed. Vite retained the existing large chunk warning. All 96 Worker, 172 D1 and 124 migration tests passed. Inventory, manifest regeneration and verification and the release index passed. The 37 original scenarios cover 359 operations in 66 files. Remediation now covers 215 additional operations in 58 files.
