# Backup replacement refusals

2 January 2027 · [#359](https://github.com/lukonik/ghostflare/issues/359) · [G11c](../gaps.md#g11) · Requires #40 and #43

**Ghost retained the original draft in the backup while the newer draft remained live.** On the Worker both authenticated requests returned empty 404 responses. There was no successful initial backup to read back.

The [pinned backup tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/backup.test.js) exercise Owner and Editor access. The [db endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/db.js) checks the basename before calling [backup and readBackup](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/db/backup.js). The [Worker router](../../apps/worker/src/worker.ts) has no corresponding authenticated handler.

## Results

The [comparison](../../packages/parity/test/backup-refusal.test.ts) used a synthetic SQLite publication and an independent local Worker. The Owner saved draft A, requested a backup with a constant plain basename, then changed the live title to B. The Editor and guest separately requested the same name. The test followed no redirects and compared paths and snapshot bytes privately.

| Request | Ghost | Worker |
| --- | --- | --- |
| Owner POST | 200, private JSON with one filename and no attachment | Empty 404, no cache or content metadata |
| Owner snapshot GET | 200, private JSON attachment with draft A only of the two markers | Unreachable |
| Editor POST | 403 NoPermissionError for backup | Empty 404, no cache or content metadata |
| Guest POST | 403 NoPermissionError, authorization failed | Same |

Each 403 had private no-store caching, JSON and no attachment, redirect, filename, path or draft marker. Neither empty response included an attachment or redirect. After each refusal Ghost returned the original snapshot byte for byte, including A and excluding B. The fixture inventory contained one backup at teardown. Both sites returned B in the live draft reread.

## Reproduce

Use the [local harness](../../packages/parity/README.md) and fresh disposable publications. Leave `PARITY_TARGET` unset. Run on Ghost 6.85.0 with `PARITY_WORKER` unset first, then on the local Worker after `pnpm build` with `PARITY_WORKER=1`. Use disposable local data only, the synthetic invitation mailbox and loopback ports 28147–28148. Never use an existing publication. Keep all backup content private.

~~~sh
pnpm parity test/backup-refusal.test.ts --mode strict
pnpm parity test/backup-refusal.test.ts --mode changed-snapshot
pnpm parity test/backup-refusal.test.ts --mode changed-guest
pnpm parity test/backup-refusal.test.ts
pnpm parity test/admin-tokens.test.ts test/title-only-drafts.test.ts
~~~

Strict mode expects Ghost on both sites. The first mutation changes the copied original marker after Editor refusal or the empty flag on the missing Worker response. The second changes the copied guest status.

Ghost passed strict mode. The Worker differed on the Owner status, Editor status and the Editor response’s cache and JSON headers. Each target caught both mutations separately, then passed the restored comparison and four adjacent token and draft tests.

## Review and limits

Independent review checked the separate Owner, Editor and guest results, response metadata, private byte comparison and live draft rereads. No Worker snapshot was available to inspect.

The Worker omission establishes neither backup permission nor a storage outcome. Import, real backups, retention policy, media, maintenance and other export paths are outside this check.
