import { decodeHTMLStrict } from "entities";
import { z } from "zod";
import { cardHtml, checkLink, escapeHtml, textContent } from "./card-html";

const email = z.object({ type: z.literal("email"), html: z.string().nullish() });
const cta = z.object({
  type: z.literal("email-cta"),
  html: z.string().nullish(),
  segment: z.string().nullish(),
  buttonText: z.string().nullish(),
  buttonUrl: z.string().nullish(),
  alignment: z.enum(["left", "center", "right", ""]).nullish(),
  showButton: z.boolean().nullish(),
  showDividers: z.boolean().nullish(),
});
export const emailCards = [email, cta] as const;

// The full-width outer cell provides spacing. Only the inner button table
// follows the author's alignment. Keep the fill on the cell for mail clients.
export function emailButton(alignment: "left" | "center" | "right", href: string, label: string) {
  const text = label.trim() ? label.replace(/\n\s+/g, " ") : "";
  return (
    '<table class="kg-card kg-button-card" border="0" cellpadding="0" cellspacing="0" width="100%" style="width: 100%; margin: 0;">' +
    '<tbody><tr><td class="kg-card-spacing" valign="top" style="font-size: 18px; padding: 0 0 1.5em;">' +
    `<table class="btn" border="0" cellspacing="0" cellpadding="0" align="${alignment}" style="width: auto;">` +
    '<tbody><tr><td align="center" valign="top" bgcolor="#FF1A75" style="padding: 8px 20px 9px; background-color: #FF1A75; border-radius: 6px; text-align: center;">' +
    `<a href="${escapeHtml(href)}" style="color: #fff; display: inline-block; font-size: 15px; font-weight: 600; text-decoration: none;">${escapeHtml(text)}</a>` +
    "</td></tr></tbody></table></td></tr></tbody></table>"
  );
}

// The default newsletter palette is opaque, unlike the Source web colors.
const calloutColors = new Map([
  ["grey", "#f1f2f4"],
  ["white", "#fff"],
  ["blue", "#E9F6FB"],
  ["green", "#E8F8EA"],
  ["yellow", "#FCF4E3"],
  ["red", "#FBE9E9"],
  ["pink", "#FCEEF8"],
  ["purple", "#F2EDFC"],
  ["accent", "#FF1A75"],
]);

export function emailCalloutStyle(color: string) {
  const background = calloutColors.get(color);
  let style = "display: flex; margin: 0 0 1.5em 0; padding: 24px; border-radius: 8px;";
  if (background) style += " background: " + background + ";";
  if (color === "white") style += " border: 1px solid #dddedf;";
  if (color === "accent") style += " color: #fff;";
  return ` style="${style}"`;
}

// Ghost converts figures to divs after inlining CSS for Outlook.
export function emailFigure(classes: string, content: string, caption?: string | null) {
  const label = caption
    ? `<div class="kg-card-figcaption" style="text-align: center; padding: 10px 0; line-height: 1.5; color: rgba(0, 0, 0, 0.6); font-size: 13px;">${caption}</div>`
    : "";
  return `<div class="${classes}" style="margin: 0 0 1.5em; padding: 0;">${content}${label}</div>`;
}

// Outlook needs the border on a table cell. The hidden rule supplies the
// plain-text separator in clients that understand hr.
export const emailDivider =
  '<table class="kg-card kg-hr-card" role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">' +
  '<tbody><tr><td style="padding-top: 1.5em; padding-bottom: 3em;">' +
  '<!--[if !mso]><!-- --><hr style="display: none;"><!--<![endif]-->' +
  '<table class="kg-hr" role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">' +
  '<tbody><tr><td style="padding: 0; border-top: 1px solid #e0e7eb; font-size: 0; line-height: 0;">&nbsp;</td></tr></tbody></table>' +
  "</td></tr></tbody></table>";

type EmailCard = z.infer<typeof email> | z.infer<typeof cta>;

// A nonempty CTA splits delivery even when this recipient won't see it.
// Ghost decides this before trimming the HTML or filtering the audience.
export function splitsNewsletter(node: z.infer<typeof cta>) {
  const segment = node.segment || "status:free";
  if (segment !== "status:free" && segment !== "status:-free") return false;
  return !!(node.html || (node.showButton && node.buttonText && node.buttonUrl));
}

export type EmailTarget = {
  status: "free" | "paid" | null;
  postUrl: string;
  unsubscribe: string;
  testRecipient?: string;
  directLinks?: Set<string>;
  member?: {
    name: string | null;
    email: string;
    uuid: string;
    status: "free" | "paid" | "comped";
    tiers: string[];
  };
};

// The preview uses Ghost's example identity even if the publication has
// members. Substitute before validating links, so a replacement cannot
// turn an otherwise relative URL into a disallowed destination.
export function replacements(target: EmailTarget, origin: string) {
  const { member } = target;
  const name = member ? (member.name ?? "") : target.testRecipient ? "" : "Jamie Larson";
  const values = new Map([
    ["first_name", name.split(" ")[0]],
    ["name", name],
    ["email", member?.email ?? target.testRecipient ?? "jamie@example.com"],
    ["uuid", member?.uuid ?? "example-uuid"],
    ["status", member?.status === "comped" ? "complimentary" : (target.status ?? "paid")],
    ["unsubscribe_url", target.unsubscribe],
    ["manage_account_url", origin + "/#/portal/account"],
  ]);
  return (source: string, isLink = false) => {
    const value = source.replace(
      /%%\{(\w+)(?:,? *"([^"]*)")?\}%%/g,
      (token: string, key: string, fallback = "") =>
        values.has(key) ? values.get(key) || fallback : token,
    );
    // A shared redirect must never store recipient details or capabilities.
    // Track substitutions at their source, before URL encoding can hide them.
    if (isLink && value !== source) {
      const url = new URL(value, target.postUrl);
      // Ghost substitutes after resolving the URL. Preserve the literal
      // name in an absolute destination or a document-relative query.
      let href = url.href;
      if (URL.canParse(value)) href = value;
      else if (value.includes("?") && url.search)
        href = url.href.slice(0, url.href.indexOf("?")) + value.slice(value.indexOf("?"));
      target.directLinks?.add(href);
      return href;
    }
    return value;
  };
}

// The preheader cutoff counts the delimiters even when a shorter value
// will be substituted later. Unsupported helpers retain those delimiters.
function markHelpers(value: string) {
  return value.replace(/%%\{\w*(?:,? *"[^"]*")?\}%%|\{\w*(?:,? *"[^"]*")?\}/g, (token) =>
    token.startsWith("%%") ? token : "%%" + token + "%%",
  );
}

// A CTA uses a full-width table with a centered link and an empty
// paragraph for spacing, even when the author switches off the rules.
function ctaMarkup(node: z.infer<typeof cta>, html: string, href: string, label: string) {
  const alignment = node.alignment || "left";
  const center = alignment === "center" ? ' class="align-center" style="text-align: center;"' : "";
  const rule =
    node.showDividers === false
      ? ""
      : '<hr style="width: 100%; margin: 3em 0; padding: 0; height: 1px; border: 0; border-top: 1px solid #e0e7eb;">';
  const button =
    node.showButton && node.buttonUrl && node.buttonText
      ? '<div class="btn btn-accent">' +
        `<table border="0" cellspacing="0" cellpadding="0" align="${alignment}" width="100%" style="width: 100%;">` +
        '<tbody><tr><td align="center" valign="top" style="font-size: 18px;">' +
        `<a href="${escapeHtml(href)}" style="color: #FF1A75; text-decoration: underline;">${textContent(label)}</a>` +
        "</td></tr></tbody></table></div><p></p>"
      : "";
  // Ghost decides whether to keep the dividers before trimming whitespace.
  if (!node.html && !button) return "";
  return `<div${center}>${rule}${html}${button}${rule}</div>`;
}

export function renderEmailCard(node: EmailCard, origin: string, target?: EmailTarget) {
  // Import defaults affect rendering only. Even an explicit empty segment
  // means free subscribers. Filter before building the preheader or links.
  if (target && node.type === "email-cta") {
    const segment =
      target.status === "free" ? "status:free" : target.status === "paid" ? "status:-free" : null;
    if ((node.segment || "status:free") !== segment) return "";
  }
  const source = (node.html ?? "").replace(/\s+/g, " ").trim();
  // Validate authored and personalized URLs separately. Temporary helper
  // markers can make an otherwise valid hostname unparsable.
  const body = markHelpers(cardHtml(source, origin, "email"));
  let href = "";
  let label = "";
  if (node.type === "email-cta" && node.buttonUrl) {
    checkLink(node.buttonUrl, origin);
    href = decodeHTMLStrict(node.buttonUrl).replace(/\s+/g, " ");
    checkLink(href, origin);
    if (node.showButton && node.buttonText) {
      href = markHelpers(href);
      label = markHelpers(decodeHTMLStrict(node.buttonText).replace(/\s+/g, " "));
    }
  }
  if (!target) return "";
  const template = node.type === "email" ? body : ctaMarkup(node, body, href, label);
  if (!template.includes("%%{")) return template;
  const replace = replacements(target, origin);
  const personalized = cardHtml(body, origin, "email", replace);
  if (node.type === "email") return { template, html: personalized };
  const destination = label ? replace(href, true) : "";
  if (destination) checkLink(destination, origin);
  return { template, html: ctaMarkup(node, personalized, destination, replace(label)) };
}
