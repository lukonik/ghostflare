# Temporary same-site redirects

30 December 2026 · [#334](https://github.com/lukonik/ghostflare/issues/334) · [G12e](../gaps.md#g12) · Stories 15, 16, 23 and 26 · Requires [#310](G12e-redirect-yaml.md) and [#314](G11a-site-export-routes.md)

**The last valid file stays active through a denied or invalid upload and a restart.** All ten original differences cleared. The Worker now serves the redirects attachment even though the separate routes and export handlers are missing.

## Accepted rules

Upload a single file in the `redirects` multipart field. The final extension must be `.yaml` in any letter case, with a name before it. The Worker accepts text/plain, text/yaml, application/octet-stream, application/yaml and application/x-yaml. The request limit is 32 KiB, including multipart framing. The UTF-8 file limit is 16 KiB.

~~~yaml
302:
  ^/old/([a-z]+)$: /archive/$1/
  ^/shelf/([a-z]+)$: /book/$1/
  ^/porch$: /yard/
~~~

Use one 302 section with 1–64 unique source rules, two spaces of indentation and a single space after each colon. Each source starts with `^/`, has a literal slug of 1–128 lowercase ASCII letters, digits or hyphens, and ends with `$`. The only optional suffix before that anchor is the lowercase capture shown above. A target uses one local slug and a trailing slash. A capture requires the final `$1/` substitution. The Worker omits blank lines and whole-line comments and writes LF endings. It excludes the ghost, content, members, p, r, private, unsubscribe and public prefixes on either side.

The [Admin routes](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/endpoints/admin/routes.js#L574-L580), [upload validation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/middleware/upload.js), [controller](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/redirects.js), [parser](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/custom-redirects/redirect-config-parser.ts) and [replacement service](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/custom-redirects/redirects-service.ts#L79-L84) establish validation and replacement order. The [Worker handler](../../apps/worker/src/redirects.ts) validates the whole file before one put to `settings/redirects.yaml` in the publication’s THEMES bucket, outside the installed theme prefix. Downloads and eligible public requests read that object. A failed write leaves the existing object in the focused storage test. No uploaded expression runs as code.

## Results

The [paired tests](../../packages/parity/test/redirect-yaml.test.ts) extend the [Admin cases](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/redirects.test.js). The unchanged Worker had six 404s on Owner requests and four slash redirects. Ghost and the revised Worker agreed in ordinary and strict runs.

| Observation | Result on both sites |
| --- | --- |
| Fresh Owner download | 200 with the documentation comment and empty 301 and 302 maps |
| Owner and Administrator sessions and personal tokens | 200 for upload and download. A successful upload returned an empty object and invalidated `/*`. |
| Guest, integration, Editor, Super Editor, Author and Contributor | 403 for both operations. The same staff token followed each role change. |
| First accepted rule | Private, non-storable YAML attachment named `redirects.yaml`. Exactly 37 bytes with the first capture rule and a final LF. No upload comment. |
| Malformed sequence or extra file in the same or another field | 400 with no invalidation. Both extra files produced LIMIT_UNEXPECTED_FILE. |
| Bare `.yaml` filename | 415 with no invalidation |
| After each refusal and restart | Identical attachment. Guest GET on `/old/blue` returned 302 to `/archive/blue/` with public max-age zero. Home returned 200 and `/old/blue2/` returned 404. |
| Uppercase extension replacement | A revised destination, second capture and literal all took effect. HEAD matched GET. A space became %20 and a valueless query flag gained an equals sign. |
| Nonmatching path without a final slash | Normal 301 adding the slash |

The [public dispatcher](../../apps/worker/src/worker.ts) applies the site access gate before matching. The private wrapper overrides public caching. The tested query behavior follows the [redirect manager](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/shared/dynamic-redirect-manager.js#L61-L94). Existing API, preview, media, membership and unsubscribe controls retained their own responses.

The [routes export check](../../packages/parity/test/site-export-routes.test.ts) now verifies the fresh redirects attachment before and after the export sequence on both sites. Ghost still supplied two archives, each with exactly the two active files, matching lengths, CRCs and bytes. The Worker retained seven strict differences. Both routes downloads, empty selection, Editor refusal, abandoned read and both Owner archive requests returned 404. Guest refusal and the saved draft matched. The diagnostic run checks each missing endpoint separately.

## Reproduce and review

Use the [frozen workspace](../../docs/workspace.md) and [disposable reference](../../docs/reference.md) with captured local mail. Leave PARITY_TARGET unset. Run on Ghost first, then build with `pnpm build`, set PARITY_WORKER to 1 and repeat. Reserve 28440, 28442–28443 and 28176–28177 for the two comparisons. Keep tokens, storage state and logs private.

~~~sh
pnpm parity test/redirect-yaml.test.ts --mode strict
pnpm parity test/redirect-yaml.test.ts --mode changed-status -t "Owner redirect"
pnpm parity test/redirect-yaml.test.ts --mode changed-nonmatch -t "Owner redirect"
pnpm parity test/redirect-yaml.test.ts --mode changed -t "Owner redirect"
pnpm parity test/redirect-yaml.test.ts --mode changed-download -t "Owner redirect"
pnpm parity test/redirect-yaml.test.ts
pnpm parity test/site-export-routes.test.ts --mode strict
pnpm parity test/site-export-routes.test.ts --mode changed-archive
pnpm parity test/site-export-routes.test.ts --mode changed-denial
pnpm parity test/site-export-routes.test.ts
pnpm --filter @ghostflare/worker exec vitest run test/redirects.test.ts
~~~

Each altered copy failed its own check for upload status, unrelated status, reopened destination or serialized bytes. Changing the first archive’s routes bytes on Ghost or its missing status on the Worker failed only that observation. Changing the Editor result failed only that denial. Restored runs passed. Retain the [Content protocol control](G12h-content-amp.md), archive-pages, editorial-permissions and settings-api on both targets and private-site on the Worker.

Independent review checked validation before storage, extra files, extensions, role changes, private access and the preserved ZIP checks. The [pinned allowlist](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/shared/config/overrides.json#L221-L230) also permits application/json for a YAML filename. The Worker rejects that media type. Keep this source difference, JSON files, wider YAML, permanent rules, custom routes, collection feeds, exports and permalink precedence open. No hosted storage claim or exception.
