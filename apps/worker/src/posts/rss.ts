import { createPostRepository } from "@ghostflare/database";
import { bylines, publicationSettings } from "@ghostflare/database/staff";
import type { StaffEnv } from "../auth";
import { escapeHtml } from "./lexical";

// Titles and HTML can contain both XML delimiters and a literal CDATA end.
function cdata(value: string) {
  return "<![CDATA[" + value.replaceAll("]]>", "]]]]><![CDATA[>") + "]]>";
}

// Ghost's default collection requests the first page of posts. Resolve
// access as an anonymous reader even when a subscriber fetches the feed.
export async function renderFeed(request: Request, env: StaffEnv) {
  const { origin } = new URL(request.url);
  const [site, authors, { posts }] = await Promise.all([
    publicationSettings(env.DB),
    bylines(env.DB),
    createPostRepository(env.DB).listPublic({ page: 1, limit: 15, reader: "anonymous" }),
  ]);
  const items = posts.map((post) => {
    const author = authors.get(post.authorId);
    const link = origin + "/" + encodeURIComponent(post.slug) + "/";
    const date = new Date(post.publishedAt ?? post.updatedAt).toUTCString();
    return `<item><title>${cdata(post.title)}</title>
      <description>${cdata(post.html)}</description>
      <link>${escapeHtml(link)}</link><guid isPermaLink="false">${escapeHtml(post.id)}</guid>
      <dc:creator>${cdata(author?.name ?? "Ghost")}</dc:creator><pubDate>${date}</pubDate>
      <content:encoded>${cdata(post.html)}</content:encoded></item>`;
  });
  const home = escapeHtml(origin + "/");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:content="http://purl.org/rss/1.0/modules/content/"
      xmlns:atom="http://www.w3.org/2005/Atom"><channel>
      <title>${cdata(site.title)}</title><description>${cdata(site.description)}</description>
      <link>${home}</link><atom:link href="${home}rss/" rel="self" type="application/rss+xml"/>
      <ttl>60</ttl>${items.join("")}</channel></rss>`;
  return new Response(request.method === "HEAD" ? null : xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
