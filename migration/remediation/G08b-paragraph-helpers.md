# G08b · Marked greetings in newsletter paragraphs

24 December 2026 · [#84](https://github.com/lukonik/ghostflare/issues/84) · [Original observation](G08b-preheaders.md#g08b--helpers-and-template-output) · [Audit proposal](../audit/follow-ups.md#g08--newsletters-and-jobs) · [G08](../gaps.md#g08)

## Decision and source

A newsletter editor can use `Welcome %%{first_name}%% and {name}` in an ordinary paragraph. In the example preview the article and preheader should both say `Welcome Jamie and {name}`. Only the marked token changes. The draft stays editable and the web rendering keeps the original text. [Stories 7, 12, 13 and 18](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0003](../../docs/adr/0003-target-cloudflare-workers.md), [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require these behaviors.

Ghost 6.85.0 [applies post access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L598-L644) and [identifies marked helpers](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L978-L1124) in the rendered HTML. It [prepares the plaintext template](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L798-L837) before inserting values. The [preview](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L552-L598) uses an [example subscriber](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-service.js#L478-L500). The [sending service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/sending-service.js#L230-L246) supplies each recipient's values, including an empty string for an absent name. The [Mailgun adapter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/mailgun/mailgun-recipient-variables.ts#L27-L68) escapes member data in HTML and keeps it literal in plaintext. See the pinned [renderer tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/services/email-service/email-renderer.test.js#L158-L244) and [adapter tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/lib/mailgun/mailgun-recipient-variables.test.ts#L42-L86).

The Worker [identifies ordinary paragraphs](../../apps/worker/src/posts/lexical.ts) containing marked helpers. After access selection and link processing, the [email renderer](../../apps/worker/src/posts/email.ts) applies the [existing values and fallbacks](../../apps/worker/src/posts/email-cards.ts) to text nodes and separately to [normalized plaintext](../../apps/worker/src/posts/plaintext.ts). The HTML serializer escapes inserted text. Email cards already have their own substitution pass. The [preheader](G08b-preheaders.md#selection-rule) still counts the original markers toward the 500-unit limit.

## Paired results

On the [unchanged Worker](https://github.com/lukonik/ghostflare/tree/52cb6da038c8b8d9281e7a4c30c16a1cc39e344c), the new checks failed in the visible article and plaintext for all three previews and all four submissions. The seven preheaders already matched. The [Admin test](../../packages/parity/test/newsletter-paragraph-helpers.test.ts) saves one paid draft as Owner, previews it three ways and reads it back. The [delivery test](../../packages/parity/test/newsletter-preheader-delivery.test.ts) submits a shared edition and a paid edition to the isolated receiver.

| Comparison | Ghost and corrected Worker |
| --- | --- |
| Saved draft | Both the creation response and the fresh read preserve the submitted Lexical children, the divider and the web HTML with literal markers. |
| Free, paid and unfiltered previews | First names expand twice in the same paragraph. A marker split across adjacent unformatted leaves resolves. A bold full name stays bold. Bare braces and the unknown marked helper remain literal. The free preview omits the protected greeting in the article, plaintext and preheader. The other two show it. |
| Shared and gated deliveries | Each edition reaches the free and complimentary subscribers once. The unsubscribed member receives neither. Each subscriber sees only their own address and status. Only the complimentary recipient gets the paragraph behind the divider. The email-only note enters the free preheader of the gated edition. |
| Named and unnamed subscribers | The named reader sees the first name and full name with an ampersand. The message escapes it in HTML. The unnamed reader gets the two quoted fallbacks. With no fallback, both spaces around the empty name survive in plaintext. |

## Independent review and limits

Independent code review suggested checking an unnamed subscriber with no fallback. In the first correction the Worker reduced `Hello  there.` to `Hello there.` in both free plaintext messages. The HTML and preheader retained both spaces. Moving substitution after whitespace cleanup fixed the two failures. Re-review found no blocker for these greetings.

The [Worker tests](../../apps/worker/test/newsletter.test.ts) cover the preheader cutoff, an inline link label and destination, an absent name and a name containing markup and another helper. The inserted name stays literal in a paragraph and an adjacent email card. No Admin layout changed. This comparison does not establish behavior for helper tokens inside URLs, tokens interrupted by markup, an entire paragraph that becomes empty, other block families, custom designs, translations or inbox presentation. [Malformed hostnames](G03b-email.md#g08b--malformed-personalized-hostnames) and [footer spacing](G03b-email-cta.md#g08b--paid-preheaders-and-footer-spacing) remain open. No live mail was sent.

## Reproduce

Use the [workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md) and [loopback mail fixtures](../../packages/parity/README.md#compare-newsletter-delivery). Leave ports 37300, 37301 and 37600 free for the new Ghost cases. For the original regression, build a separate export of `52cb6da` with only the two parity files from #84 copied over. Select the two greetings tests without changed mode.

```sh
pnpm install --frozen-lockfile
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/newsletter-paragraph-helpers.test.ts test/newsletter-preheader-delivery.test.ts -t 'Paragraph greetings|marked paragraph helpers' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-paragraph-helpers.test.ts test/newsletter-preheader-delivery.test.ts test/newsletter-preheaders.test.ts test/newsletter-button-visibility.test.ts test/newsletter-cards.test.ts test/newsletter-preview.test.ts test/newsletter-roles.test.ts test/newsletter-delivery.test.ts test/newsletter-analytics.test.ts test/mobiledoc-email-cta.test.ts test/mobiledoc-email.test.ts test/paragraph-api.test.ts test/stored-rendering.test.ts test/restricted.test.ts --testTimeout=420000 --reporter=verbose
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

Changed mode restores the literal marker in the paid preview and substitutes the wrong name in the free subscriber's shared message. Both targets failed at the intended assertions. The changes affect only the comparison copies.

## Verification

The 14 files above passed on both publications. Ghost ran 17 shared cases and skipped the Worker-only retry and unknown delivery outcome. The Worker passed all 18. The full Ghost run started with the original fallback comparison. A separate restored run on Ghost passed both new tests with the additional no-fallback assertion. The Worker passed that assertion in its full run. All 25 content audit observations matched.

Independent evidence review checked the original failures, the two altered comparisons, the missing-name control, the Worker results and the four new manifest operations. The release index retains the original 37 scenarios, 359 operations and 66 files. Remediation adds 231 operations and 62 files.

The Ghost pin, reference smoke check and shutdown, frozen install, build, typecheck, lint and formatting passed. A sandbox restriction on Wrangler's log directory cleared on rebuild. Vite retained the large chunk warning. All 102 Worker tests, 172 D1 tests and 129 migration tests passed. The inventory, manifest regeneration and verification and release index passed.
