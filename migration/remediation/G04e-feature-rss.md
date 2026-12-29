# A local feature image in the RSS item

[Phase 8.5 · #278](https://github.com/lukonik/ghostflare/issues/278) · 29 December 2026 · [G04e](../gaps.md#g04) · Stories 7, 8, 11, 15, 16 and 26 · Requires #20, #25, #26, #29, #74, #97, #260 and the [#272 diagnostic](G04e-image-rss.md).

The [pinned generator](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/rss/generate-feed.js#L31-L101) builds the description before inserting the feature. The [Worker](../../apps/worker/src/posts/rss.ts) keeps the anonymous body and native media cleanup, then uses the parsed article to insert an unlinked image before the first paragraph and give every image the post title as its alt. It escapes the media URL in XML, serializes attributes as HTML and splits embedded CDATA terminators. Neither the post nor its API representation changes.

## Reproduce

Use the [reference setup](../../docs/reference.md), frozen workspace and built Worker. Leave PARITY_TARGET unset and port 28472 free. The [test](../../packages/parity/test/image-caption-rss.test.ts) uses local uploads, an isolated Owner, a synthetic member and captured mail. The changed mode should fail once per site.

~~~powershell
try {
  foreach ($site in '0','1') {
    $env:PARITY_WORKER = $site
    pnpm parity test/image-caption-rss.test.ts --mode changed
    pnpm parity test/image-caption-rss.test.ts test/feature-images.test.ts
    pnpm parity test/media-api.test.ts test/private-site.test.ts test/preview-dividers.test.ts
    pnpm parity test/tier-access.test.ts test/tags-api.test.ts test/authors-api.test.ts
  }
} finally {
  Remove-Item Env:PARITY_WORKER -ErrorAction SilentlyContinue
}
~~~

## Public results

The original strict comparison passed on Ghost and failed both featured reads on the original Worker. It omitted the media entry and first image and retained the body alt. The restored check now runs by default. Both sites returned the following results on first and repeated reads.

| State | Expected and observed |
| --- | --- |
| Draft | No matching item. |
| Published, then cleared | One linked image between the paragraphs, original alt and no media entry. |
| Local feature set | One Media RSS entry with the absolute URL and medium image. The unlinked feature comes first. Both images have the exact title as alt. The description excludes the inserted image. |
| Every public state | Exact item title, link and GUID. Quotes, an attribute-like string, ampersand and a CDATA end in the title survive parsing without adding an attribute. Separate image and bold caption links survive. Fresh Admin and Content reads retain original body text, links and alt. Admin preserves the Lexical caption. |

The Worker returned MISS then HIT after each transition. The description stayed identical. Substituting only the copied caption destination failed the cold featured assertion on each site. Restoration and the feature, native audio and video, withdrawal, private site, preview, tier and archive checks passed.

## Member access decision

After restricting the post to members, an eligible reader could read the article on both sites. Both feeds kept the public media entry. Neither guest read, before or after the member request, contained the body markers in the description or encoded article.

Ghost [passes the reader context](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/routing/controllers/rss.ts#L53-L64) to [the data query](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/frontend/services/data/fetch-data.js#L97) and [gates the post](https://github.com/TryGhost/Ghost/blob/a52d8d396e3f39618fc704244f0bf5e925f25dd5/ghost/core/server/api/endpoints/utils/serializers/output/utils/post-gating.js#L95). The signed-in member received both paragraphs, image, caption and destination in both projections. The Worker retained the requested restriction on the signed-in feed, with MISS, BYPASS and HIT across the three visits, private no-store responses and variation by cookie, authorization, origin and encoding. This protects guest reads but withholds content from eligible feed readers. Keep that difference open for a maintainer decision before changing access. No exception approved.

Independent review strengthened restricted GUID and description coverage and exclusions for the original alt and image link. The public image correction leaves the access policy intact. Remote selection, no-paragraph articles, the full description algorithm, picker, editor and delivery remain separate.
