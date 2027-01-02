# Disable and restore a paid discussion

2 January 2027 · [#407](https://github.com/lukonik/ghostflare/issues/407) · [G06f](../gaps.md#g06) · Requires [#392](https://github.com/lukonik/ghostflare/issues/392), [#335](https://github.com/lukonik/ghostflare/issues/335)

**Both sites refused every disabled read and reply with 405. The Worker returned the service reason directly on 28 operations where Ghost put it in the error context.** Six member reply lists already returned the same raw reason on both.

## Access and policy

The [comparison](../../packages/parity/test/comment-access-disabled.test.ts) follows the [service gate](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/comments/comments-service.js), [comment projection](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/mappers/comments.js) and [pinned article access tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/members-comments/post-access.test.js). The Worker checks [comment policy and identity](../../apps/worker/src/comments/index.ts) separately from [projection](../../apps/worker/src/comments/output.ts). A published paid article held one visible question and one answer from different complimentary readers. Only the question author lost access. The Owner then changed comments from all to off and back to all.

At each of five stages the test checked the setting, both identities, the guest, the Owner and the published article. Each viewer requested the question, thread, direct answer and reply list. Before revocation, after revocation and after restoration, all 48 comment reads returned 200. Counts, text, relationships and author IDs persisted. Staff alone received the exact 500-character excerpt. No relation included the private suffix.

After revocation only the retained reader could still read the paid body among the three public visitors. The discussion mount disappeared while disabled. Restoring the policy left the author free. The author's attempts to reply before disabling and after restoration returned 403.

| Disabled requests | Count | Ghost message | Worker message |
| --- | ---: | --- | --- |
| Question or answer | 16 | Cannot read comment | Service reason |
| Thread and staff reply list | 10 | Cannot list comments | Service reason |
| Attempted replies by both readers | 2 | Cannot save comment | Service reason |
| Member route reply lists | 6 | Service reason | Service reason |

The table summarizes the operation names. The test checks the exact MethodNotAllowedError message and context, absence of comment data and private markers, and the unchanged thread after restoration. The service reason is “Comments are not enabled for this site.” Direct errors have a null context. The two disabled snapshots cover 32 reads around the two refused writes.

## Review and limits

Replacing a copy of the revoked author's visible question with null and shortening the restored staff excerpt by one each caused one failure per site. Strict mode retains all 28 differences. Ordinary mode checks the measured Worker errors. Independent review checked each identity and the distinction between disabling comments, [hiding a parent](G06f-hidden-parent.md) and losing article access. [Long excerpts](G06f-long-excerpt.md) remain a separate control. No paid integration, withdrawn article, other staff role or live policy change within an open browser was tested.

## Reproduce

Reserve 28674–28675 and a local inbox. Use a fresh isolated Ghost 6.85.0 site per run with `PARITY_TARGET` and `PARITY_WORKER` unset. Run from the repository root. Then build with `pnpm build`, set `PARITY_WORKER=1` and repeat on disposable local Workers. Keep captures, credentials and responses private.

~~~sh
pnpm parity test/comment-access-disabled.test.ts --mode strict
pnpm parity test/comment-access-disabled.test.ts --mode changed-visibility
pnpm parity test/comment-access-disabled.test.ts --mode changed-excerpt
pnpm parity test/comment-access-disabled.test.ts
pnpm parity test/comment-access-hidden-parent.test.ts
pnpm parity test/comment-access-long.test.ts
pnpm parity test/comment-access.test.ts
pnpm parity test/comments-api.test.ts
~~~
