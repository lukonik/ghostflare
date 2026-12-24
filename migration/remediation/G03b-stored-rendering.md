# G03b · Keep earlier web HTML on metadata edits

24 December 2026 · [#70](https://github.com/lukonik/ghostflare/issues/70) · [Audit proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

An author changing a title could unintentionally change what readers saw. The [original Worker](https://github.com/lukonik/ghostflare/commit/17cc9a1705f3be7417330689bc2342526c4eb12a) regenerated HTML even when the saved Lexical stayed byte-for-byte identical. In the browser fixture, that removed bold emphasis. In the API fixture, the title save replaced earlier web text, plaintext and excerpts on both posts and pages.

[Stories 7, 9–13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require preserving the draft, web publication and compatible client writes. The fixtures represent a change of renderer within a publication. They use synthetic data in two disposable databases. They require no publication import.

## When to render

The [Ghost editor session](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/clients/admin/src/editor/session/editor-session.ts#L711) can send the saved document with an edit. In [Post.onSaving](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L768), a changed document or an explicit render request regenerates web HTML. The [metadata test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/posts.test.ts#L773) and [forced render test](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/e2e-api/admin/posts-legacy.test.js#L470) cover legacy documents. This comparison exercises the Lexical branch.

The [Worker save path](../../apps/worker/src/posts/admin.ts) reuses the saved HTML when the document is unchanged. The [D1 update](../../packages/database/src/index.ts) can omit both body columns, preserving their storage representation. The [email preview](../../apps/worker/src/posts/email.ts) renders the saved Lexical for the selected audience, as in [Ghost](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L570). For free readers the [preheader](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L1236) comes from the filtered email in this fixture.

## Expected and observed

The [API comparison](../../packages/parity/test/stored-rendering.test.ts) starts with a saved paragraph. Test setup substitutes an earlier rendering and its corresponding Ghost plaintext, leaving the document and timestamp alone. All observations use HTTP. An Owner manages both resources and an integration resubmits the saved post with the unchanged Admin client.

| Action | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Rename and resubmit identical Lexical | Keep the earlier HTML, plaintext and excerpt. Reopen with the same document | Same for the post and page |
| Request a free draft preview and free post email | Web shows the earlier edition. Email HTML, text and preheader show the editable edition | Same separate renderings |
| Publish, restrict to members, then withdraw | The public permalink and keyed slug show the earlier edition. Neither response exposes either body after restriction. The ordinary permalink and keyed slug return 404 before publication and after withdrawal | Same on both resources |
| Submit a different document with a stale timestamp and force enabled, then an empty root with the current timestamp | 409 and 422. Neither changes the revision or either body | Same, including page root validation |
| Replace the paragraph and then send explicit null | Regenerate web HTML, then clear it and reopen with one empty paragraph | Same for posts and pages |

## Review and limits

The first correction rejected an unchanged forced retry with an old timestamp if the client repeated the title and Lexical. It also required HTML when a page client left `source=html` set on a title edit. Independent review identified both paths. The expanded comparison failed with 409 and 422 respectively on intermediate builds. Ghost and the corrected Worker accept the two edits. The [page serializer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/input/pages.js#L143) converts supplied nonempty HTML. A client can leave that option on a metadata write.

As in the [unchanged retry tests](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/test/legacy/models/model-posts.test.js#L1850), a stale timestamp by itself does not mean the client changed a field. On an unchanged forced retry the Worker discards the stale payload and renders from the current row. The repository still checks that row's revision when it writes. A stale replacement gets 409 even with the flag. The earlier [G01b decisions](G01b.md#review-and-limits) remain open.

An additional comparison used 22 separate drafts per resource, each with stored HTML containing bold Original and editable plain text Current. It covered absent, empty, true, false, repeated and other nonempty flag values, exact and reformatted JSON, replacement, clearing and stale render requests. The [query middleware](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/web/api/middleware/parse-query-booleans.ts#L12) recognizes lowercase booleans. An empty value and `false` retained the earlier HTML. Nonempty strings such as `0` and `False` and both orders of repeated true and false regenerated it.

To repeat the additional checks, create one post and one page for each input. Start with the same fixture as the API test and set the stored HTML to `<p><strong>Original</strong></p>` with matching text. Rename each draft while omitting the flag, sending an empty value, or using `false`, `true`, `0`, `1`, `no`, `on`, `TRUE`, `False`, `yes`, `junk`, or both orders of repeated true and false. The remaining eight inputs are the identical document, the same tree with indented JSON, a new paragraph, force alone, explicit null, stale force alone, the revision alone and replacement with force disabled. Reopen each draft and compare status, HTML and whether the Lexical string changed.

The original Worker differed on status or web HTML for 13 of 44 drafts. All 44 now match on those two observations. **Two Lexical strings still differ** when the client replaces compact JSON with an indented serialization of the same tree. Both regenerate the same HTML. Ghost returns compact JSON and the Worker retains the supplied spacing. Track the response representation under [G03h](../gaps.md#g03). This does not affect exact resubmission of the normalized fixture. No exception was approved.

Legacy Mobiledoc conversion and older cards remain under G03b. Other mail audiences, real delivery, hosted D1 and distributed cache behavior were outside this comparison.

## Browser comparison

In the [editor comparison](../../packages/parity/test/stored-rendering-editor.test.ts), the Owner completes a paragraph in Koenig. The fixture then wraps the stored web text in bold without changing any editable marks. Saving the title and publishing preserve the original document and the bold rendering. After publication the author appends a sentence and chooses Update. Reloading the same anonymous reader shows the longer paragraph in plain text.

Independent visual review compared three pairs at 1280 × 800. The reopened editor showed the same plain text and title. The published emphasis, text positions and subsequent plain paragraph matched. Ghost included the feature image row missing from the Worker. Below the article, Ghost displayed a subscription section where the Worker displayed discussion and signup. The last Worker capture showed comments still loading. These surrounding differences remain under G04, G05 and G15. The captures do not establish mobile or focus behavior.

Under load, onboarding timed out and an empty draft failed to save its first paragraph on Ghost. After seeding a paragraph, one run also missed the initial caret position. These failures did not count as detection. The final test uses API setup, waits for Koenig’s word count, moves from the title with Tab and verifies focus and the end caret before typing. Both sites then detected the removed emphasis and passed after restoration.

## Reproduce

Use the [pinned reference](../../docs/reference.md) and the [built workspace](../../docs/workspace.md). Each scenario owns its disposable publication. The normal browser run writes local captures to `packages/parity/test-results/stored-rendering-editor/`. In changed mode the API check substitutes the editable text for the earlier web text on both resources. The browser check removes the emphasis from a copy of the published markup. Both targets detected all three changes and passed after restoration.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/stored-rendering-editor.test.ts test/stored-rendering.test.ts --testTimeout=420000 --mode changed
  PARITY_WORKER=$target pnpm parity test/stored-rendering-editor.test.ts test/stored-rendering.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/admin-client.test.ts test/admin-client-input.test.ts test/admin-client-errors.test.ts test/draft.test.ts test/pages-api.test.ts test/pages-source.test.ts test/rich-card-api.test.ts test/nested-list-api.test.ts test/paragraph-api.test.ts test/newsletter-preview.test.ts test/newsletter-cards.test.ts test/newsletter-rollback.test.ts test/publication-webhooks.test.ts test/restricted.test.ts test/large-draft.test.ts test/scheduling-api.test.ts --testTimeout=420000
done
node migration/audit/content.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```
