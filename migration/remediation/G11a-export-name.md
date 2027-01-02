# Routing download filenames

2 January 2027 · [#414](https://github.com/lukonik/ghostflare/issues/414) · [G11a](../gaps.md#g11) · Requires #349, #314 and #334

**The Worker drops the Chinese characters from routing ZIP filenames.** The [original comparison](G11a-active-routes.md) found this on a Chinese title. The [new check](../../packages/parity/test/route-export-filename.test.ts) also covers a mixed title, accented Latin letters and restoration of the initial title.

## Attachment names

The [Ghost export endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/exports.js) uses the [filename helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/csv-export-filename.js) to slugify the cached title and add the UTC day. The [exporter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/exporter/site-exporter.ts) supplies the files. The [Worker](../../apps/worker/src/route-export.ts) reads the title, decomposes accents and keeps ASCII slug characters.

Each Owner request selected only routes. The test independently read the saved title at every stage. The table shows the prefix before `ghost.export.YYYY-MM-DD.zip`. The full disposition must match the UTC day just before or just after the download.

| Title | Ghost prefix | Worker prefix |
| --- | --- | --- |
| Ferry journal | `ferry-journal.` | `ferry-journal.` |
| 你好世界 | `ni-hao-shi-jie.` | Empty |
| Café Été | `cafe-ete.` | `cafe-ete.` |
| Café 你好世界 Harbor | `cafe-ni-hao-shi-jie-harbor.` | `cafe-harbor.` |
| Ferry journal restored | `ferry-journal.` | `ferry-journal.` |

Five downloads per site returned 200, a private ZIP with no-transform and no cache invalidation. Each contained exactly one routes.yaml and one redirects.yaml. Both entries matched the independently read active attachments byte for byte in memory. The ten requests from the Editor and guest returned private JSON 403 errors without an attachment, archive content or a disclosed title. The first Ghost setup attempt received 403 on roles before downloading anything. Explicit Owner sign-in fixed the fixture.

## Reproduce

Use [local publications](../../packages/parity/README.md) with loopback mail. Reserve 28186, 28176 and 28566 with each following mailbox port. Start with sealed Ghost and both target variables unset, then build with `pnpm build` and repeat with `PARITY_WORKER=1`.

~~~sh
pnpm parity test/route-export-filename.test.ts --mode strict
pnpm parity test/route-export-filename.test.ts --mode changed-filename
pnpm parity test/route-export-filename.test.ts --mode changed-archive
pnpm parity test/route-export-filename.test.ts
pnpm parity test/site-export-routes.test.ts --mode strict
pnpm parity test/settings-api.test.ts
~~~

## Review and limits

The first Worker comparison exposed the same two name differences in all modes. Strict mode still checks the Ghost prefixes. Ordinary mode now checks the entire observed header, including the day, for both differing prefixes. The two mutations independently replace the initial prefix and flip a byte in a copy of routes.yaml. Independent review checked the complete UTC-bounded disposition in both modes, exact archive contents and access refusals.

Transliteration policy, other scripts, large transfers, custom routing, compression equivalence, mixed exports and hosted storage remain separate. No runtime change or exception.
