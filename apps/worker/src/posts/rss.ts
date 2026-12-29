import { createPostRepository, type Tag, type Author } from "@ghostflare/database";
import {
  defaultTreeAdapter,
  html,
  parseFragment,
  serialize,
  type DefaultTreeAdapterTypes,
} from "parse5";
import { publicationSettings } from "@ghostflare/database/staff";
import type { StaffEnv } from "../auth";
import { escapeHtml } from "./card-html";
import { readerHtml } from "./outbound-links";

// Titles and HTML can contain both XML delimiters and a literal CDATA end.
function cdata(value: string) {
  return "<![CDATA[" + value.replaceAll("]]>", "]]]]><![CDATA[>") + "]]>";
}

type Element = DefaultTreeAdapterTypes.Element;
function child(parent: Element, tag: string) {
  return parent.childNodes.find(
    (node): node is Element => "tagName" in node && node.tagName === tag,
  );
}

// RSS readers don't run the Source player scripts. As in generateItem, leave
// captions and downloads in place and give the media element native controls.
function feedHtml(html: string) {
  if (!/class="kg-card kg-(audio|video)-card/.test(html)) return html;
  const fragment = parseFragment(html);
  for (const card of fragment.childNodes) {
    if (!("tagName" in card)) continue;
    const attributes = Object.fromEntries(card.attrs.map(({ name, value }) => [name, value]));
    const classes = attributes.class?.split(" ");
    if (classes?.includes("kg-audio-card")) {
      const container = card.childNodes.find(
        (node): node is Element =>
          "tagName" in node &&
          node.attrs.some((attr) => attr.value === "kg-audio-player-container"),
      );
      const audio = container && child(container, "audio");
      if (!audio) continue;
      audio.attrs.push({ name: "controls", value: "" });
      audio.parentNode = card;
      card.childNodes = [audio];
    }
    if (classes?.includes("kg-video-card")) {
      const container = child(card, "div");
      const video = container && child(container, "video");
      if (!container || !video) continue;
      const poster = attributes["data-kg-custom-thumbnail"] || attributes["data-kg-thumbnail"];
      video.attrs = video.attrs.filter(({ name }) => name !== "style" && name !== "poster");
      if (poster) video.attrs.push({ name: "poster", value: poster });
      video.attrs.push({ name: "controls", value: "" });
      container.childNodes = [video];
    }
  }
  return serialize(fragment);
}

// Ghost adds the feature after building the description. Let parse5 serialize
// both attributes, including titles that contain quotes or XML delimiters.
function featuredHtml(body: string, src: string, title: string) {
  const fragment = parseFragment(body);
  let paragraph: Element | undefined;
  function visit(parent: DefaultTreeAdapterTypes.ParentNode) {
    for (const node of parent.childNodes) {
      if (!("tagName" in node)) continue;
      if (node.tagName === "p") paragraph ??= node;
      if (node.tagName === "img") {
        node.attrs = node.attrs.filter(({ name }) => name !== "alt");
        node.attrs.push({ name: "alt", value: title });
      }
      visit(node);
    }
  }
  visit(fragment);
  if (paragraph?.parentNode) {
    const image = defaultTreeAdapter.createElement("img", html.NS.HTML, [
      { name: "src", value: src },
      { name: "alt", value: title },
    ]);
    defaultTreeAdapter.insertBefore(paragraph.parentNode, image, paragraph);
  }
  return serialize(fragment);
}

// Ghost's default collection requests the first page of posts. Resolve
// access as an anonymous reader even when a subscriber fetches the feed.
export async function renderFeed(request: Request, env: StaffEnv, tag?: Tag, writer?: Author) {
  const { origin, pathname } = new URL(request.url);
  const [site, { posts }] = await Promise.all([
    publicationSettings(env.DB),
    createPostRepository(env.DB).listPublic({
      page: 1,
      limit: 15,
      reader: "anonymous",
      tagId: tag?.id,
      authorId: writer?.id,
    }),
  ]);
  const items = posts.map((post) => {
    const author = post.primaryAuthor;
    // Ghost builds the feed from the anonymous Content API representation,
    // including attribution on links that survived the reader's access check.
    const html = feedHtml(readerHtml(post.html, origin));
    const media = post.featureImage
      ? `<media:content url="${escapeHtml(post.featureImage)}" medium="image"/>`
      : "";
    const encoded = post.featureImage ? featuredHtml(html, post.featureImage, post.title) : html;
    const link = origin + "/" + encodeURIComponent(post.slug) + "/";
    const date = new Date(post.publishedAt ?? post.updatedAt).toUTCString();
    const categories = post.tags
      .filter((tag) => tag.visibility === "public")
      .map((tag) => "<category>" + cdata(tag.name) + "</category>")
      .join("");
    return `<item><title>${cdata(post.title)}</title>
      <description>${cdata(html)}</description>${categories}
      <link>${escapeHtml(link)}</link><guid isPermaLink="false">${escapeHtml(post.id)}</guid>
      <dc:creator>${cdata(author?.name ?? "Ghost")}</dc:creator><pubDate>${date}</pubDate>
      ${media}<content:encoded>${cdata(encoded)}</content:encoded></item>`;
  });
  const home = escapeHtml(origin + "/");
  const feed = escapeHtml(origin + pathname);
  const archive = tag ?? writer;
  const title = archive ? archive.name + " - " + site.title : site.title;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:content="http://purl.org/rss/1.0/modules/content/"
      xmlns:media="http://search.yahoo.com/mrss/"
      xmlns:atom="http://www.w3.org/2005/Atom"><channel>
      <title>${cdata(title)}</title><description>${cdata(site.description)}</description>
      <link>${home}</link><atom:link href="${feed}" rel="self" type="application/rss+xml"/>
      <ttl>60</ttl>${items.join("")}</channel></rss>`;
  return new Response(request.method === "HEAD" ? null : xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
