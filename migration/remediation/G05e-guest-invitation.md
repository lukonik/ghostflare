# German guest invitation

2 January 2027 · [#411](https://github.com/lukonik/ghostflare/issues/411) · [G05e](../gaps.md#g05) · Requires #397 and #132

**A returning guest and a new guest now see the same German invitation after a language change.** On the [previous build](G05e-source-language.md) the sign-in label was already German, but four strings remained English for each visitor.

The [pinned helper](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/helpers/comments.js) supplies the publication and language. The [client options](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/utils/options.ts) feed the [invitation](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/comments-ui/src/components/content/cta-box.tsx). The [German catalog](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/packages/i18n/locales/de/comments.json) supplies the wording. The [Worker component](../../apps/worker/src/source/comments.js) reads the existing document language. It applies these strings only to the inline invitation on an empty all-member discussion for someone signed out. It inserts the name once as text in a strong element.

## Six visits

The [browser check](../../packages/parity/test/discussion-invitation-locale.test.ts) saved a name with an ampersand, typographic quotes and literal `<em>Nord</em>`. It independently read the title, locale, commenting and signup settings, checked the empty comment list and opened the public article. Each stage used one fresh guest and the returning guest. Returning Worker reads hit the article cache.

| Text | English and restored English | German |
| --- | --- | --- |
| Heading | Start the conversation | Beginne das Gespräch |
| Invitation with the saved name | Become a member of {name} to start commenting. | Werde Mitglied bei {name}, um Kommentare zu schreiben. |
| Sign up | Sign up now | Jetzt registrieren |
| Existing member | Already a member? | Bist du bereits Mitglied? |
| Sign in | Sign in | Einloggen |

On both sites the visible heading and button names matched their accessible names. The name had no child elements. The fresh guest opened signup and the returning guest opened sign-in. Each reached the corresponding local Portal hash and a form without submitting it. Ghost opened the overlay on the article. The Worker opened its local Portal page. Both remained signed out.

A separate diagnostic used straight double quotes. Ghost retained the full setting but cut off the visible name at the first quote. The Worker preserved it as literal text. The exact cause remains open. Keep escaping intact.

## Reproduce

Use [local fixtures](../../packages/parity/README.md) and bundled clients, with captures kept private. Run each command first on sealed Ghost 6.85.0 with target variables unset. Build with `pnpm build` and repeat with `PARITY_WORKER=1`. Reserve 28276, 28236, 2804 and 2528 plus their following mailbox ports.

~~~sh
pnpm parity test/discussion-invitation-locale.test.ts --mode strict
pnpm parity test/discussion-invitation-locale.test.ts --mode changed
pnpm parity test/discussion-invitation-locale.test.ts --mode changed-name
pnpm parity test/discussion-invitation-locale.test.ts
pnpm parity test/discussion-locale.test.ts
pnpm parity test/discussion-prompts.test.ts
pnpm parity test/comment-access.test.ts
pnpm --filter @ghostflare/worker exec vitest run test/source-locale.test.ts
~~~

## Review and limits

The altered signup label and substituted publication name failed separately on the German fresh visit. Independent review checked the exact catalog strings, inert name, empty inline guest gate, warm reads and local destinations.

Independent visual review compared three pairs of fresh guest captures at 1280 × 720. The invitation, buttons and name matched across all three stages. Each initial English capture and its restored version were byte-identical. In German the Worker still showed the share action, date, discussion heading and comment count in English. The footer started about 48 pixels lower and was clipped by the viewport.

The [existing invitation controls](../../packages/parity/test/discussion-prompts.test.ts) and [locale tests](../../apps/worker/test/source-locale.test.ts) cover policy, fallback and uploaded layouts. Translations for populated threads, popups, paid plans, signed-in readers, counts, dates and other locales remain open.
