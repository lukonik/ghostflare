# G03b · Legacy code cards and dividers

24 December 2026 · [#72](https://github.com/lukonik/ghostflare/issues/72) · [Proposal](../audit/follow-ups.md#g03--editing-and-conversion) · [G03](../gaps.md#g03)

An integration can submit older cards to a new publication. [Stories 7, 9–11, 13, 15, 22 and 23](../../docs/specs/ghostflare-migration.md#user-stories) and ADRs [0004](../../docs/adr/0004-preserve-ghost-behavior.md), [0007](../../docs/adr/0007-retain-koenig-and-lexical.md) and [0013](../../docs/adr/0013-use-the-admin-api-for-editorial-work.md) require editable drafts, compatible API writes and matching previews and reader output. The [earlier card workflow](../../packages/parity/test/rich-cards.test.ts) started with Lexical. [#71](G03b-mobiledoc.md) checked legacy paragraphs. This comparison starts with Mobiledoc 0.3.1 on disposable publications.

## Source and decision

- Ghost's [save path](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L775-L853) converts a changed Mobiledoc before rendering and clears the legacy field. The Worker reuses [the converter](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/src/mobiledoc-to-lexical.ts#L407-L434). Compare the pinned [code](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/test/mobiledoc-to-lexical.test.ts#L2502) and [rule](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-converters/test/mobiledoc-to-lexical.test.ts#L2718) cases. Neither direct write exercises a legacy DOM renderer in the card factory or default cards package.
- [CodeBlockNode](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/codeblock/CodeBlockNode.ts#L5-L10) identifies the caption as an HTML field. Ghost [transforms URLs on write and read](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/models/post.js#L207-L251). The Worker [compares the submitted revision](../../apps/worker/src/posts/admin.ts) before [expanding root-relative caption links](../../apps/worker/src/posts/card-html.ts). The code sample remains literal.
- The [code renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/codeblock/codeblock-renderer.ts#L13-L43) omits blank code. The [rule renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/koenig/kg-default-nodes/src/nodes/horizontalrule/horizontalrule-renderer.ts#L8-L52) supplies a bordered table for email. The [newsletter renderer](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/services/email-service/email-renderer.js#L741-L770) replaces figures and captions with divs. The Worker ports these choices in [Lexical rendering](../../apps/worker/src/posts/lexical.ts) and [email cards](../../apps/worker/src/posts/email-cards.ts). [Text extraction](../../apps/worker/src/posts/plaintext.ts) preserves preformatted lines independently of prose.

## Expected and observed

The [HTTP comparison](../../packages/parity/test/mobiledoc-cards.test.ts) runs with a staff Owner, an unchanged Admin integration client, an anonymous reader and a Content key issued by each publication. It requests Mobiledoc, Lexical, HTML and plaintext. The [original Worker](https://github.com/lukonik/ghostflare/tree/5fff16cf3bd3cb1f020cc97cd281feeb2926de09) failed 11 assertions before it reached page creation. It reduced two spaces to one in the API and removed indentation in email. It returned the web figure and bare rule in the newsletter. Null fields returned 422. The same comparison passed on Ghost 6.85.0.

| Action | Ghost 6.85.0 | Corrected Worker |
| --- | --- | --- |
| Create a post and a page with blank, plain and captioned samples and a divider | 201 with null Mobiledoc. The serialized Lexical has three codeblock nodes and one horizontalrule in input order. Only the captioned sample gets a figure | Same, including the blank card in the saved document |
| Rename and read the new title | 200 with unchanged Lexical, HTML and plaintext | Same on both resources |
| Replace the body through the integration for the post and the Owner for the page | The revised sample retains indentation, literal quotes, escaped operators, language and a bold word in the caption. The web excerpt omits captions and the rule | Same on write and read |
| Send a different sample from a stale revision, then an absent card reference | 409 naming lexical, then 422 identifying invalid Mobiledoc. Neither changes the body or revision | Same after each refusal |
| Read the UUID preview and free post newsletter | Web includes the figure and rule. The newsletter has a hidden rule, a bordered presentation table, a code block and a caption div. Its text includes 40 dashes, a nonbreaking space, indented code and the caption | Same for the asserted wrappers, border, visibility and text. The HTML comparison normalizes inline styles and quote encoding for code |
| Read the anonymous and keyed slug routes, publish and repeat | 404 on both routes before publication. After publication both show the new code and caption, and Content omits both editable formats | Same on both resources |
| Send empty code alone, then null code alongside a populated sample with null caption and language | Empty output has null HTML and excerpt and omitted plaintext. Nulls persist in Lexical. Leading spaces, blank lines and trailing spaces survive | Same on posts and pages |

## Independent review

The [editor comparison](../../packages/parity/test/mobiledoc-cards-editor.test.ts) changes a JavaScript example in Koenig, checks a fresh Admin read, reopens the draft and publishes. Independent visual review found the same code, caption, divider and adjacent paragraphs in both pairs. The reopened 1280 × 720 editor had a small vertical offset of about two pixels. At a 1280 × 800 viewport the published article matched. The Worker showed a member discussion and signup area below it. This accounts for the full-page height difference of 1759 versus 1365 pixels. The captures do not establish identical discussion settings, mobile editing or focused card appearance.

Independent code review caught a weak title check. The comparison now asserts the requested title on save, reread and subsequent edits. The reviewer also exercised the cases below with disposable post drafts. Compare response status, serialized Lexical, web HTML, plaintext, excerpt and the free email text between the surrounding paragraphs. For links compare destinations using the origin of each publication.

| Supplemental cases | Before correction | Final result |
| --- | --- | --- |
| 46 card cases between two paragraphs, including adjacent samples and rules, missing and null fields, tabs, blank lines, caption markup and links | Six differed. HTML parsing folded carriage returns into line feeds. Email dropped breaks from empty paragraphs and a lone break. A root-relative caption stayed relative. An apostrophe in a language label was encoded | All 46 matched on the compared fields. The [shared test](../../packages/parity/test/mobiledoc-cards.test.ts) combines CRLF and CR, a blank paragraph, a break, an apostrophe and links |
| 14 link destinations on each of direct Lexical and Mobiledoc | After resolving caption links, create and reopen matched. Four email texts still differed. Empty links acquired the draft address and mail links kept the scheme in the label | All 28 matched. Only paths beginning with a single slash expand. Separate checks used the root path, a path with query and fragment, an image path, another local path, same-origin absolute, three document-relative paths, a fragment, query, external URL, protocol-relative URL, mail address and empty link |
| Six free email checks covering an empty destination and two mail links on both inputs | The label could repeat the same address | Text and destinations agree. Ghost serializes the empty attribute without quotes. Inline styles and the full newsletter template still differ |
| Six stale repeats of the original input with a root-relative, absolute or document-relative link | Expanding the link before checking the revision changed a conflict into a successful retry | Both sites return 409 naming lexical for each root-relative repeat and 200 for the other four. The shared test verifies the absolute retry preserves the winning revision |

## Unchanged current revisions

Review also found a [G01b difference](../gaps.md#g01) outside the stale and refused writes. Create a draft with a single code caption linking to the publication's absolute `/abc/` URL or the document-relative `abc/`. Wait until after the creation second. PUT the same body using the current revision. Test direct Lexical and Mobiledoc separately. All four returned 200 on both sites. Ghost retained the revision and the Worker advanced it, which can cause an unnecessary conflict for a second writer. With the original root-relative `/abc/` input, both advanced the revision because the saved URL is absolute. Keep this distinct from null revision handling and stale metadata policy. No exception was approved.

## Reproduce

Use the [independent reference](../../docs/reference.md) and [workspace](../../docs/workspace.md) setup. The shared tests start their own disposable publications. Changed mode alters a copy of the reopened divider on both resources, removes the indentation in the email comparison and removes the rule from a copy of the published article. Expect four failed assertions per target. Normal mode restores the observations and stores local screenshots in `packages/parity/test-results/mobiledoc-cards-editor/`.

```sh
pnpm build
for target in 0 1; do
  PARITY_WORKER=$target pnpm parity test/mobiledoc-cards.test.ts test/mobiledoc-cards-editor.test.ts --testTimeout=420000 --mode changed
  PARITY_WORKER=$target pnpm parity test/mobiledoc-cards.test.ts test/mobiledoc-cards-editor.test.ts --testTimeout=420000
  PARITY_WORKER=$target pnpm parity test/admin-client.test.ts test/admin-client-input.test.ts test/admin-client-errors.test.ts test/draft.test.ts test/pages-api.test.ts test/pages-source.test.ts test/pages.test.ts test/rich-card-api.test.ts test/rich-cards.test.ts test/nested-list-api.test.ts test/list-api.test.ts test/heading-api.test.ts test/paragraph-api.test.ts test/newsletter-preview.test.ts test/newsletter-cards.test.ts test/newsletter-rollback.test.ts test/newsletter-delivery.test.ts test/publication-webhooks.test.ts test/restricted.test.ts test/large-draft.test.ts test/scheduling-api.test.ts test/stored-rendering.test.ts test/stored-rendering-editor.test.ts test/mobiledoc.test.ts test/mobiledoc-editor.test.ts test/stale-relations.test.ts --testTimeout=420000
done
node migration/audit/content.mjs
node migration/manifest/generate.mjs
node --test --test-concurrency=1 migration/inventory/*.test.mjs migration/manifest/*.test.mjs migration/audit/*.test.mjs
node migration/audit/check.mjs --release
```

The [Worker tests](../../apps/worker/test/newsletter.test.ts) cover plain and captioned code around a divider, caption validation on omitted code, and tracked message formatting. The local comparisons leave media, other legacy card payloads, pre-existing legacy rows, other audiences, inbox rendering and hosted behavior open. [G03h](../gaps.md#g03) retains the separate JSON spacing issue. This work changes no release verdict.

## Verification results

Both publications detected all four deliberate changes and passed both restored comparisons. All 29 earlier Worker checks passed. The first 25 Ghost files had 26 passes, one Worker-only skip and one timeout in the [earlier editor comparison](../../packages/parity/test/stored-rendering-editor.test.ts#L24). Tab did not focus the body after publication. The unchanged test passed with `PARITY_WORKER=0 pnpm parity test/stored-rendering-editor.test.ts --testTimeout=420000`. The separate stale relations check also passed, giving 28 shared regression passes on Ghost across the runs.

The reference smoke test, build, typecheck, lint and formatting passed. Serial runs passed all 166 D1 tests, 66 Worker tests and 83 migration tests. All 25 content audit observations agreed. Inventory, manifest and release coverage checks passed, including the original 37 scenarios and 95 proposals.
