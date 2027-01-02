# Download the active routing files

2 January 2027 · [#349](https://github.com/lukonik/ghostflare/issues/349) · [G11a](../gaps.md#g11) · Requires #314 and #334

**Both sites now return a complete routing ZIP before and after redirect replacement.** The [original comparison](G11a-site-export-routes.md) passed in strict mode on Ghost 6.85.0. After [#334](G12e-temporary-redirects.md), the unchanged Worker still returned seven 404s. The two routes reads, empty selection, Editor refusal, abandoned request and two complete downloads now match.

## Permissions and storage

Ghost checks [settings access](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/settings.js) separately from [export permission](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/exports.js). Before changing the Worker we measured new staff sessions, personal tokens and an integration. The [dispatcher](../../apps/worker/src/worker.ts) authenticates first. The [handler](../../apps/worker/src/route-export.ts) checks the current role before reading a title or redirect object.

| Actor | Default routes YAML | Routes ZIP | Explicit empty selection |
| --- | --- | --- | --- |
| Owner or Administrator, session or personal token | 200 | 200 | 422 ValidationError |
| Super Editor, Editor, Author or Contributor, session or personal token | 200 | 403 | 403 |
| Integration | 200 | 403 at the token check | 403 |
| Guest | 403 | 403 | 403 |

Every denial had the expected NoPermissionError message and no attachment, archive signature or routing text. The test reused one personal key through role changes. All checks required private, no-store responses without invalidation. ZIP responses also had no-transform.

The settings attachment matches the [default file](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/route-settings/default-routes.yaml) at 130 bytes with LF endings. The [redirect download](../../apps/worker/src/redirects.ts) and ZIP share the active object. With no object both return the default empty mappings. A supported replacement removed its input comment and supplied the same current rule to both reads. The [pinned exporter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/exporter/site-exporter.ts) supplies two files for routes. The Worker uses the installed ZIP writer after both reads succeed.

## Reproduce

Use [disposable local sites](../../packages/parity/README.md) with Chrome and captured mail. Leave PARITY_TARGET unset. Run first with PARITY_WORKER unset, then after `pnpm build` with PARITY_WORKER=1. To see the earlier seven differences use the unchanged comparison at f3c3686 before applying this change.

~~~sh
pnpm parity test/site-export-routes.test.ts --mode strict
pnpm parity test/site-export-routes.test.ts --mode changed-archive
pnpm parity test/site-export-routes.test.ts --mode changed-denial
pnpm parity test/site-export-routes.test.ts
pnpm parity test/redirect-yaml.test.ts test/editorial-permissions.test.ts test/settings-api.test.ts
pnpm --filter @ghostflare/worker exec vitest run test/route-export.test.ts test/redirects.test.ts
~~~

On each site the [comparison](../../packages/parity/test/site-export-routes.test.ts) cancelled a 200 body before reading it, then fully read single and repeated selections in each round. Every archive contained exactly one routes.yaml and one redirects.yaml. Counts, names, uncompressed sizes, CRCs and bytes matched the attachments. The draft was unchanged. The copied first byte and the Editor status each failed independently. Strict and restored runs passed. Comma duplicates and padded case variants worked. Unknown media and empty items within the tested lists returned 422.

## Review and limits

Independent review checked the role boundary, selection parser and shared object. The [focused checks](../../apps/worker/test/route-export.test.ts) cover no reads on denial, no partial archive for omitted or mixed components, and no attachment or private error detail after a failed title, object or body read. A fresh retry reads the current object. The private 500 is a Worker safeguard. Fault behavior on Ghost remains unverified.

The size bound depends on the sole redirect uploader enforcing 16 KiB of input and 64 rules. The fixed routes file covers only default routing. The UTC date and tested Latin title slugs agree. For a Chinese title Ghost produced the prefix `ni-hao-shi-jie.` and the Worker produced no prefix. Keep transliteration open. A small response may already be buffered when the client cancels. Large transfers, server-side interruption, compression equivalence, custom routes, full and mixed exports, imports, background jobs and hosted storage remain separate.
