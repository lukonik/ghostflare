# Direct links after a tracking failure

2 January 2027 · [#367](https://github.com/lukonik/ghostflare/issues/367) · [G10c](../gaps.md#g10) · Requires #355 and #38

**One oversized tagged link now leaves the entire newsletter direct on both publications.** Registrations already made for earlier links survive, even though the reader receives no redirects for that edition.

## Why order matters

The [renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L651-L701) selects and tags eligible links. Ghost [registers redirects](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/link-tracking/link-click-tracking-service.js#L211-L239) in order. The [schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/schema.ts#L2635-L2639) limits the destination to 2,000 characters. [LinkReplacer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/lib/link-replacer.ts#L58-L83) waits for all replacements before changing the HTML and returns the original on error. The [error test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/unit/server/lib/link-replacer.test.ts) covers that behavior.

The [earlier test](G10c-newsletter-link-length.md) reproduced one strict difference for an oversized link between two neighbors. Moving it to the start and end on fresh editions showed that the unchanged Worker registered and tracked both other links in all three cases. Ghost kept only the registrations before the oversized link and sent every destination directly.

The [Worker renderer](../../apps/worker/src/posts/email.ts) now finds the first oversized eligible destination after tagging. It submits only the preceding destinations for registration and formats the original message if that boundary was reached or registration failed. Audience selection, visibility, personalized links, unsubscribe exclusions and URL checks still precede registration. The [delivery switch](../../apps/worker/src/posts/delivery.ts) and [D1 registration limit](../../packages/database/src/newsletter-events.ts) are unchanged.

| Tagged ASCII lengths in order | Message on both targets | Registered test links | Distinct readers |
| --- | --- | --- | --- |
| 80 | Tracked | 1 | 1 |
| 1,999 / 2,000 / 2,000 | All tracked | 3 | 1 |
| 2,001 / 1,999 / 2,000 | All direct | 0 | 0 |
| 1,999 / 2,001 / 2,000 | All direct | 1 | 0 |
| 1,999 / 2,000 / 2,001 | All direct | 2 | 0 |

Each edition reached submitted status with one accepted attempt. The [paired test](../../packages/parity/test/newsletter-link-length.test.ts) verified the labels, order and original direct strings, then matched each local redirect to its registered tagged destination. It visited only loopback paths on the publication origin after checking credentials, fragment, path and member query. Two GETs per tracked placement each returned 302 to the exact destination with redirect following disabled. That counted one click per placement. Every unused registration stayed at zero.

## Reproduce

Use [isolated delivery](../../docs/workspace.md#test-newsletter-delivery) with one synthetic reader, local bulk capture, ports 28179–28180 and 2558–2559, and outbound delivery blocked. Never visit an external destination or replay an accepted submission.

Use the [workspace](../../docs/workspace.md) and [pinned reference](../../docs/reference.md). Leave PARITY_TARGET unset. Run the following commands separately on Ghost with PARITY_WORKER unset, then run `pnpm build` and repeat with PARITY_WORKER set to 1. Keep mail, identifiers, credentials, logs and captures private.

~~~sh
pnpm parity test/newsletter-link-length.test.ts --mode strict
pnpm parity test/newsletter-link-length.test.ts --mode changed-middle
pnpm parity test/newsletter-link-length.test.ts --mode changed-neighbor
pnpm parity test/newsletter-link-length.test.ts
pnpm parity test/newsletter-analytics.test.ts
~~~

Run the focused local controls once.

~~~sh
pnpm --filter @ghostflare/worker exec vitest run test/newsletter.test.ts test/newsletter-events.test.ts
pnpm --filter @ghostflare/database test test/newsletter-performance.test.ts
~~~

Changing the copied middle tracking flag and increasing the first registration’s copied click count failed separately on the middle-oversized edition. Both strict and restored runs passed. The [renderer tests](../../apps/worker/test/newsletter.test.ts) also compared the complete result with direct rendering when registration returned usable redirects. A separate free-reader case put an oversized link behind a paywall. The visible link remained tracked. When registration threw, the message matched direct rendering and the restricted destination stayed out of both HTML and plaintext.

## Review and limits

Independent review checked ordering, direct bytes, redirect safety, reader counts and the unchanged failure and audience boundaries. This covers SQLite and local D1. Other engines, non-ASCII length semantics, placement counts at or above the 200-row cap, scheduling, cancellation, multiple audiences, unsupported schemes and production providers remain separate.
