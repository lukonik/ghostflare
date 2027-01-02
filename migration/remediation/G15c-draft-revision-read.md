# Read a private draft’s saved versions

2 January 2027 · [#379](https://github.com/lukonik/ghostflare/issues/379) · [G15c](../gaps.md#g15) · Requires [#360](G15c-draft-history.md), #18 and #40 through #11, #30 and #41

**An authorized Admin client can now read the saved revisions of a draft post by ID.** The original Worker stored both versions but omitted the relation. The Worker editor still lacks Post history.

## Access and projection

The [pinned post schema](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/schemas/api-contracts/admin/posts.ts) defines each snapshot. The [revision model](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post-revision.js) removes the writer ID. The [post fields tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/post-fields.test.ts) cover projection. The [permission data](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/permissions/permissions-data.ts) and [capabilities](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/auth/policy/capabilities.ts) distinguish legacy integration credentials from app scopes.

The [HTTP comparison](../../packages/parity/test/draft-revision-read.test.ts) used `GET /ghost/api/admin/posts/{id}/?formats=lexical`. Owner, Administrator, Super Editor, Editor, Author and Contributor each used a session and their own staff key. The role changes were verified through the current user. A legacy Admin integration could read the draft but received 403 when listing integrations. These thirteen credentials received private, no-store JSON with 200 on both sites.

| Include | Observed on both sites |
| --- | --- |
| None | No revision property |
| `post_revisions` | Twelve fields per saved version. No writer ID or author object |
| `post_revisions.author` | Those fields plus a 35-field current staff profile without URL or roles |
| Both | One relation with authors, no duplicate snapshot |

The member and guest each received four private 403 NoPermissionError responses without draft or writer details. The public slug returned 404. The sixty reads covered the same Owner draft. A second Editor draft with a 1,080,000-character text payload retained its own body and writer. After the Owner changed the Editor’s [Comments preference](G15b-staff-comments-api.md) to false, the Editor’s current user read and the Owner’s nested revision read both showed false. Only the requested relations appeared. The saved timestamp uses whole seconds for `created_at` and integer milliseconds for `created_at_ts`.

The [two-version check](../../packages/parity/test/draft-history-preview.test.ts) verified storage independently before and after opening the editor. Both returned the older version first. Neither visit caused a post write. Ghost could preview the older body. Strict Worker mode now reports only the missing Post history control. Ordinary mode verifies its absence.

## Storage and limits

The [Admin detail handler](../../apps/worker/src/posts/admin.ts) uses the existing access checks. The [D1 read](../../packages/database/src/post-revisions.ts) selects ordered IDs against the draft’s saved version. A later recovery copy can be visible here while remaining outside the cutoff for a prior webhook. The [response](../../apps/worker/src/posts/revision-read.ts) streams one snapshot at a time. A removed writer leaves the snapshot without an author. No snapshots gives an empty array. Current storage has no image caption and the field is null.

The [D1 controls](../../packages/database/test/draft-revision-read.test.ts) checked stale and published posts, a second post, a later recovery copy, deleted writers, unchanged public revision, 25 large compressed bodies, rotation and deletion. A replaced draft before selection causes a 409. Losing a selected snapshot during streaming interrupts the read to prevent a silently shortened history. The latter two safeguards have no claimed Ghost concurrency match.

## Reproduce

Use [disposable local publications](../../packages/parity/README.md), a sealed Ghost network without a default route, local mail, Chrome and synthetic credentials. Reserve 28178–28179, 28460, 2733 and 2372–2373. Start with `PARITY_TARGET` and `PARITY_WORKER` unset. Run on Ghost first, then build with `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/draft-revision-read.test.ts --mode strict
pnpm parity test/draft-revision-read.test.ts --mode changed-denial
pnpm parity test/draft-revision-read.test.ts
pnpm parity test/draft-history-preview.test.ts --mode strict
pnpm parity test/draft-history-preview.test.ts --mode changed-order
pnpm parity test/draft-history-preview.test.ts
pnpm parity test/unchanged-draft.test.ts
pnpm parity test/editorial-permissions.test.ts
pnpm parity test/staff-comment-notifications-api.test.ts
pnpm parity test/admin-tokens.test.ts
pnpm parity test/publication-webhooks.test.ts -t "Signed webhook deliveries|Default transport"
~~~

Run `pnpm --filter @ghostflare/database test test/draft-revision-read.test.ts test/posts.test.ts` for the local storage controls. The copied member status and reversed snapshot order failed only their named checks. Both restored comparisons passed. Independent review checked authorization, nested staff data, private headers, retention and webhook separation.

Paired visual review found the same current title, body and saved state. Ghost also showed URL, date, excerpt, feature and Post history controls. Different panel lengths prevent matching the scroll offset. Only Ghost had an older-version preview and Restore. Both editors still showed the current draft on reload.

These results cover draft posts by ID with the exact includes above. Scoped app tokens, fields and mixed includes, other statuses, pages, listing, restore, purge, concurrent changes and hosted capacity remain separate. No schema, write path, grant or exception changed.
