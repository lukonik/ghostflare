# G03e and G06b · A button with no email object

25 December 2026 · [#104](https://github.com/lukonik/ghostflare/issues/104) · [Card audiences](../audit/follow-ups.md#g03--editing-and-conversion) · [Reader access](../audit/follow-ups.md#g06--reader-access-and-caching)

**Removing only the email object made a paid button public on Ghost 6.85.0.** The saved Lexical still specified paid web readers. Ghost also included the link in the free subscriber’s newsletter. The [Worker at 997c696](https://github.com/lukonik/ghostflare/commit/997c696ff4cc9d73082238c85db629935b009529) rejected that edit and retained the paid revision. This batch verifies the difference. It leaves the product unchanged.

## Scope and source

[Stories 7, 10, 12, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0005](../../docs/adr/0005-verify-against-a-fixed-ghost-release.md) and [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) require checking the editable document, the write contract and the content each audience receives.

1. The Owner saves a top-level button on a public post or page. The paid control uses the settings below. The next request removes the entire `email` object and sends the last acknowledged revision. Neither request supplies legacy flags.

   ```json
   {
     "web": { "nonMember": false, "memberSegment": "status:-free" },
     "email": { "memberSegment": "status:-free" }
   }
   ```

2. Ghost [generates HTML separately from Lexical](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L823-L861). The [pinned test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/test/utils/visibility.test.ts#L35-L38) classifies missing email as legacy. When Koenig [imports the node](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/generate-decorator-node.ts#L236-L250), [legacy conversion](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/utils/visibility.ts#L147-L206) defaults both channels to everyone in the absence of the old flags. This replaces the explicit web setting in the rendering copy. The [button renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/button/button-renderer.ts#L17-L29) uses that copy for both formats.
3. The [Worker validator](../../apps/worker/src/posts/lexical.ts) requires an email segment alongside a restricted or unrecognized web audience. The public web default can omit it. [Earlier checks](G03e-unknown-web-buttons.md) cover unrecognized strings with complete settings. [Legacy settings without either flag](G03e-no-legacy-flags.md) have no explicit web restriction.

## Published edits

The [Admin comparison](../../packages/parity/test/rich-card-api.test.ts) published four posts and four pages on each site. Each had a distinct label and destination, with the button as its entire body. All creates returned 201. The table shows each setting on both types. The email audience started as paid.

| Web setting | Before editing on both sites | Ghost after removing email | Worker after removing email |
| --- | --- | --- | --- |
| Guests off, `status:-free` | Paid marker in Admin. Guests received two line breaks in keyed HTML and text. | 200, public link | 422, paid marker retained |
| Guests off, empty segment | Hidden. Null HTML and excerpt, no plaintext field | 200, public link | 422, still hidden |
| Guests on, `status:gold` | Hidden even from guests. Null HTML and excerpt, no plaintext field | 200, public link | 422, still hidden |
| Guests on, `status:free,status:-free` | Public link | 200, public link | 200, public link |

All accepted edits kept the submitted web object without adding an email object. Staff saw an ordinary button in HTML and its label in plaintext and excerpt. The keyed slug response included the attributed link. Each 422 returned `ValidationError`. Fresh reads preserved the prior Lexical, web HTML, text, excerpt, published status and timestamp. The anonymous Source and keyed URLs were read twice before and twice after each attempt. The second local Worker reported a cache hit on repeated Source requests.

The first run reused the same label on every record. The raw responses for two hidden controls contained that label even though the keyed bodies omitted it. Giving each fixture a distinct label and URL isolated the results without weakening the whole-response check.

## Reader access

The [reader comparison](../../packages/parity/test/web-button-visibility.test.ts) uses a paid button between two paragraphs. It checks a complete draft and a separate draft after the [same attempted edit](../../packages/parity/newsletter-buttons.ts). It rereads the saved document and publishes the acknowledged revision. Two readers start free. One gains a complimentary subscription and then loses it.

| Surface | Complete paid control on both | Ghost after edit | Worker after refusal |
| --- | --- | --- | --- |
| Anonymous, free and paid draft simulations | Only paid sees the link | All three | Only paid |
| Guest and two members on the live article | Only the member while the grant is active | Everyone, including after revocation | Only the member while the grant is active |
| Homepage, live descriptions, feed, keyed slug and browse | Anonymous output omits the button. Live descriptions follow the viewer. | Public label, with destination in the feed and full HTML | Same as the complete control |
| Keyed search | Ghost includes the restricted label. Worker omits it. Neither includes the destination. | Public label only | Neither label nor destination |

Repeated requests covered the raw response and the article DOM, plus keyed projections with and without a member cookie. The cookie did not change the keyed results. The [earlier search and draft metadata differences](G03e-web-buttons.md#open-differences) remain open. Ghost returned filtered draft descriptions. The Worker omitted them.

## Newsletters

The [preview check](../../packages/parity/test/newsletter-button-visibility.test.ts) uses an email-only note to distinguish a preheader built from email HTML from one using stored web text. Each site produced nine previews.

| Draft | Free preview | Paid preview | Unfiltered preview |
| --- | --- | --- | --- |
| Complete paid button on both sites | Hidden | Visible | Hidden |
| Paid edit accepted by Ghost | Visible | Visible | Visible |
| Paid edit refused by the Worker | Hidden | Visible | Hidden |
| Separate public web button created without email on both sites | Visible | Visible | Visible |

With complete paid settings, preheaders included the opening and note, plus the direct link only when visible. The Worker kept this result after refusal. On Ghost after acceptance, and on both public controls, the free preview included the note and link. Paid and unfiltered previews used the opening and button label from the web text. This follows [Ghost’s preheader selection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236-L1259).

The [loopback delivery check](../../packages/parity/test/newsletter-preheader-delivery.test.ts) sent a complete paid control and a second edition after the attempted edit. Each publication submitted four messages. The free and complimentary subscribers received both editions. The unsubscribed member received neither.

- In the control edition, only the complimentary subscriber received the button. The Worker repeated this selection after refusal. Hidden copies omitted the label and destination from HTML and plaintext.
- In Ghost’s edited edition, both recipients received the link. Both preheaders used the opening and label. Each visible link matched between HTML and plaintext. Three local redirects on Ghost and two on the Worker returned 302 to the attributed destination. No external link was followed. The separate public control was previewed only.

## Access decision

**Needs a maintainer decision.** Following Ghost’s legacy conversion would accept the six refused edits and expose the previously restricted or hidden links to guests. It could also add a paid link to a free subscriber’s message. Keeping the 422 requires clients to supply both objects and needs approval as a compatibility exception. The [rulebook](../rulebook.md#when-an-operation-may-be-unsupported) prohibits silently widening access. No exception was approved. Clients can keep both audiences explicit today.

## Review and verification

Independent code review traced the actual saved revision into publication, previews and local delivery. The review prompted a matching paid control for the reader comparison and a distinction between the public preview and the restricted edit. The checks cover new top-level buttons without legacy flags. Other incomplete settings, nested cards, editor controls, gift access and hosted caches remain untested here.

Independent visual review covered 14 desktop article pairs in `packages/parity/test-results/web-button-paid-both/` and `web-button-missing-email/`. All seven complete controls agreed. After the attempted edit, both sites showed the button to the complimentary member. The other six Ghost crops showed the button at 1280 × 192. The Worker omitted it and moved the closing paragraph up, giving a 1280 × 83 crop. Where visibility agreed, placement matched. Worker lettering appeared slightly heavier. The second guest capture replaced the first. The crops exclude mobile layout, navigation, focus and the draft interface.

Both targets detected the deliberate changes in all five new tests. The changes affected page HTML, browse excerpts in both reader cases, free preview links and a free recipient’s preheader. The changed inputs are disposable copies. All 17 selected tests across four files passed on each target after restoration. They check the observed difference explicitly. A passing comparison does not certify equal access.

The pin, smoke check and shutdown, frozen install, build, typecheck, lint, formatting, 179 database tests, 123 Worker tests and 169 migration checks passed. Vite warned about large chunks. The [content audit](../audit/content.mjs) matched on all 25 observations. Twelve keyed resources returned 200 on GET and HEAD, the missing offer returned 404, and all 13 returned 204 on OPTIONS with wildcard origin on all methods. Three limit reads returned 200, both draft writes returned 201, all five archive checks agreed including the 404 on page 999, and the privacy flag persisted after a 200 update.

Inventory and manifest checks covered 10,202 paths in 69 groups. The release audit retained 95 proposals, 37 original scenarios, 359 operations and 66 comparison files. Remediation now covers 469 additional operations and 68 additional files. This verification added nine operations across two groups and reused four comparison files.

## Reproduction

Use the [workspace](../../docs/workspace.md), [Ghost reference](../../docs/reference.md) and [isolated mail setup](../../packages/parity/README.md#compare-newsletter-delivery). Run from the root with `PARITY_TARGET` unset. Only the changed run should fail.

```sh
pnpm install --frozen-lockfile
node reference/checkout.mjs
docker compose -f reference/compose.yaml up -d --wait
node reference/smoke.mjs
docker compose -f reference/compose.yaml down
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/rich-card-api.test.ts test/web-button-visibility.test.ts test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'missing email object|paid-only with a paid email' --mode changed --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/web-button-visibility.test.ts test/rich-card-api.test.ts -t 'paid-only with a paid email|missing email object|paid-only web buttons|unknown web segments on|A paid-only button' --testTimeout=420000 --reporter=verbose
  PARITY_WORKER=$target pnpm parity test/newsletter-button-visibility.test.ts test/newsletter-preheader-delivery.test.ts -t 'missing email object|Paid web buttons|unknown web|no legacy flags|Button audiences in delivered mail' --testTimeout=420000 --reporter=verbose
done
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @ghostflare/database exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
pnpm --filter @ghostflare/worker exec vitest run --maxWorkers=1 --testTimeout=240000 --hookTimeout=240000
node migration/audit/content.mjs
node migration/inventory/generate.mjs
node migration/manifest/generate.mjs --write
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```
