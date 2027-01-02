# Save announcement settings in Admin

2 January 2027 · [#391](https://github.com/lukonik/ghostflare/issues/391) · [G17c](../gaps.md#g17) · Requires [#382](G17c-announcement-dismissal.md), #18 and #19

**An Owner can now save an announcement and an Administrator can replace just its text.** Both sites kept the audience and background on an independent reread. Neither exposed the notice through public settings. The Worker still has no announcement client or members announcement endpoint.

## Persistence and access

The [defaults](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/data/schema/default-settings/default-settings.json), [settings endpoint](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/settings.js), [validator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/validators/input/settings.js#L150-L227) and [API tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/settings.test.js#L531-L579) distinguish a serialized audience list from individual strings. The [Worker handler](../../apps/worker/src/auth/settings.ts) now accepts the three settings. The [database update](../../packages/database/src/staff.ts) checks for an active Owner or Administrator in the write itself. The public selection excludes all three columns.

The [paired case](../../packages/parity/test/announcement-settings.test.ts) uses one Owner, another staff session through three roles, an independent signed-in reader and a guest. Before the change, the Worker returned 200 without invalidation for valid saves and omitted all three fields in the write response and fresh read. The same callers already had matching access and public exclusions.

| Check | Ghost 6.85.0 and updated Worker |
| --- | --- |
| Initial full read, announcement group and reset | Null content, serialized empty array and dark background |
| Owner saves a light notice for free readers | 200 with all values, wildcard invalidation and matching site,announcement read |
| Editor, then Administrator, then Contributor | All three could read. Only the Administrator could write. The replacement changed the paragraph alone |
| Editor and Contributor writes | 403 with no invalidation. A separate Owner read confirmed the stored values |
| Guest and signed-in member | 403 on Admin reads and edits. Keyed public settings returned 200 without the keys or notice |
| Other groups | Site and members alone omitted all three keys |
| Invalid background, unsupported audience, serialized empty object, raw true, raw number 1 or 65,536-letter body | 422 ValidationError with no invalidation. Stored notice unchanged for these requests |
| Direct array of one audience, malformed JSON, null visibility or serialized `{"length":1}` | Generic 500 with no invalidation or change to the saved notice |

The serialized list with a space between two entries survived exactly. A missing content value kept the paragraph. Both sites accepted 65,535 ferry glyphs with variation selectors, encoded true as numeric text, serialized an object and cleared an empty string to null. This does not establish atomic rejection of every mixed settings edit.

Apply [0038](../../packages/database/migrations/0038_announcement_settings.sql) after 0037 before starting this build on local D1. [Upgrade tests](../../packages/database/test/announcement-settings.test.ts) preserve every previous publication field, staff comment preference and public revision. Fresh-site checks cover partial edits alongside a title change, demotion, a reset and rejection of invalid stored values. The [publication tests](../../packages/database/test/publication.test.ts) retain the pending-write guard.

## Reader comparison

The [original flow](../../packages/parity/test/free-announcement-dismissal.test.ts) now requires exact settings on both sites. Its strict Worker check still reports two empty 404 responses in place of the initial guest and free member 200s, and the missing guest script. Ordinary mode checks both viewers after the replacement too. Ghost alone allowed the free reader to close the first notice, reload the tab without seeing it and see the new text.

Independent visual review matched the empty listing and reader states at 1280 × 720. Neither guest saw a notice. The free reader saw a light 48-pixel bar, a close control and the replacement text on Ghost. The Worker had no bar and its header and footer sat about 48 pixels higher. Both Ghost-only closed and reloaded views lacked the bar. There is no corresponding Worker dismissal state. Minor header offsets and the phone layout remain open.

## Reproduce

Use the [frozen workspace](../../docs/workspace.md), [pinned reference](../../docs/reference.md), Chrome and isolated loopback mail. Leave `PARITY_TARGET` unset. Run the commands separately on fresh disposable Ghost installations with outbound traffic blocked and `PARITY_WORKER` unset. Then run `pnpm build` and repeat with `PARITY_WORKER=1`. Keep logs, identities, messages, credentials and captures private. Follow the [reference client build](G17c-announcement-dismissal.md#build-the-reference-client) and set `PARITY_ANNOUNCEMENT_CAPTURES` to separate private folders. Use 28490–28491 for settings, 28666–28667 for the viewer comparison, and 28566–28567, 2372–2373 and 28590–28591 for controls.

~~~sh
pnpm parity test/announcement-settings.test.ts --mode strict
pnpm parity test/announcement-settings.test.ts --mode changed-readback
pnpm parity test/announcement-settings.test.ts --mode changed-refusal
pnpm parity test/announcement-settings.test.ts
pnpm parity test/free-announcement-dismissal.test.ts --mode strict
pnpm parity test/free-announcement-dismissal.test.ts --mode changed-dismissal
pnpm parity test/free-announcement-dismissal.test.ts --mode changed-guest
pnpm parity test/free-announcement-dismissal.test.ts
pnpm parity test/settings-api.test.ts test/editorial-permissions.test.ts test/member.test.ts test/publication-locale.test.ts
pnpm --filter @ghostflare/database test test/announcement-settings.test.ts test/publication.test.ts test/comment-reports.test.ts
~~~

Changing the copied replacement or demoted Contributor’s status failed just that check. The viewer controls detected an altered free reload on Ghost, a fictitious Worker banner and the changed second guest response on each. Restored runs and adjacent controls passed.

Independent review identified three untested visibility inputs. The first Worker version rejected the two raw primitives with 500 and the serialized object with 422. The expanded comparison reproduced all three on the pin before the validation correction. Public rendering, audience enforcement, paid readers, preview, delivery and dismissal remain separate. No live migration or exception.
