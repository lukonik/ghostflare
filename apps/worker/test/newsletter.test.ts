import { filterWebCards } from "@ghostflare/database";
import { expect, test } from "vitest";
import { newsletterFilter } from "../src/auth/newsletter-filter";
import { resolveCardUrls } from "../src/posts/card-html";
import { renderEmail, renderTrackedEmail } from "../src/posts/email";
import { renderLexical } from "../src/posts/lexical";
import { contentText } from "../src/posts/plaintext";

const scope = "newsletters.slug:'weekly'+email_disabled:0";
test("parse the picker counts and recipient unions without dropping unknown constraints", () => {
  expect(newsletterFilter(scope + "+status:free")).toEqual({
    newsletterSlug: "weekly",
    paidOnly: false,
    segments: ["free"],
  });
  expect(newsletterFilter(scope + "+status:-free+(tier:'2025',tier:shore,tier_id:abc)")).toEqual({
    newsletterSlug: "weekly",
    paidOnly: true,
    segments: [{ tierSlug: "2025" }, { tierSlug: "shore" }, { tierId: "abc" }],
  });
  for (const extra of [
    "+()",
    "+status:free,status:-free",
    "+(status:free,)",
    "+(tier:-vip)",
    "+(label:vip,status:free)",
    "+(status:paid)+unknown:1",
  ]) {
    expect(newsletterFilter(scope + extra), extra).toBeUndefined();
  }
  expect(newsletterFilter("newsletters.slug:daily")).toBeUndefined();
});

const origin = "https://ferry.example.test";
const options = {
  origin,
  site: "Ferry & Pier",
  newsletter: { name: "Weekly", slug: "weekly" },
  unsubscribe: origin + "/unsubscribe/?uuid=example-uuid&newsletter=weekly",
  status: "paid",
  tier: "harbor",
} as const;
const card = (buttonText: string, memberSegment: string) => ({
  type: "button",
  buttonText,
  buttonUrl: "/timetable/?line=1&boat=2#arrivals",
  visibility: {
    web: { memberSegment: "status:free,status:-free", nonMember: true },
    email: { memberSegment },
  },
});
const paragraph = (text: string) => ({
  type: "paragraph",
  children: [{ type: "text", text }],
});
function post(...children: unknown[]) {
  return {
    title: "News <today>",
    email_subject: null,
    slug: "news",
    uuid: "draft-id",
    status: "draft",
    visibility: "tiers",
    tiers: [{ slug: "harbor" }],
    authors: [{ name: "L. & A." }],
    publishedAt: null,
    custom_excerpt: null,
    featureImage: null,
    featureImageAlt: null,
    lexical: JSON.stringify({ root: { type: "root", children } }),
    get html() {
      return renderLexical(this.lexical, origin);
    },
  } as const;
}

test("callout links stay relative in the free preheader and resolve in the web and email bodies", () => {
  const draft = post({
    type: "callout",
    calloutEmoji: null,
    calloutText:
      '<section>Take  <a href="/desk//tickets">tickets</a><br>  <a href="#pier">here</a></section>',
  });
  const html = renderLexical(draft.lexical, origin);
  expect(html).toContain(
    `Take  <a href="${origin}/desk/tickets">tickets</a><br>  <a href="#pier">here</a>`,
  );
  expect(contentText(html)).toBe("💡Take tickets\nhere");
  const preview = renderEmail(draft, { ...options, status: "free" });
  expect(preview.html).toContain("💡Take tickets [/desk//tickets]\nhere</span>");
  expect(preview.plaintext).toContain(
    `💡Take tickets [${origin}/desk//tickets]\nhere [${origin}/p/draft-id/#pier]`,
  );
});

test("the web gate encloses the whole callout and never enters the newsletter", () => {
  const visibility = {
    web: { nonMember: false, memberSegment: "status:free,status:-free" },
    email: { memberSegment: "status:free" },
  };
  const callout = {
    type: "callout",
    calloutEmoji: "⚓",
    calloutText: '<strong>Launch</strong> at <a href="/pier/">Pier nine</a>',
    visibility,
  };
  const draft = post(callout);
  expect(draft.html).toBe(
    '\n<!--kg-gated-block:begin nonMember:false memberSegment:"status:free,status:-free" -->' +
      '<div class="kg-card kg-callout-card kg-callout-card-blue"><div class="kg-callout-emoji">⚓</div>' +
      `<div class="kg-callout-text"><strong>Launch</strong> at <a href="${origin}/pier/">Pier nine</a></div></div>` +
      "<!--kg-gated-block:end-->\n",
  );
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail({ ...draft, visibility: "public" }, { ...options, status });
    for (const body of [mail.html, mail.plaintext]) {
      expect(body).not.toContain("kg-gated-block");
      for (const token of ["Launch", "Pier nine", "/pier/", "⚓"])
        expect(body.includes(token), token).toBe(status === "free");
    }
  }
});

test("a web restriction covers the whole image but leaves the newsletter selection independent", () => {
  const image = {
    type: "image",
    src: origin + "/ferry.jpg",
    alt: "Deck view",
    caption: "<strong>Sunset</strong>",
    href: origin + "/trips/",
  };
  const email = { memberSegment: "status:free" };
  const web = { nonMember: false, memberSegment: "status:-free" };
  const draft = post({ ...image, visibility: { web, email } });
  expect(draft.html).toBe(
    '\n<!--kg-gated-block:begin nonMember:false memberSegment:"status:-free" -->' +
      post(image).html +
      "<!--kg-gated-block:end-->\n",
  );
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail({ ...draft, visibility: "public" }, { ...options, status });
    expect(mail.html).not.toContain("kg-gated-block");
    for (const token of [image.src, image.alt, image.href, "Sunset"])
      expect(mail.html.includes(token), token).toBe(status === "free");
  }
  // An absent source produces no figure, so even a restricted image has no markers.
  expect(post({ ...image, src: " ", visibility: { web, email } }).html).toBe("");
  const hidden = { web: { nonMember: false, memberSegment: "" }, email };
  expect(post({ ...image, visibility: hidden }).html).toBe("");
});

test("restricted web audiences require a supported card and complete current settings", () => {
  const web = { nonMember: false, memberSegment: "status:free" };
  const visibility = { web, email: { memberSegment: "" } };
  for (const invalid of [
    { type: "callout", visibility: { web } },
    { type: "callout", visibility: { emailOnly: true } },
    { type: "callout", visibility: { ...visibility, web: { ...web, memberSegment: "other" } } },
    { type: "horizontalrule", visibility },
    { type: "codeblock", code: "Example", visibility },
  ])
    expect(() => post(invalid).html).toThrow();
});

test("adjacent callouts keep explicit breaks, nonbreaking spaces and the empty emoji choice", () => {
  const draft = post(
    paragraph("Start"),
    { type: "callout", calloutEmoji: "", calloutText: "<br>Line<br><br><br>Next" },
    { type: "callout", calloutEmoji: "", calloutText: "&nbsp;<mark>time</mark><br>" },
    paragraph("End"),
  );
  const expected = "Start\n\n\nLine\n\n\nNext\u00a0time\n\n\nEnd";
  expect(contentText(renderLexical(draft.lexical, origin))).toBe(expected);
  expect(renderEmail(draft, options).plaintext).toContain(expected);
});

test("email separates buttons from callouts and keeps inline image captions on the same line", () => {
  const first = { type: "callout", calloutEmoji: "", calloutText: "One" };
  const button = { type: "button", buttonText: "Button", buttonUrl: "/times/" };
  const image = { type: "image", src: origin + "/ferry.jpg", caption: "Caption" };
  const draft = post(first, button, first, image, { ...first, calloutText: "Two" });
  const preview = renderEmail(draft, { ...options, status: "free" });
  const expected = `One\n\nButton [${origin}/times/]\n\nOneCaptionTwo`;
  expect(preview.html).toContain(expected + "</span>");
  expect(preview.plaintext).toContain(expected);
});

test("newsletter buttons decode complete entities once and keep literal query keys", () => {
  const draft = post({
    type: "button",
    buttonText: "Go &lt;now&gt; &amp; wait",
    buttonUrl: "/times/?pier=1&amp;day=2&copy-id=3",
  });
  const mail = renderEmail(draft, options);
  expect(mail.html).toContain(`href="${origin}/times/?pier=1&amp;day=2&amp;copy-id=3"`);
  expect(mail.html).toContain(">Go &lt;now&gt; &amp; wait</a>");
  expect(mail.plaintext).toContain(`Go <now> & wait [${origin}/times/?pier=1&day=2&copy-id=3]`);
});

test("saving a button validates the decoded newsletter destination as well as the web URL", () => {
  const draft = post({ type: "button", buttonUrl: "file&colon;///notes" });
  expect(() => renderLexical(draft.lexical, origin)).toThrow("Unsupported card link");
  expect(() => renderEmail(draft, options)).toThrow("Unsupported card link");
});

test.each([
  { nonMember: false, memberSegment: "" },
  { nonMember: true, memberSegment: "status:gold" },
  { nonMember: false, memberSegment: "status:paid" },
])("a button hidden on the web (%j) still validates its link and respects email access", (web) => {
  const button = (label: string, memberSegment: string) => ({
    ...card(label, memberSegment),
    visibility: { web, email: { memberSegment } },
  });
  const everyone = button("All departures", "status:free,status:-free");
  const draft = post(
    everyone,
    button("Cancelled departure", ""),
    button("Invalid audience", "status:gold"),
  );
  expect(draft.html).toBe("");
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail(draft, { ...options, status });
    for (const body of [mail.html, mail.plaintext]) {
      expect(body).toContain("All departures");
      expect(body).not.toContain("Cancelled departure");
      expect(body).not.toContain("Invalid audience");
    }
  }
  const invalid = post({ ...everyone, buttonUrl: "file&colon;///notes" });
  expect(() => invalid.html).toThrow("Unsupported card link");
});

test("legacy hidden buttons select newsletter readers without adding web content", () => {
  const free = {
    ...card("Free sailing", ""),
    visibility: { emailOnly: true, segment: "status:free" },
  };
  const paid = {
    ...card("Paid sailing", ""),
    visibility: { showOnWeb: false, showOnEmail: true, segment: "status:paid" },
  };
  const draft = post(paragraph("Before"), free, paid, paragraph("After"));
  expect(draft.html).toBe("<p>Before</p><p>After</p>");
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail(draft, { ...options, status });
    for (const body of [mail.html, mail.plaintext]) {
      expect(body.includes("Free sailing")).toBe(status === "free");
      expect(body.includes("Paid sailing")).toBe(status === "paid");
    }
  }
  const invalid = post({ ...free, buttonUrl: "file&colon;///notes" });
  expect(() => invalid.html).toThrow("Unsupported card link");
});

test("legacy public buttons keep their web links when email is segmented or disabled", () => {
  const button = (label: string, visibility: object) => ({ ...card(label, ""), visibility });
  const free = button("Free sailing", { emailOnly: false, segment: "status:free" });
  const paid = button("Paid sailing", {
    showOnWeb: true,
    showOnEmail: true,
    segment: "status:paid",
  });
  const webOnly = button("Web timetable", {
    showOnWeb: true,
    showOnEmail: false,
    segment: "status:paid",
  });
  const draft = post(free, paid, webOnly);
  expect(contentText(draft.html)).toBe("Free sailingPaid sailingWeb timetable");
  expect(draft.html).not.toContain("kg-gated-block");
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail(draft, { ...options, status });
    for (const body of [mail.html, mail.plaintext]) {
      expect(body.includes("Free sailing")).toBe(status === "free");
      expect(body.includes("Paid sailing")).toBe(status === "paid");
      expect(body).not.toContain("Web timetable");
    }
  }
  const invalid = post({ ...webOnly, buttonUrl: "file&colon;///notes" });
  expect(() => invalid.html).toThrow("Unsupported card link");
});

test.each([false, true])(
  "an omitted email flag ignores the legacy segment with showOnWeb %s",
  (showOnWeb) => {
    const button = (buttonText: string, visibility: object) => ({
      ...card(buttonText, ""),
      visibility: { showOnWeb, ...visibility },
    });
    const shared = button("All sailings", { segment: "status:paid" });
    const draft = post(
      shared,
      button("No segment", {}),
      button("Paid sailing", { showOnEmail: true, segment: "status:paid" }),
      button("No mail", { showOnEmail: false, segment: "status:paid" }),
    );
    expect(contentText(draft.html)).toBe(
      showOnWeb ? "All sailingsNo segmentPaid sailingNo mail" : "",
    );
    for (const status of ["free", "paid", null] as const) {
      const mail = renderEmail(draft, { ...options, status });
      for (const body of [mail.html, mail.plaintext]) {
        expect(body).toContain("All sailings");
        expect(body).toContain("No segment");
        expect(body.includes("Paid sailing")).toBe(status === "paid");
        expect(body).not.toContain("No mail");
      }
    }
    const invalid = post({ ...shared, buttonUrl: "file&colon;///notes" });
    expect(() => invalid.html).toThrow("Unsupported card link");
  },
);

test("an omitted web flag keeps legacy buttons public regardless of the email audience", () => {
  const button = (label: string, visibility: object) => ({ ...card(label, ""), visibility });
  const disabled = button("Harbor map", { showOnEmail: false, segment: "status:paid" });
  const draft = post(
    button("North pier", { showOnEmail: true, segment: "status:paid" }),
    disabled,
    button("Channel map", { showOnEmail: true }),
    button("Sunday ferry", { showOnEmail: false }),
  );
  expect(contentText(draft.html)).toBe("North pierHarbor mapChannel mapSunday ferry");
  expect(draft.html).not.toContain("kg-gated-block");
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail(draft, { ...options, status });
    for (const body of [mail.html, mail.plaintext]) {
      expect(body.includes("North pier")).toBe(status === "paid");
      expect(body).toContain("Channel map");
      expect(body).not.toContain("Harbor map");
      expect(body).not.toContain("Sunday ferry");
    }
  }
  const invalid = post({ ...disabled, buttonUrl: "file&colon;///notes" });
  expect(() => invalid.html).toThrow("Unsupported card link");
});

test("buttons with no legacy flags use both public defaults even with a segment", () => {
  const empty = { ...card("Dock map", ""), visibility: {} };
  const paid = { ...card("Sailing times", ""), visibility: { segment: "status:paid" } };
  const draft = post(empty, paid);
  expect(contentText(draft.html)).toBe("Dock mapSailing times");
  expect(draft.html).not.toContain("kg-gated-block");
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail(draft, { ...options, status });
    for (const body of [mail.html, mail.plaintext]) {
      expect(body).toContain("Dock map");
      expect(body).toContain("Sailing times");
    }
  }
  const invalid = post({ ...paid, buttonUrl: "file&colon;///notes" });
  expect(() => invalid.html).toThrow("Unsupported card link");
});

test("legacy flags cannot bypass validation of incomplete or mixed audiences", () => {
  for (const visibility of [
    { web: { nonMember: true, memberSegment: "status:gold" } },
    { web: { nonMember: "yes", memberSegment: "status:gold" }, email: { memberSegment: "" } },
    { web: { nonMember: true, memberSegment: "status:gold" }, email: {} },
    { segment: "unknown" },
    { segment: null },
    { segment: "status:paid", unknown: false },
    { email: { memberSegment: "status:free" } },
    { web: { nonMember: false, memberSegment: "status:-free" } },
    { showOnEmail: null },
    { showOnEmail: "false" },
    { showOnEmail: true, segment: "unknown" },
    { showOnEmail: false, web: { nonMember: false } },
    { showOnEmail: true, email: { memberSegment: "status:free" } },
    { showOnEmail: true, emailOnly: true },
    { emailOnly: true, web: { nonMember: true } },
    { showOnWeb: false, showOnEmail: true, email: { memberSegment: "status:free" } },
    { emailOnly: false, showOnWeb: false, showOnEmail: true },
    { showOnWeb: false, segment: "unknown" },
    { showOnWeb: true, showOnEmail: null },
    { showOnWeb: false, email: { memberSegment: "status:paid" } },
    { showOnWeb: true, web: { nonMember: false } },
    { emailOnly: false, email: { memberSegment: "status:paid" } },
    { showOnWeb: true, showOnEmail: true, web: { nonMember: false } },
  ]) {
    const draft = post({ ...card("Mixed flags", ""), visibility });
    expect(() => draft.html).toThrow();
  }
});

test("empty callout links contribute their destination without brackets", () => {
  const draft = post({
    type: "callout",
    calloutEmoji: "",
    calloutText: 'Go <a href="/x//y?q=a//b"> </a>',
  });
  expect(renderLexical(draft.lexical, origin)).toContain(`href="${origin}/x/y?q=a/b"`);
  const preview = renderEmail(draft, { ...options, status: "free" });
  expect(preview.html).toContain("Go /x//y?q=a//b</span>");
  expect(preview.plaintext).toContain(`Go ${origin}/x//y?q=a//b`);
});

test("unwrapping callout blocks still validates nested links and leaves caption rules unchanged", () => {
  const badLink = post({
    type: "callout",
    calloutText: '<div><a href="file:///notes">Notes</a></div>',
  });
  expect(() => renderLexical(badLink.lexical, origin)).toThrow("Unsupported card link");
  const badAttribute = post({ type: "callout", calloutText: '<h2 id="header">Notes</h2>' });
  expect(() => renderLexical(badAttribute.lexical, origin)).toThrow("Unsupported card attribute");
  const code = post({ type: "codeblock", code: "sample", caption: "<h2>Notes</h2>" });
  expect(() => renderLexical(code.lexical, origin)).toThrow("Unsupported card HTML");
});

test("adjacent code blocks keep their whitespace with separate web and email captions", () => {
  const code = "\n  list(1,  2);\n\n\n\treturn 1;  ";
  const draft = post(
    paragraph("Start"),
    { type: "codeblock", code },
    { type: "horizontalrule" },
    { type: "codeblock", code, caption: "<p>Second <strong>sample</strong></p>" },
    paragraph("End"),
  );
  expect(contentText(renderLexical(draft.lexical, origin))).toBe(
    ["Start", code, code, "End"].join("\n\n"),
  );
  const email = renderEmail(draft, options);
  expect(email.plaintext).toContain(
    ["Start", code, "-".repeat(40), "\u00a0", code, "Second sample", "End"].join("\n\n"),
  );
});

test("an empty code sample still validates the caption before omitting the card", () => {
  const blank = { type: "codeblock", code: null, language: null };
  expect(renderLexical(post({ ...blank, caption: null }).lexical, origin)).toBe("");
  const invalid = post({ ...blank, caption: '<a href="file:///notes">Notes</a>' });
  expect(() => renderLexical(invalid.lexical, origin)).toThrow("Unsupported card link");
});

test("tracking keeps code line endings and leaves empty and email links direct", async () => {
  const code = "if (ready) {\r\n  leave();\r}";
  const caption = '<a href="mailto:desk@example.test">desk@example.test</a> <a href="">blank</a>';
  const article = post({ type: "codeblock", code, caption });
  const member = {
    name: null,
    email: "reader@example.test",
    uuid: "reader",
    status: "free" as const,
    tiers: [],
  };
  const result = await renderTrackedEmail(
    { ...article, id: "post", status: "published" },
    {
      member,
      origin,
      site: options.site,
      newsletter: options.newsletter,
      unsubscribe: options.unsubscribe,
    },
    async () => new Map(),
  );
  expect(result.html).toContain('href="mailto:desk@example.test" target="_blank"');
  expect(result.html).toContain('href="" target="_blank"');
  expect(result.plaintext).toContain(code + "\n\ndesk@example.test blank\n");
});

test("resolve links against the draft and published URL without click tracking or markup injection", () => {
  const draft = post({
    type: "paragraph",
    children: [
      {
        type: "link",
        url: "details?a=1&b=2#pier",
        children: [{ type: "text", format: 2, text: "<Board>" }],
      },
    ],
  });
  const preview = renderEmail(draft, options);
  expect(preview.html).toContain('href="' + origin + '/p/draft-id/details?a=1&amp;b=2#pier"');
  expect(preview.html).toContain("<em>&lt;Board&gt;</em>");
  expect(preview.html).not.toContain("<today>");
  expect(preview.subject).toBe("News <today>");
  const published = renderEmail(
    { ...draft, status: "published", email_subject: "New timetable" },
    options,
  );
  expect(published.subject).toBe("New timetable");
  expect(published.plaintext).toContain("<Board> [" + origin + "/news/details?a=1&b=2#pier]");
  expect(published.html).not.toContain("draft-id");
  const unsafe = draft.lexical.replace("details?", "javascript:");
  expect(() => renderLexical(unsafe, origin)).toThrow("Unsupported card link");
});

test("an oversized tagged link keeps earlier registrations and sends the original message", async () => {
  const first = "https://shore.invalid/first";
  const long = "https://shore.invalid/".padEnd(2001 - "?ref=ferry.example.test".length, "x");
  const article = {
    ...post({
      type: "email",
      html: `<a href="${first}">First</a> <a href="${long}">Long</a> <a href="https://shore.invalid/last">Last</a>`,
    }),
    id: "post",
    status: "published" as const,
  };
  const delivery = {
    origin,
    site: options.site,
    newsletter: options.newsletter,
    unsubscribe: options.unsubscribe,
    member: {
      name: "Local Reader",
      email: "reader@example.test",
      uuid: "reader",
      status: "free" as const,
      tiers: [],
    },
  };
  const registered: string[] = [];
  const result = await renderTrackedEmail(article, delivery, async (urls) => {
    registered.push(...urls);
    return new Map(urls.map((_, index) => [index, "redirect-" + index]));
  });
  expect(registered.filter((url) => url.startsWith("https://shore.invalid/"))).toEqual([
    first + "?ref=ferry.example.test",
  ]);
  expect(result).toEqual(renderEmail(article, delivery));
});

test("a hidden oversized link cannot disable tracking or appear after registration fails", async () => {
  const hidden = "https://shore.invalid/private/".padEnd(2001, "x");
  const article = {
    ...post(
      card("Timetable", "status:free"),
      { type: "paywall" },
      { type: "button", buttonText: "Private", buttonUrl: hidden },
    ),
    id: "post",
    status: "published" as const,
  };
  const delivery = {
    origin,
    site: options.site,
    newsletter: options.newsletter,
    unsubscribe: options.unsubscribe,
    member: {
      name: "Free Reader",
      email: "reader@example.test",
      uuid: "reader",
      status: "free" as const,
      tiers: [],
    },
  };
  const registrations: string[][] = [];
  const tracked = await renderTrackedEmail(article, delivery, async (urls) => {
    registrations.push(urls);
    return new Map([[urls.findIndex((url) => url.startsWith(origin + "/timetable/")), "ferry"]]);
  });
  const direct = await renderTrackedEmail(article, delivery, async (urls) => {
    registrations.push(urls);
    throw new Error("Registration unavailable");
  });
  expect(registrations).toHaveLength(2);
  expect(registrations[1]).toEqual(registrations[0]);
  expect(registrations.flat().join(" ")).not.toContain("shore.invalid");
  expect(tracked.html).toContain(origin + "/r/ferry?m=reader");
  expect(direct).toEqual(renderEmail(article, delivery));
  for (const message of [tracked, direct]) {
    expect(message.html).not.toContain("shore.invalid");
    expect(message.plaintext).not.toContain("shore.invalid");
  }
});

test("register only visible shared destinations and keep substitutions in the individual message", async () => {
  const article = post(
    card("Timetable", "status:free"),
    {
      type: "email",
      html: '<a href="/profile/{name}?address={email}">Account</a> <a href="mailto:staff@example.test">Contact</a> <a href="https://outside.example.test/path?a=/b#top">External</a>',
    },
    { type: "email-cta", showButton: true, buttonText: "Leave", buttonUrl: "{unsubscribe_url}" },
    { type: "email-cta", showButton: true, buttonText: "Reader", buttonUrl: "/me/{uuid}" },
    { type: "paywall" },
    { type: "button", buttonText: "Private", buttonUrl: "/restricted" },
  );
  const member = {
    name: "Test Reader",
    email: "local@example.test",
    uuid: crypto.randomUUID(),
    status: "free" as const,
    tiers: [],
  };
  const unsubscribe = origin + "/unsubscribe/?uuid=" + member.uuid + "&key=private";
  const registered: string[] = [];
  const timetable =
    origin +
    "/timetable/?line=1&boat=2&ref=weekly-newsletter&attribution_id=post&attribution_type=post#arrivals";
  const result = await renderTrackedEmail(
    { ...article, id: "post", status: "published" },
    { member, origin, site: options.site, newsletter: options.newsletter, unsubscribe },
    async (urls) => {
      registered.push(...urls);
      // Other URLs exceed the provider budget and should still work directly.
      return new Map([[urls.indexOf(timetable), "redirect"]]);
    },
  );
  expect(registered).toContain(timetable);
  expect(registered).toContain("https://outside.example.test/path?a=/b&ref=ferry.example.test#top");
  expect(registered.join(" ")).not.toMatch(
    /profile|local@|\/me\/|unsubscribe|mailto:|restricted|ghost\.org|private/,
  );
  expect(registered.join(" ")).not.toContain(member.uuid);
  for (const part of [result.html, result.plaintext]) {
    expect(part).toContain(origin + "/r/redirect?m=" + member.uuid);
    expect(part).toContain(origin + "/profile/Test%20Reader?address=local@example.test");
    expect(part).toContain(origin + "/me/" + member.uuid);
    expect(part).toContain("https://outside.example.test/path?a=/b#top");
    expect(part).not.toContain("/restricted");
  }
  expect(result.plaintext).toContain(unsubscribe);
});

test("post access and email card audiences are separate, including the hidden preheader", () => {
  const draft = post(
    card("Open only on web", ""),
    card("Unrecognized", "future"),
    card("Free note", "status:free"),
    card("Paying readers", "status:-free"),
    { type: "paywall" },
    paragraph("Private departure"),
  );
  expect(renderLexical(draft.lexical, origin)).toContain("Open only on web");
  for (const [status, tier, access] of [
    ["free", null, false],
    ["paid", "other", false],
    ["paid", "harbor", true],
    ["paid", null, true],
    [null, null, true],
  ] as const) {
    const preview = renderEmail(draft, { ...options, status, tier });
    for (const body of [preview.html, preview.plaintext]) {
      expect(body).not.toContain("Open only on web");
      expect(body).not.toContain("Unrecognized");
      expect(body.includes("Free note")).toBe(status === "free");
      expect(body.includes("Paying readers")).toBe(status === "paid");
      expect(body.includes("Private departure")).toBe(access);
      expect(body.includes("Upgrade to continue reading")).toBe(!access);
    }
  }
});

test("legacy card flags distinguish an omitted audience from an explicit combined segment", () => {
  const { web } = card("", "").visibility;
  const draft = post(
    paragraph("Departure board"),
    {
      type: "callout",
      calloutText: "Web announcement",
      visibility: { web, showOnEmail: true, segment: web.memberSegment },
    },
    {
      ...card("All crossings", ""),
      visibility: { web, segment: "status:free" },
    },
    {
      ...card("Last crossing", ""),
      visibility: { web, emailOnly: false, segment: "status:paid" },
    },
  );
  expect(draft.html).toContain("Web announcement");
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail(draft, { ...options, status });
    for (const part of [mail.html, mail.plaintext]) {
      expect(part).not.toContain("Web announcement");
      expect(part).toContain("All crossings");
      expect(part.includes("Last crossing")).toBe(status === "paid");
    }
  }
});

test("personalize the delivery for one reader and check all their tiers before revealing gated text", () => {
  const article = post(
    { type: "email", html: '<p>{first_name, "Friend"} • {email} • {status}</p>' },
    { type: "paywall" },
    paragraph("Harbor schedules"),
  );
  const member = {
    email: "reader@example.test",
    name: null,
    uuid: "reader",
    status: "comped" as const,
    tiers: ["channel"],
  };
  const send = (reader: Omit<typeof member, "name"> & { name: string | null }) =>
    renderEmail(article, {
      member: reader,
      origin,
      site: options.site,
      newsletter: options.newsletter,
      unsubscribe: origin + "/unsubscribe/?uuid=reader",
    });
  const locked = send(member);
  for (const part of [locked.html, locked.plaintext]) {
    expect(part).toContain("Friend • reader@example.test • complimentary");
    expect(part).not.toContain("Harbor schedules");
    expect(part).not.toContain("Jamie");
  }
  const allowed = send({ ...member, name: "<Sam> West", tiers: ["channel", "harbor"] });
  expect(allowed.html).toContain("&lt;Sam&gt; • reader@example.test");
  expect(allowed.plaintext).toContain("<Sam> • reader@example.test");
  for (const part of [allowed.html, allowed.plaintext]) expect(part).toContain("Harbor schedules");
});

test("email-only cards validate before save and keep example details out of web views", () => {
  const draft = post(
    {
      type: "email",
      html: '<p>Hello <code><span>{first_name, "friend"}</span></code>. <a href="{manage_account_url}">Account</a></p>',
    },
    {
      type: "email-cta",
      segment: "status:-free",
      showButton: true,
      buttonText: "Manage",
      buttonUrl: "{unsubscribe_url}",
      alignment: "center",
    },
  );
  expect(renderLexical(draft.lexical, origin)).toBe("");
  const paid = renderEmail(draft, options);
  expect(paid.html).toContain("Hello <span>Jamie</span>");
  expect(paid.html).toContain('href="https://ferry.example.test/#/portal/account"');
  expect(paid.plaintext).toContain("Manage [" + options.unsubscribe + "]");
  expect(renderEmail(draft, { ...options, status: "free" }).html).not.toContain(">Manage<");
  for (const block of [
    { type: "email", html: '<a href="javascript:alert(1)">Click</a>' },
    { type: "email", html: '<span onmouseover="alert(1)">Hello</span>' },
    { type: "email-cta", buttonUrl: "javascript:alert(1)", showButton: false },
    { type: "email-cta", html: "<script>bad()</script>", segment: "status:free" },
  ]) {
    expect(() => renderLexical(post(block).lexical, origin)).toThrow();
  }
});

test("adjacent inline image captions share a line after newsletter filtering", () => {
  const image = { type: "image", src: origin + "/dock.png" };
  const draft = post(
    paragraph("Begin"),
    { ...image, href: origin + "/dock/", caption: "<strong>Dock</strong>" },
    { ...image, caption: "Hidden", visibility: card("", "").visibility },
    { ...image, href: origin + "/bay/", caption: "Bay" },
    paragraph("End"),
  );
  const mail = renderEmail(draft, options);
  const line = origin + "/dock/Dock" + origin + "/bay/Bay";
  const text = "Begin\n\n" + line + "\n\nEnd";
  expect(mail.html).toContain(text + "</span>");
  expect(mail.plaintext).toContain(text);
});

test("linked image captions keep destinations, inline spacing and blank lines in email", () => {
  const image = { type: "image", src: "../dock.png", width: 1280, height: 800 };
  for (const [href, caption, label] of [
    ["mailto:desk@example.test", "Example", "desk@example.testExample"],
    ["#", "  Ferry    Boats   ", "Ferry Boats"],
    ["/foo/", "<br>", origin + "/foo/\n"],
    ["/foo/", "<p>  </p>", origin + "/foo/\n\n"],
    ["/foo/", "<p>Crossing</p>", origin + "/foo/\n\nCrossing"],
  ]) {
    const draft = post(paragraph("Begin"), { ...image, href, caption }, paragraph("End"));
    const email = renderEmail(draft, options);
    expect(email.plaintext).toContain("Begin\n\n" + label + "\n\nEnd");
    expect(email.html).toContain('target="_blank"><img src="../dock.png"');
    expect(email.html).toContain('width="600" height="375"');
  }
});

test("file labels are plain text on the web and decode entities once in the newsletter", () => {
  const file = {
    type: "file",
    src: origin + "/content/files/2026/12/times.txt",
    fileTitle: "File &amp; travel",
    fileCaption: "<b>Notes</b>",
    fileName: "times.txt",
    fileSize: 1536,
  };
  const draft = post(paragraph("Start"), file, paragraph("End"));
  const web = renderLexical(draft.lexical, origin);
  expect(web).toContain("File &amp;amp; travel");
  expect(web).toContain('title="Download" download=""');
  const email = renderEmail(draft, options);
  expect(email.html).toContain(">File &amp; travel</a>");
  expect(email.html).toContain(">&lt;b&gt;Notes&lt;/b&gt;</a>");
  expect(email.html).not.toContain(file.src);
  const url = origin + "/p/draft-id/";
  expect(email.plaintext).toContain("Start" + "\n".repeat(14) + "File & travel [" + url + "]");
  expect(email.plaintext).toContain("<b>Notes</b> [" + url + "]");
  expect(email.plaintext).toContain("times.txt • 2 KB [" + url + "]");
  expect(email.plaintext).toContain(url + "\n".repeat(8) + "End");
});

test("a restricted file links directly to the upload in the selected newsletter", () => {
  const file = {
    type: "file",
    src: origin + "/content/files/2026/12/ferry.txt",
    fileName: "ferry.txt",
    fileTitle: "Timetable",
    fileCaption: "Departures",
  };
  const web = { nonMember: false, memberSegment: "status:-free" };
  const email = { memberSegment: "status:free" };
  const draft = post({ ...file, visibility: { web, email } });
  expect(draft.html).toBe(
    '\n<!--kg-gated-block:begin nonMember:false memberSegment:"status:-free" -->' +
      post(file).html +
      "<!--kg-gated-block:end-->\n",
  );
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail({ ...draft, visibility: "public" }, { ...options, status });
    expect(mail.html.split(`href="${file.src}"`).length - 1).toBe(status === "free" ? 4 : 0);
    for (const body of [mail.html, mail.plaintext]) {
      expect(body).not.toContain("kg-gated-block");
      for (const token of [file.src, file.fileTitle, file.fileCaption, file.fileName])
        expect(body.includes(token), token).toBe(status === "free");
    }
  }
  expect(post({ ...file, src: " ", visibility: { web, email } }).html).toBe("");
  const hidden = { web: { nonMember: false, memberSegment: "" }, email };
  expect(post({ ...file, visibility: hidden }).html).toBe("");
  expect(() => post({ ...file, visibility: hidden, src: origin + "/other.txt" }).html).toThrow(
    "Invalid asset URL",
  );
  // Restricting either guests or a single member segment changes the destination.
  for (const audience of [
    { nonMember: false, memberSegment: "status:free,status:-free" },
    { nonMember: true, memberSegment: "status:-free" },
    hidden.web,
  ]) {
    const restricted = post({ ...file, visibility: { web: audience, email } });
    const mail = renderEmail(
      { ...restricted, visibility: "public" },
      { ...options, status: "free" },
    );
    expect(mail.plaintext).toContain(`Timetable [${file.src}]`);
  }
});

test("newsletter file cards respect the audience and never substitute an unrelated asset", () => {
  const src = origin + "/content/files/2026/12/notes.txt";
  const file = {
    type: "file",
    src,
    fileName: "notes.txt",
    visibility: card("link", "status:-free").visibility,
  };
  const draft = post(file);
  const free = renderEmail(draft, { ...options, status: "free" });
  expect(free.html).not.toContain("notes.txt");
  expect(free.plaintext).not.toContain("notes.txt");
  expect(renderEmail(draft, options).plaintext).toContain("notes.txt • 0 Byte");
  for (const invalid of [
    origin + "/other.txt",
    origin + "/content/media/2026/12/video.mp4",
    "https://other.example.test/content/files/2026/12/notes.txt",
  ]) {
    const bad = post({ ...file, src: invalid });
    expect(() => renderLexical(bad.lexical, origin)).toThrow("Invalid asset URL");
    expect(() => renderEmail(bad, options)).toThrow("Invalid asset URL");
  }
});

const recording = {
  type: "audio",
  src: origin + "/content/media/2026/12/harbor.wav",
  title: "High &amp; <b>low</b>",
  duration: 3610.75,
};

test("a paid web player links to the recording for every newsletter member", () => {
  const web = { nonMember: false, memberSegment: "status:-free" };
  const email = { memberSegment: "status:free,status:-free" };
  const draft = post({ ...recording, visibility: { web, email } });
  expect(draft.html).toBe(
    '\n<!--kg-gated-block:begin nonMember:false memberSegment:"status:-free" -->' +
      post(recording).html +
      "<!--kg-gated-block:end-->\n",
  );
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail({ ...draft, visibility: "public" }, { ...options, status });
    expect(mail.html.split(`href="${recording.src}"`).length - 1).toBe(5);
    expect(mail.plaintext).toContain(`60:10 • Click to play audio [${recording.src}]`);
    expect(mail.html).not.toContain("kg-gated-block");
  }
});

test("a hidden player still validates the recording and artwork before omission", () => {
  const visibility = {
    web: { nonMember: false, memberSegment: "" },
    email: { memberSegment: "status:free" },
  };
  const clip = { ...recording, visibility };
  expect(post(clip).html).toBe("");
  expect(() => post({ ...clip, src: origin + "/other.wav" }).html).toThrow("Invalid asset URL");
  expect(() => post({ ...clip, src: "", thumbnailSrc: "/bad.png" }).html).toThrow(
    "Invalid media thumbnail",
  );
  const draft = { ...post(clip), visibility: "public" } as const;
  const free = renderEmail(draft, { ...options, status: "free" });
  expect(free.plaintext).toContain(recording.src);
  const paid = renderEmail(draft, options);
  for (const body of [paid.html, paid.plaintext]) {
    expect(body).not.toContain(recording.src);
    expect(body).not.toContain("Click to play audio");
  }
});

test("newsletter audio uses total minutes and keeps escaped titles and paragraph breaks", () => {
  const draft = post(paragraph("Start"), recording, paragraph("End"));
  const web = renderLexical(draft.lexical, origin);
  expect(web).toContain("High &amp;amp; &lt;b&gt;low&lt;/b&gt;");
  expect(web).toContain('class="kg-audio-duration">3610.75</span>');
  const email = renderEmail(draft, { ...options, status: "free" });
  expect(email.html).toContain(">High &amp; &lt;b&gt;low&lt;/b&gt;</a>");
  expect(email.html).not.toContain(recording.src);
  const url = origin + "/p/draft-id/";
  expect(email.plaintext).toContain("Start" + "\n".repeat(14) + url);
  expect(email.plaintext).toContain("High & <b>low</b> [" + url + "]");
  expect(email.plaintext).toContain(
    "60:10 • Click to play audio [" + url + "]" + "\n".repeat(14) + "End",
  );
});

test("newsletter audio omits blank and hidden clips and validates local media", () => {
  const draft = post(
    { ...recording, src: "  ", title: "No source" },
    { ...recording, title: "Paid recording", visibility: card("link", "status:-free").visibility },
  );
  const preview = renderEmail(draft, { ...options, status: "free" });
  for (const part of [preview.html, preview.plaintext])
    expect(part).not.toMatch(/No source|Paid recording|Click to play audio/);
  expect(renderEmail(draft, options).plaintext).toContain("Paid recording");
  for (const invalid of [
    { src: origin + "/content/media/2026/12/clip.mp4" },
    { thumbnailSrc: "/content/files/2026/12/notes.txt" },
    { thumbnailSrc: "https://other.example.test/content/media/2026/12/harbor_thumb.png" },
    { src: "", thumbnailSrc: "/other.png" },
  ]) {
    const bad = post({ ...recording, ...invalid });
    expect(() => renderLexical(bad.lexical, origin)).toThrow();
    expect(() => renderEmail(bad, options)).toThrow();
  }
});

const paidNotice = {
  type: "email-cta",
  html: "<p>Cabin upgrade</p>",
  segment: "status:-free",
};

test.each([false, true])(
  "tracked audio uses the preheader for its delivery segment (split %s)",
  async (split) => {
    const member = {
      name: "Test Reader",
      email: "local@example.test",
      uuid: crypto.randomUUID(),
      status: "free" as const,
      tiers: [],
    };
    const result = await renderTrackedEmail(
      { ...post(recording, ...(split ? [paidNotice] : [])), id: "report", status: "published" },
      {
        member,
        origin,
        site: options.site,
        newsletter: options.newsletter,
        unsubscribe: options.unsubscribe,
      },
      async (urls) => new Map(urls.map((_, index) => [index, "link-" + index])),
    );
    const table =
      result.html.match(/<table [^>]*class="kg-audio-card"[\s\S]*?kg-audio-link/)?.[0] ?? "";
    const links = [...table.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(links).size).toBe(5);
    for (const href of links) {
      expect(href).toContain(origin + "/r/link-");
      expect(result.plaintext).toContain(href);
    }
    const preheader = result.html.match(/class="preheader" hidden>([\s\S]*?)<\/span>/)?.[1];
    if (split) expect(preheader).toContain("Click to play audio [" + origin + "/news/]");
    else expect(preheader).toBe("High &amp;amp; &lt;b&gt;low&lt;/b&gt;0:00/3610.751×");
    expect(result.html).not.toContain("Cabin upgrade");
    expect(preheader).not.toContain(member.uuid);
  },
);

const crossing = {
  type: "video",
  src: origin + "/content/media/2026/12/crossing.mp4",
  thumbnailSrc: origin + "/content/media/2026/12/crossing_thumb.png",
  duration: 3661.82,
};

test("a guest-only video links to the clip for every newsletter subscriber", () => {
  const visibility = {
    web: { nonMember: true, memberSegment: "" },
    email: { memberSegment: "status:free,status:-free" },
  };
  const clip = { ...crossing, caption: "North channel" };
  const draft = { ...post({ ...clip, visibility }), visibility: "public" } as const;
  expect(filterWebCards(draft.html, "anonymous")).toBe("\n" + post(clip).html + "\n");
  for (const audience of ["free", "paid"] as const)
    expect(filterWebCards(draft.html, audience)).toBe("\n\n");
  for (const status of ["free", "paid", null] as const) {
    const mail = renderEmail(draft, { ...options, status });
    expect(mail.html).toContain(`class="kg-video-preview" href="${clip.src}"`);
    expect(mail.html.match(/<v:group [^>]*href="([^"]+)"/)?.[1]).toBe(clip.src);
    expect(mail.html).toContain(`background="${clip.thumbnailSrc}"`);
    expect(mail.plaintext).toContain(`[${clip.src}]`);
    expect(mail.plaintext).toContain(clip.caption);
  }
});

test("an email-only video validates its posters and caption before web omission", () => {
  const visibility = {
    web: { nonMember: false, memberSegment: "" },
    email: { memberSegment: "status:free" },
  };
  const clip = { ...crossing, visibility, caption: "South channel" };
  const draft = { ...post(clip), visibility: "public" } as const;
  expect(draft.html).toBe("");
  expect(renderEmail(draft, { ...options, status: "free" }).plaintext).toContain(clip.src);
  const paid = renderEmail(draft, options);
  for (const part of [paid.html, paid.plaintext]) {
    expect(part).not.toContain(clip.src);
    expect(part).not.toContain(clip.thumbnailSrc);
    expect(part).not.toContain(clip.caption);
  }
  for (const invalid of [
    { src: origin + "/wrong.mp4" },
    { thumbnailSrc: clip.src },
    { src: "", customThumbnailSrc: clip.src },
    { src: "", caption: "<iframe></iframe>" },
  ])
    expect(() => post({ ...clip, ...invalid }).html).toThrow();
});

test("video gates retain their own line breaks without adding a paragraph between cards", () => {
  const visibility = {
    web: { nonMember: false, memberSegment: "status:-free" },
    email: { memberSegment: "status:free,status:-free" },
  };
  const video = { ...crossing, visibility };
  const button = { ...card("Quay", ""), visibility };
  const player = "\n".repeat(23) + "0:00\n\n/61:01\n\n\n1×" + "\n".repeat(16);
  const gated = "\n" + player + "\n";
  expect(contentText(post(video).html)).toBe(gated);
  expect(contentText(post(video, video).html)).toBe(gated + gated);
  expect(contentText(post(crossing, video, crossing).html)).toBe(player + gated + player);
  expect(contentText(post(video, button, video).html)).toBe(gated + "\nQuay\n" + gated);
  const publicButton = { type: "button", buttonText: "Quay", buttonUrl: "/quay/" };
  expect(contentText(post(crossing, publicButton, crossing).html)).toBe(player + "Quay" + player);
  expect(contentText(post(crossing, { type: "horizontalrule" }, crossing).html)).toBe(
    player + player,
  );
  expect(contentText(post(paragraph("Start"), video, paragraph("End")).html)).toBe(
    "Start\n\n" + gated + "\n\nEnd",
  );
});

test("video captions follow the linked poster in free previews and stay out of web text", () => {
  const caption = '<em>Board</em> at <a href="pier/">the pier</a>';
  const draft = post(paragraph("Start"), { ...crossing, caption }, paragraph("End"));
  const web = renderLexical(draft.lexical, origin);
  expect(contentText(web)).toBe(
    "Start" + "\n".repeat(25) + "0:00\n\n/61:01\n\n\n1×" + "\n".repeat(18) + "End",
  );
  const preview = renderEmail(draft, { ...options, status: "free" });
  const article = origin + "/p/draft-id/";
  const prefix =
    "Start" + "\n".repeat(13) + "\u00a0" + "\n".repeat(5) + "[" + article + "]" + "\n".repeat(5);
  expect(preview.html).toContain(prefix + "Board at the pier [pier/]\n\n\nEnd</span>");
  expect(preview.plaintext).toContain(prefix + "Board at the pier [" + article + "pier/]\n\n\nEnd");
  expect(preview.html).not.toContain(crossing.src);
});

test("video previews respect the audience, skip missing sources and validate both posters and captions", () => {
  const draft = post(
    { ...crossing, src: "  ", caption: "No source" },
    { ...crossing, caption: "Paid clip", visibility: card("link", "status:-free").visibility },
  );
  const preview = renderEmail(draft, { ...options, status: "free" });
  for (const part of [preview.html, preview.plaintext])
    expect(part).not.toMatch(/No source|Paid clip|kg-video-preview|Watch video/);
  expect(renderEmail(draft, options).plaintext).toContain("Paid clip");
  for (const invalid of [
    { src: origin + "/content/media/2026/12/clip.wav" },
    { thumbnailSrc: crossing.src },
    { customThumbnailSrc: "https://other.example.test/poster.png" },
    { src: "", thumbnailSrc: origin + "/other.png" },
    { src: "", caption: "<iframe></iframe>" },
  ]) {
    const bad = post({ ...crossing, ...invalid });
    expect(() => renderLexical(bad.lexical, origin)).toThrow();
    expect(() => renderEmail(bad, options)).toThrow();
  }
});

test("legacy video dimensions select the web ratio independently of newsletter spacer sizing", () => {
  for (const [width, height, ratio, spacer] of [
    [0, 90, "16 / 9", 338],
    [-10, 10, "16 / 9", -600],
    [120.5, 30, "120.5 / 30", 149],
  ] as const) {
    const draft = post({ ...crossing, width, height, cardWidth: "" });
    const web = renderLexical(draft.lexical, origin);
    expect(web).toContain("kg-video-card kg-width-regular");
    expect(web).toContain("aspect-ratio: " + ratio + ";");
    expect(renderEmail(draft, options).html).toContain("150x" + spacer + "/0a/spacer.png");
  }
});

test.each([false, true])(
  "tracked video uses the preheader for its delivery segment (split %s)",
  async (split) => {
    const member = {
      name: "Test Reader",
      email: "local@example.test",
      uuid: crypto.randomUUID(),
      status: "free" as const,
      tiers: [],
    };
    // Admin expands the site link before the newsletter reads this saved card.
    const result = await renderTrackedEmail(
      {
        ...post(
          { ...crossing, caption: `<a href="${origin}/pier/">Board here</a>` },
          ...(split ? [paidNotice] : []),
        ),
        id: "report",
        status: "published",
      },
      {
        member,
        origin,
        site: options.site,
        newsletter: options.newsletter,
        unsubscribe: options.unsubscribe,
      },
      async (urls) => new Map(urls.map((_, index) => [index, "link-" + index])),
    );
    const preview = result.html.match(/class="kg-video-preview" href="([^"]+)"/)?.[1];
    const caption = result.html.match(/href="([^"]+)" target="_blank">Board here/)?.[1];
    expect(preview).toContain(origin + "/r/link-");
    expect(caption).toContain(origin + "/r/link-");
    expect(preview).not.toBe(caption);
    expect(result.plaintext).toContain("[" + preview + "]");
    expect(result.plaintext).toContain("Board here [" + caption + "]");
    const preheader = result.html.match(/class="preheader" hidden>([\s\S]*?)<\/span>/)?.[1];
    if (split) {
      expect(preheader).toContain("[" + origin + "/news/]");
      expect(preheader).toContain("Board here [" + origin + "/pier/]");
    } else {
      expect(preheader).toBe("\n".repeat(23) + "0:00\n\n/61:01\n\n\n1×" + "\n".repeat(16));
    }
    expect(result.html).not.toContain("Cabin upgrade");
    expect(preheader).not.toContain(member.uuid);
  },
);

test("a post with no web text uses the title in the preheader and keeps the email body", () => {
  const draft = post({ type: "email", html: null }, { type: "email", html: "<p>Private note</p>" });
  expect(renderLexical(draft.lexical, origin)).toBe("");
  const preview = renderEmail({ ...draft, html: "" }, { ...options, status: "free" });
  expect(preview.html).toContain("News &lt;today&gt; – </span>");
  expect(preview.plaintext).toContain("Private note");
});

test("the free preheader truncates the marked template before substituting a name", () => {
  const draft = post(paragraph("Start"), {
    type: "email",
    html: "<p>Hi {first_name} " + "x".repeat(500) + "</p>",
  });
  const preview = renderEmail(draft, { ...options, status: "free" });
  const budget = 500 - "Start\n\nHi %%{first_name}%% ".length;
  expect(preview.html).toContain("Start\n\nHi Jamie " + "x".repeat(budget) + "</span>");
  expect(preview.plaintext).toContain("Hi Jamie " + "x".repeat(500));
});

test("paragraph greetings count the original marker against the preheader cutoff", () => {
  const draft = post(paragraph("Hello %%{first_name}%% " + "x".repeat(500)));
  const mail = renderEmail(draft, { ...options, status: "free" });
  const budget = 500 - "Hello %%{first_name}%% ".length;
  expect(mail.html).toContain("Hello Jamie " + "x".repeat(budget) + "</span>");
  expect(mail.plaintext).toContain("Hello Jamie " + "x".repeat(500));
});

test("paragraph and email card names are text and expand only once", () => {
  const draft = post(
    paragraph("Hello %%{name}%%"),
    { type: "email", html: "<p>Ticket for {name}</p>" },
    {
      type: "paragraph",
      children: [
        { type: "link", url: "/desk/", children: [{ type: "text", text: "%%{first_name}%%" }] },
      ],
    },
  );
  const name = "Lee <b>%%{email}%%</b> & Co";
  const mail = renderEmail(draft, {
    origin,
    site: options.site,
    newsletter: options.newsletter,
    unsubscribe: options.unsubscribe,
    member: { name, email: "private@example.test", uuid: "member", status: "free", tiers: [] },
  });
  expect(mail.html).toContain("<p>Hello Lee &lt;b&gt;%%{email}%%&lt;/b&gt; &amp; Co</p>");
  expect(mail.html).toContain('<a href="' + origin + '/desk/" target="_blank">Lee</a>');
  expect(mail.html).not.toContain("data-email-helpers");
  expect(mail.html).not.toContain("private@example.test");
  expect(mail.plaintext).toContain(
    "Hello " + name + "\n\nTicket for " + name + "\n\nLee [" + origin + "/desk/]",
  );
});

test("plaintext cleans up author spacing before inserting a missing name", () => {
  const draft = post(paragraph("Welcome   %%{first_name}%%   aboard."));
  const mail = renderEmail(draft, {
    origin,
    site: options.site,
    newsletter: options.newsletter,
    unsubscribe: options.unsubscribe,
    member: { name: null, email: "reader@example.test", uuid: "member", status: "free", tiers: [] },
  });
  expect(mail.plaintext).toContain("Welcome  aboard.");
  expect(mail.html).toContain("<p>Welcome      aboard.</p>");
});

test("helper code uses the visible text and keeps ordinary code and unsupported markers", () => {
  const draft = post(paragraph("Start"), {
    type: "email",
    html: '<p><code><a href="desk/" title="{name}">Desk</a></code> <code>{unknown}</code> %%{name}%% <code>{}</code></p>',
  });
  const preview = renderEmail(draft, { ...options, status: "free" });
  expect(preview.html).toContain("Start\n\nDesk [desk/] %%{unknown}%% Jamie Larson %%{}%%</span>");
  expect(preview.html).toContain(
    `<code><a href="${origin}/p/draft-id/desk/" title="Jamie Larson" target="_blank">Desk</a></code>`,
  );
  expect(preview.plaintext).toContain(
    `Desk [${origin}/p/draft-id/desk/] %%{unknown}%% Jamie Larson %%{}%%`,
  );
});

test("reconstructed anchors share one source edit while separate links each expand", () => {
  const markup = '<p><a href="/trip/">one<p>two</a> <a href="/trip/">three</a></p>';
  const draft = post({ type: "email", html: markup }, { type: "codeblock", caption: markup });
  const { lexical } = resolveCardUrls(draft.lexical, origin);
  const expected = markup.replaceAll("/trip/", origin + "/trip/");
  expect(JSON.parse(lexical).root.children).toEqual([
    { type: "email", html: expected },
    { type: "codeblock", caption: expected },
  ]);
});

test("newsletter helper links validate before and after substitution and stay out of shared redirects", async () => {
  const draft = post(paragraph("Boarding"), {
    type: "email",
    html: '<p><a href="https://{first_name}.example.test/times">Times</a> <a href="desk/?reader={name}">Desk</a></p>',
  });
  const reader = {
    name: "Jamie Larson",
    email: "reader@example.test",
    uuid: "reader",
    status: "free" as const,
    tiers: [],
  };
  const registered: string[][] = [];
  const result = await renderTrackedEmail(
    { ...draft, id: "post" },
    {
      origin,
      site: options.site,
      newsletter: options.newsletter,
      unsubscribe: options.unsubscribe,
      member: reader,
    },
    async (urls) => {
      registered.push(urls);
      return new Map();
    },
  );
  expect(registered).toHaveLength(1);
  expect(registered[0].join(" ")).not.toMatch(/jamie|desk|times/i);
  expect(result.plaintext).toContain(
    "Times [https://Jamie.example.test/times] Desk [" +
      origin +
      "/p/draft-id/desk/?reader=Jamie Larson]",
  );
  const invalid = post({
    type: "email",
    html: '<p><a href="https://{name}.example.test/times">Times</a></p>',
  });
  expect(renderLexical(invalid.lexical, origin)).toBe("");
  expect(() => renderEmail(invalid, options)).toThrow();
});

const invitation = {
  type: "email-cta",
  html: '<p>For <code>{first_name}</code>. <a href="/trip//today">Trip</a>.</p>',
  showButton: true,
  buttonText: "Join &amp; board",
  buttonUrl: "/dock//passes/?for={name}",
  segment: "",
};

test("CTA defaults apply at render time while both editable site links expand on save", () => {
  const draft = post(paragraph("Start"), invitation, paragraph("End"));
  const { lexical } = resolveCardUrls(draft.lexical, origin);
  expect(JSON.parse(lexical).root.children[1]).toEqual({
    ...invitation,
    html: invitation.html.replace("/trip//today", origin + "/trip/today"),
    buttonUrl: origin + "/dock/passes/?for={name}",
  });
  expect(renderLexical(lexical, origin)).toBe("<p>Start</p><p>End</p>");
  const preview = renderEmail({ ...draft, lexical }, { ...options, status: "free" });
  const rule = "-".repeat(40);
  const text = [
    "Start",
    rule,
    `For Jamie. Trip [${origin}/trip/today].`,
    `Join & board [${origin}/dock/passes/?for=Jamie Larson]`,
    "",
    rule,
    "End",
  ].join("\n\n");
  expect(preview.plaintext).toContain(text);
  expect(preview.html).toContain(text.replace("&", "&amp;") + "</span>");
  expect(preview.html).toContain('align="left"');
});

test("empty and null CTA segments are free only in previews and tracked messages", async () => {
  const member = {
    email: "reader@example.test",
    name: "Alex Lee",
    uuid: "reader",
    status: "paid" as const,
    tiers: ["harbor"],
  };
  for (const segment of ["", null, undefined]) {
    const draft = post(paragraph("Open"), { ...invitation, segment }, paragraph("Close"));
    const registered: string[] = [];
    const send = await renderTrackedEmail(
      { ...draft, id: "trip" },
      {
        origin,
        site: options.site,
        newsletter: options.newsletter,
        unsubscribe: options.unsubscribe,
        member,
      },
      async (urls) => {
        registered.push(...urls);
        return new Map();
      },
    );
    expect(registered.join(" ")).not.toMatch(/trip\/\/today|dock\/\/passes/);
    for (const mail of [
      send,
      renderEmail(draft, options),
      renderEmail(draft, { ...options, status: null }),
    ]) {
      for (const body of [mail.html, mail.plaintext])
        expect(body).not.toMatch(/Join|Trip|passes|Alex|Jamie/);
    }
  }
});

test("CTA button validation covers decoded destinations even when the button is hidden", () => {
  const draft = post({ ...invitation, showButton: false, buttonUrl: "file&colon;///notes" });
  expect(() => renderLexical(draft.lexical, origin)).toThrow("Unsupported card link");
});

test("only shared CTA links enter click tracking", async () => {
  const member = {
    email: "reader@example.test",
    name: "Alex Lee",
    uuid: "reader",
    status: "free" as const,
    tiers: [],
  };
  const draft = post(paragraph("Ready"), {
    ...invitation,
    segment: null,
    buttonUrl: origin + "/passes/?for={name}",
    html: '<p>For {name}. <a href="/today/">Map</a>.</p>',
    showDividers: false,
  });
  const registered: string[] = [];
  const mail = await renderTrackedEmail(
    { ...draft, id: "trip" },
    {
      origin,
      site: options.site,
      newsletter: options.newsletter,
      unsubscribe: options.unsubscribe,
      member,
    },
    async (urls) => {
      registered.push(...urls);
      return new Map([[urls.findIndex((url) => url.startsWith(origin + "/today/")), "map"]]);
    },
  );
  expect(registered.some((url) => url.startsWith(origin + "/today/"))).toBe(true);
  expect(registered.join(" ")).not.toMatch(/passes|Alex/);
  for (const body of [mail.html, mail.plaintext]) {
    expect(body).toContain(origin + "/passes/?for=Alex Lee");
    expect(body).toContain(origin + "/r/map?m=reader");
  }
});

test("free CTA preheaders retain the final spacer and count helper markers before substitution", () => {
  const free = { ...options, status: "free" } as const;
  const last = post(paragraph("Ready"), {
    type: "email-cta",
    showDividers: false,
    showButton: true,
    buttonText: "Join",
    buttonUrl: "desk/",
  });
  expect(renderEmail(last, free).html).toContain("Ready\n\nJoin [desk/]\n\n</span>");
  const long = post(paragraph("A".repeat(475)), {
    ...invitation,
    html: "<p>Hello {first_name}! Extra</p>",
    showButton: false,
    showDividers: false,
  });
  const preview = renderEmail(long, free);
  expect(preview.html).toContain("Hello Jamie!</span>");
  expect(preview.plaintext).toContain("Hello Jamie! Extra");
});
