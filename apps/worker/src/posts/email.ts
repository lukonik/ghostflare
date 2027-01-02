import type { Post } from "@ghostflare/database";
import type { Newsletter } from "@ghostflare/database/members";
import { serialize, type DefaultTreeAdapterTypes } from "parse5";
import { escapeHtml, checkLink } from "./card-html";
import { replacements, type EmailTarget } from "./email-cards";
import { renderNewsletter } from "./lexical";
import { tagged } from "./outbound-links";
import { articleText, contentText, listText, parseArticle } from "./plaintext";

type EmailPost = Pick<
  Post,
  | "title"
  | "slug"
  | "status"
  | "uuid"
  | "visibility"
  | "lexical"
  | "html"
  | "publishedAt"
  | "featureImage"
  | "featureImageAlt"
  | "custom_excerpt"
  | "email_subject"
> & {
  authors: readonly { name: string }[];
  tiers: readonly { slug: string }[];
};

interface EmailOptions {
  origin: string;
  site: string;
  newsletter: Pick<Newsletter, "name" | "slug">;
  unsubscribe: string;
  testRecipient?: string;
}
type Audience =
  | { status: "free" | "paid" | null; tier: string | null; member?: never }
  | { member: NonNullable<EmailTarget["member"]>; status?: never; tier?: never };

type Node = DefaultTreeAdapterTypes.ChildNode;

// Ghost previews disable click tracking. Resolve against the post (including
// draft /p/ addresses), never the Admin page or the recipient's mailbox.
function emailLinks(nodes: Node[], postUrl: string, directLinks: Set<string>) {
  for (const node of nodes) {
    if (!("tagName" in node)) continue;
    if (node.tagName === "a") {
      const href = node.attrs.find((attr) => attr.name === "href");
      if (href) {
        if (href.value && href.value !== "#") {
          checkLink(href.value, postUrl);
          if (!directLinks.has(href.value)) href.value = new URL(href.value, postUrl).href;
        }
        node.attrs = node.attrs.filter((attr) => attr.name !== "target");
        node.attrs.push({ name: "target", value: "_blank" });
      }
    }
    emailLinks(node.childNodes, postUrl, directLinks);
  }
}

function plaintext(nodes: Node[]): string {
  return nodes
    .map((node) => {
      // Remove template indentation before adding the list markers, whose
      // alignment must survive the final newline cleanup.
      if ("value" in node) return node.value.replace(/[ \t]*\n[ \t]*/g, "\n");
      if (!("tagName" in node)) return "";
      if (node.tagName === "ul" || node.tagName === "ol")
        return "\n\n" + listText(node, plaintext) + "\n\n";
      const text = plaintext(node.childNodes);
      if (node.tagName === "a") {
        const url = node.attrs.find((attr) => attr.name === "href")?.value.replace(/^mailto:/i, "");
        if (!url || url.startsWith("#") || url === text) return text;
        return text.trim() ? text + " [" + url + "]" : text + url;
      }
      if (node.tagName === "br") return "\n";
      if (node.tagName === "hr") return "\n----------------------------------------\n";
      if (
        /^h[1-6]$/.test(node.tagName) ||
        ["p", "div", "pre", "figure", "section", "footer"].includes(node.tagName)
      )
        return text.replace(/[ \t]*\n[ \t]*/g, "\n") + "\n\n";
      return text;
    })
    .join("");
}

// Default newsletter design. The iframe has its own document and cannot
// depend on the Admin or active theme's styles.
const styles = `
body{margin:0;background:#fff;color:#15212a;font:17px/1.5 -apple-system,BlinkMacSystemFont,Roboto,Helvetica,Arial,sans-serif;overflow-wrap:anywhere}
main{max-width:560px;margin:auto;padding:32px 20px}
header,footer,.paywall{text-align:center}
a{color:#ff1a75}
blockquote{margin:0;padding:0;border-left:2px solid #ff1a75;font-weight:500;line-height:1.6;letter-spacing:-.2px}
blockquote p{margin:2em 25px}
header a,footer a{color:inherit}
.site-title,.site-subtitle,.post-title-link{display:block;text-decoration:none}
.site-title{font-size:16px;font-weight:700;text-transform:uppercase;letter-spacing:-.1px}
.site-subtitle,.post-meta,footer,figcaption{color:rgba(0,0,0,.6);font-size:13px}
.site-subtitle{padding-bottom:12px}
h1{color:#000;margin:32px 0 14px;font-size:36px;line-height:1.1}
.post-meta{margin-bottom:32px;line-height:20px}
.view-online-link{display:block}
p,figure,pre,.kg-card{margin:0 0 1.5em;line-height:1.6}
img{max-width:100%;height:auto}
.feature-image{margin-bottom:24px}
figcaption{text-align:center}
pre{padding:16px;background:#f4f6f8;border-radius:5px;white-space:pre-wrap}
.kg-callout-card-accent a{color:#fff}
.kg-align-center{text-align:center}
.kg-button-card{font-size:inherit;line-height:1.5}
.kg-btn{background:#ff1a75;color:white;border-radius:6px;text-decoration:none;padding:8px 20px 9px;display:inline-block;font-size:15px;font-weight:600}
hr{border:0;border-top:1px solid #e0e7eb;margin:32px 0}
.paywall{max-width:440px;margin:auto;padding-bottom:24px}
h3{font-size:26px;line-height:1.11;margin:0 0 .5em}
article{border-bottom:1px solid #e0e7eb;padding-bottom:20px}
footer{padding:30px 0}
.comment,.badge{display:block;color:#15212a;text-decoration:none}
.comment{margin:0 0 40px;padding-bottom:30px;border-bottom:1px solid #e0e7eb}
.comment svg{display:block;margin:0 auto 10px;padding:10px;border:1px solid #e0e7eb;border-radius:50%}
.badge{margin-top:18px;font-weight:bold}
@media(max-width:620px){
  blockquote{font-size:16px}
  blockquote p{margin-inline:15px}
}
@media(max-width:600px){
  body{font-size:16px}
  main{padding:24px}
  h1{font-size:26px;margin:24px 0 12px}
  .site-title{font-size:13px}
  .site-subtitle{padding-bottom:14px}
  .post-meta{margin-bottom:34px}
  .paywall{padding:0 20px 16px}
  h3{font-size:21px;line-height:1.25}
  hr{margin:40px 0}
}
`;

function compose(
  post: EmailPost,
  options: EmailOptions & Audience,
  directLinks = new Set<string>(),
) {
  const { origin, newsletter, member, tier } = options;
  const status = member ? (member.status === "free" ? "free" : "paid") : options.status;
  const postUrl =
    origin + (post.status === "published" ? "/" + post.slug + "/" : "/p/" + post.uuid + "/");
  const target = {
    member,
    status,
    postUrl,
    unsubscribe: options.unsubscribe,
    testRecipient: options.testRecipient,
    directLinks,
  };
  const { html, template, restrictedCards, segmentedCta } = renderNewsletter(
    post.lexical,
    origin,
    target,
  );

  // EmailRenderer.getSegmentForAudience uses the post's own tiers for a
  // general paid preview. The unsegmented preview renders the full article.
  // Only an explicit public-preview divider starts an email paywall.
  const restricted = post.visibility === "paid" || post.visibility === "tiers";
  const hasAccess =
    status === null ||
    !restricted ||
    (status === "paid" &&
      (post.visibility === "paid" ||
        post.tiers.some((row) =>
          member ? member.tiers.includes(row.slug) : !tier || row.slug === tier,
        )));
  const boundary = html.indexOf("<!--members-only-->");
  const locked = !hasAccess && boundary !== -1;
  const fragment = parseArticle(locked ? html.slice(0, boundary) : html);
  function previewText() {
    if (post.custom_excerpt) return post.custom_excerpt;
    const web = contentText(post.html);
    if (!web) return post.title + " – ";
    // Ghost sends one unsegmented render when there is no divider or
    // audience-specific card, even for a free-only recipient list. Explicit
    // previews always use the requested audience.
    const sharedDelivery = member && boundary === -1 && !segmentedCta;
    if (!restrictedCards && (sharedDelivery || (hasAccess && status !== "free"))) {
      return web.slice(0, 500);
    }
    // Filter before truncating so neither gated text nor an excluded
    // card can enter the preheader. Count helper markers before expansion.
    const source =
      template === html
        ? fragment
        : parseArticle(
            locked ? template.slice(0, template.indexOf("<!--members-only-->")) : template,
          );
    return articleText(source.childNodes, plaintext).slice(0, 500);
  }
  const replace = replacements(target, origin);
  const preheader = replace(previewText());
  emailLinks(fragment.childNodes, postUrl, directLinks);
  const site = escapeHtml(options.site);
  const title = escapeHtml(post.title);
  const url = escapeHtml(postUrl);
  const home = escapeHtml(origin + "/");
  const names = post.authors.map((author) => author.name);
  const byline =
    names.length > 2 ? names[0] + " & " + (names.length - 1) + " others" : names.join(" & ");
  const date = new Date(post.publishedAt ?? Date.now()).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const subtitle =
    newsletter.slug === "default-newsletter"
      ? ""
      : `<a class="site-subtitle" href="${home}" target="_blank">${escapeHtml(newsletter.name)}</a>`;
  const image = post.featureImage
    ? `<img class="feature-image" src="${escapeHtml(post.featureImage)}" alt="${escapeHtml(post.featureImageAlt ?? "")}">`
    : "";
  const paywall = locked
    ? `<hr><section class="paywall"><h3>Upgrade to continue reading.</h3>
    <p>Become a paid member of ${site} to get access to all premium content.</p>
    <a class="kg-btn" href="${url}#/portal/signup" target="_blank">Upgrade</a></section>`
    : "";
  const body = `<main>
    <header><a class="site-title" href="${home}" target="_blank">${site}</a>
      ${subtitle}
      <h1><a class="post-title-link" href="${url}" target="_blank">${title}</a></h1>
      <div class="post-meta">By ${escapeHtml(byline)} • ${date}
        <a class="view-online-link" href="${url}" target="_blank">View in browser</a>
      </div>
      ${image}
    </header>
    <article data-testid="email-preview-content">${serialize(fragment)}${paywall}</article>
    <footer>
      <a class="comment" href="${url}#ghost-comments-root" target="_blank"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 16a10 10 0 1 1 5 5l-6 1z"/></svg>Comment</a>
      ${site} © ${new Date().getUTCFullYear()} – <a href="${escapeHtml(options.unsubscribe)}" target="_blank">Unsubscribe</a>
      <a class="badge" href="https://ghost.org/?via=pbg-newsletter" target="_blank">Powered by Ghost</a>
    </footer>
  </main>`;
  return { subject: post.email_subject || post.title, title, preheader, body, replace };
}

function messageText(
  main: Node,
  paragraphText: (node: DefaultTreeAdapterTypes.Element, text: string) => string,
) {
  if (!("tagName" in main) || main.tagName !== "main") return plaintext([main]).trim();
  return main.childNodes
    .map((node) => {
      if ("tagName" in node && node.tagName === "article")
        return articleText(node.childNodes, plaintext, paragraphText);
      return plaintext([node])
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    })
    .filter(Boolean)
    .join("\n\n");
}

function format({ subject, title, preheader, body, replace }: ReturnType<typeof compose>) {
  const fragment = parseArticle(body);
  const paragraphs: DefaultTreeAdapterTypes.Element[] = [];
  // Ghost normalizes the template before substitution. An empty first name
  // can leave two spaces in plaintext and a recipient can supply literal markers.
  const text = messageText(fragment.childNodes[0], (node, value) => {
    if (!node.attrs.some((attr) => attr.name === "data-email-helpers")) return value;
    paragraphs.push(node);
    return replace(value);
  });
  if (paragraphs.length) {
    // Adjacent Lexical leaves can form one text node. Only replace text,
    // so subscriber data stays escaped and cannot change link attributes.
    function personalize(node: Node) {
      if ("value" in node) node.value = replace(node.value);
      if ("childNodes" in node) node.childNodes.forEach(personalize);
    }
    for (const paragraph of paragraphs) {
      paragraph.attrs = paragraph.attrs.filter((attr) => attr.name !== "data-email-helpers");
      personalize(paragraph);
    }
    body = serialize(fragment);
  }
  return {
    subject,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${styles}</style></head><body data-testid="email-preview-body"><span class="preheader" hidden>${escapeHtml(preheader)}</span>${body}</body></html>`,
    plaintext: text,
  };
}

export function renderEmail(post: EmailPost, options: EmailOptions & Audience) {
  return format(compose(post, options));
}

function destination(href: string, site: URL, ref: string, postId: string) {
  const url = URL.parse(href);
  if (!url || url.username || url.password) return;
  if (
    url.hostname === "ghost.org" &&
    url.pathname === "/" &&
    url.searchParams.get("via") === "pbg-newsletter"
  )
    return;
  if (url.origin !== site.origin) return tagged(href, site);
  if (url.pathname === "/unsubscribe/" || url.searchParams.get("action") === "unsubscribe") return;
  const target = tagged(href, site, ref);
  if (!target) return;
  const tracked = new URL(target);
  if (
    !tracked.searchParams.has("attribution_id") &&
    !tracked.searchParams.has("attribution_type")
  ) {
    tracked.searchParams.append("attribution_id", postId);
    tracked.searchParams.append("attribution_type", "post");
  }
  return tracked.href;
}

// Run after segment selection and paywall rendering. Register only links
// this recipient can see and leave unavailable or personalized links direct.
export async function renderTrackedEmail(
  post: EmailPost & { id: string },
  options: EmailOptions & { member: NonNullable<EmailTarget["member"]> },
  register: (urls: string[]) => Promise<Map<number, string>>,
) {
  const directLinks = new Set([options.unsubscribe]);
  const message = compose(post, options, directLinks);
  const site = new URL(options.origin);
  const name = options.newsletter.name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  const ref = name.endsWith("newsletter") ? name : name + "-newsletter";
  const fragment = parseArticle(message.body);
  const targets: { href: { value: string }; to: string }[] = [];
  function collect(nodes: Node[]) {
    for (const node of nodes) {
      if (!("tagName" in node)) continue;
      if (node.tagName === "a") {
        const href = node.attrs.find((attr) => attr.name === "href");
        if (href && !directLinks.has(href.value)) {
          const to = destination(href.value, site, ref, post.id);
          if (to) targets.push({ href, to });
        }
      }
      collect(node.childNodes);
    }
  }
  collect(fragment.childNodes);
  // LinkReplacer preserves the original message on tracking failure. Never
  // catch errors in audience selection, URL validation or personalization.
  // Ghost registers destinations in order. A redirect exceeding the schema's
  // 2,000-character limit leaves prior rows intact but discards all replacements.
  const oversized = targets.findIndex(({ to }) => to.length > 2000);
  const eligible = oversized < 0 ? targets : targets.slice(0, oversized);
  let redirects;
  try {
    redirects = await register(eligible.map(({ to }) => to));
  } catch {
    return format(message);
  }
  if (oversized >= 0) return format(message);
  for (const [index, { href }] of targets.entries()) {
    const id = redirects.get(index);
    if (id) href.value = site.origin + "/r/" + id + "?m=" + encodeURIComponent(options.member.uuid);
  }
  return format({ ...message, body: serialize(fragment) });
}
