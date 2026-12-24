import { readFile } from "node:fs/promises";
import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { createResponsiveImage, responsiveImage, imageSizeUrl } from "../responsive-fixture";
import { fixture } from "../fixture";
import { removeButtonEmail } from "../newsletter-buttons";
import { checkDownloadHover, publicFile, withIconTitle } from "../web-files";
import { checkAudioPlayer, publicAudio, withAudioControls } from "../web-audio";
import { checkVideoPlayer, publicVideo, withVideoControls } from "../web-video";
import { audio, file, fileCaption, fileTitle, video } from "../media-fixture";
import { admin, followLink, requestLink, withMemberPublication, worker } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const formats = "lexical,html,plaintext";
const title = "Market day on the pier";
const lead = "The terminal opens at sunrise.";
const end = "The ferry departs at noon.";
const timetable = { label: "Turquoise timetable", path: "lagoon-offer" };
const invitation = { label: "Coral invitation", path: "harbor-welcome" };
const members = "status:free,status:-free";
type Audience = "anonymous" | "free" | "paid";

type Web = { nonMember: boolean; memberSegment: string };
type Destination = typeof timetable & {
  emphasis?: string;
  image?: { src: string; alt: string; title: string; candidates: string };
  download?: string;
  recording?: { src: string; cover: string };
  clip?: { src: string; thumbnailSrc: string; customThumbnailSrc: string };
};

const destination = (link: Destination) => `https://example.test/${link.path}/`;

function webCard(
  link: Destination,
  web: "everyone" | "nobody" | Web,
  markup: string,
  node: object,
) {
  let html = web === "nobody" ? "" : markup;
  if (typeof web === "object") {
    const marker = `<!--kg-gated-block:begin nonMember:${web.nonMember} memberSegment:"${web.memberSegment}" -->`;
    html = `\n${marker}${markup}<!--kg-gated-block:end-->\n`;
  }
  const text = link.emphasis ? link.emphasis + " " + link.label : link.label;
  return { ...link, url: destination(link), html, markup, node, text };
}

function buttonCard(link: typeof timetable, visibility: object, web: "everyone" | "nobody" | Web) {
  const url = destination(link);
  const card = `<div class="kg-card kg-button-card kg-align-center"><a href="${url}" class="kg-btn kg-btn-accent">${link.label}</a></div>`;
  return webCard(link, web, card, {
    type: "button",
    version: 1,
    alignment: "center",
    buttonText: link.label,
    buttonUrl: url,
    visibility,
  });
}

function webButton(
  link: typeof timetable,
  nonMember: boolean,
  memberSegment: string,
  emailSegment: string,
) {
  const web = { nonMember, memberSegment };
  return buttonCard(link, { web, email: { memberSegment: emailSegment } }, web);
}

const freeOnly = webButton(timetable, false, "status:free", members);
const paidOnly = webButton(timetable, false, "status:-free", "status:free");
const paidBoth = webButton(timetable, false, "status:-free", "status:-free");
const membersOnly = webButton(timetable, false, members, "status:free");
const guestsOnly = webButton(invitation, true, "", "status:-free");
const guestsAndPaid = webButton(timetable, true, "status:-free", "status:free");
const guestsAndFree = webButton(invitation, true, "status:free", "status:-free");
// A newsletter-only button contributes neither a marker nor its surrounding newlines.
const newsletterOnly = buttonCard(
  timetable,
  { web: { nonMember: false, memberSegment: "" }, email: { memberSegment: "status:free" } },
  "nobody",
);
const legacyPublic = [
  buttonCard(timetable, { emailOnly: false, segment: "status:free" }, "everyone"),
  buttonCard(
    invitation,
    { showOnWeb: true, showOnEmail: true, segment: "status:paid" },
    "everyone",
  ),
];
const publicWithOmittedEmail = buttonCard(
  timetable,
  { showOnWeb: true, segment: "status:paid" },
  "everyone",
);
const hiddenWithOmittedEmail = buttonCard(
  invitation,
  { showOnWeb: false, segment: "status:paid" },
  "nobody",
);
// A legacy newsletter segment never restricts the default web audience.
const omittedWeb = [
  buttonCard(timetable, { showOnEmail: true, segment: "status:paid" }, "everyone"),
  buttonCard(invitation, { showOnEmail: false, segment: "status:paid" }, "everyone"),
  buttonCard({ label: "Amber ticket", path: "pier-ticket" }, { showOnEmail: true }, "everyone"),
  buttonCard({ label: "Indigo route", path: "island-route" }, { showOnEmail: false }, "everyone"),
];
const noLegacyFlags = [
  buttonCard(timetable, {}, "everyone"),
  buttonCard(invitation, { segment: "status:paid" }, "everyone"),
];
type Card = ReturnType<typeof webCard>;

test.each([
  {
    name: "unknown web segments on",
    directory: "web-button-unknown",
    cards: [
      buttonCard(
        timetable,
        {
          web: { nonMember: true, memberSegment: "status:gold" },
          email: { memberSegment: "status:free" },
        },
        "nobody",
      ),
      buttonCard(
        invitation,
        {
          web: { nonMember: false, memberSegment: "status:gold" },
          email: { memberSegment: "status:-free" },
        },
        "nobody",
      ),
    ],
    visibleTo: { anonymous: [], free: [], paid: [] },
  },
  {
    name: "default visibility with no legacy flags on",
    directory: "web-button-no-legacy-flags",
    cards: noLegacyFlags,
    visibleTo: { anonymous: noLegacyFlags, free: noLegacyFlags, paid: noLegacyFlags },
  },
  {
    name: "an omitted web flag on legacy",
    directory: "web-button-omitted-web",
    cards: omittedWeb,
    visibleTo: { anonymous: omittedWeb, free: omittedWeb, paid: omittedWeb },
  },
  {
    name: "an omitted email flag on legacy",
    directory: "web-button-omitted-email",
    cards: [publicWithOmittedEmail, hiddenWithOmittedEmail],
    visibleTo: {
      anonymous: [publicWithOmittedEmail],
      free: [publicWithOmittedEmail],
      paid: [publicWithOmittedEmail],
    },
  },
  {
    name: "legacy public",
    directory: "web-button-legacy-public",
    cards: legacyPublic,
    visibleTo: { anonymous: legacyPublic, free: legacyPublic, paid: legacyPublic },
  },
  {
    name: "legacy hidden",
    directory: "web-button-legacy",
    cards: [
      buttonCard(timetable, { emailOnly: true, segment: "status:free" }, "nobody"),
      buttonCard(
        invitation,
        { showOnWeb: false, showOnEmail: true, segment: "status:paid" },
        "nobody",
      ),
    ],
    visibleTo: { anonymous: [], free: [], paid: [] },
  },
  {
    name: "hidden",
    directory: "web-button-hidden",
    cards: [newsletterOnly],
    visibleTo: { anonymous: [], free: [], paid: [] },
  },
  {
    name: "free-only",
    directory: "web-button",
    cards: [freeOnly],
    visibleTo: { anonymous: [], free: [freeOnly], paid: [] },
  },
  {
    name: "paid-only",
    directory: "web-button-paid",
    cards: [paidOnly],
    visibleTo: { anonymous: [], free: [], paid: [paidOnly] },
  },
  {
    name: "paid-only with a paid email segment on",
    directory: "web-button-paid-both",
    cards: [paidBoth],
    visibleTo: { anonymous: [], free: [], paid: [paidBoth] },
  },
  {
    name: "complementary member and guest",
    directory: "web-button-complementary",
    cards: [membersOnly, guestsOnly],
    visibleTo: { anonymous: [guestsOnly], free: [membersOnly], paid: [membersOnly] },
  },
  {
    name: "shared guest and single-segment",
    directory: "web-button-shared",
    cards: [guestsAndPaid, guestsAndFree],
    visibleTo: {
      anonymous: [guestsAndPaid, guestsAndFree],
      free: [guestsAndFree],
      paid: [guestsAndPaid],
    },
  },
])("A public article respects $name web buttons as reader grants change", compareWebCards);

test("A missing email object affects a paid web button through publication and grant changes", () => {
  const incomplete = buttonCard(
    timetable,
    { web: { nonMember: false, memberSegment: "status:-free" } },
    "everyone",
  );
  // On the Worker the rejected edit leaves the complete paid-only draft in place.
  // Ghost stores the web restriction but renders the button for everyone.
  return compareWebCards({
    name: "missing email object",
    directory: "web-button-missing-email",
    removeEmailFrom: paidBoth,
    cards: worker ? [paidBoth] : [incomplete],
    visibleTo: worker
      ? { anonymous: [], free: [], paid: [paidBoth] }
      : { anonymous: [incomplete], free: [incomplete], paid: [incomplete] },
  });
});

const offer = { ...timetable, emphasis: "Saffron" };
const welcome = { ...invitation, emphasis: "Orchid" };

function callout(link: typeof offer, nonMember: boolean, memberSegment: string) {
  const web = { nonMember, memberSegment };
  const calloutText = `<strong>${link.emphasis}</strong> <a href="${destination(link)}">${link.label}</a>`;
  const card = `<div class="kg-card kg-callout-card kg-callout-card-green"><div class="kg-callout-text">${calloutText}</div></div>`;
  return webCard(link, !nonMember && !memberSegment ? "nobody" : web, card, {
    type: "callout",
    version: 1,
    backgroundColor: "green",
    calloutEmoji: "",
    calloutText,
    visibility: { web, email: { memberSegment: "status:free" } },
  });
}

const club = callout(offer, false, members);
const visitor = callout(welcome, true, "");
const free = callout(offer, false, "status:free");
const paid = callout(welcome, false, "status:-free");
const sharedFree = callout(offer, true, "status:free");
const sharedPaid = callout(welcome, true, "status:-free");
const emailOnly = callout(offer, false, "");

test.each([
  {
    name: "member and guest",
    directory: "web-callout-members",
    cards: [club, visitor],
    visibleTo: { anonymous: [visitor], free: [club], paid: [club] },
  },
  {
    name: "single-segment",
    directory: "web-callout-segments",
    cards: [free, paid],
    visibleTo: { anonymous: [], free: [free], paid: [paid] },
  },
  {
    name: "guest and single-segment",
    directory: "web-callout-shared",
    cards: [sharedFree, sharedPaid],
    visibleTo: { anonymous: [sharedFree, sharedPaid], free: [sharedFree], paid: [sharedPaid] },
  },
  {
    name: "newsletter-only",
    directory: "web-callout-hidden",
    cards: [emailOnly],
    visibleTo: { anonymous: [], free: [], paid: [] },
  },
])("A public article respects $name callouts as reader grants change", compareWebCards);

async function imageCards(page: Page) {
  async function upload(link: typeof timetable, memberSegment: string, alt: string, title: string) {
    const file = await createResponsiveImage(page, {
      ...responsiveImage,
      name: link.path + ".png",
    });
    const { images } = await checkedAdminJson<{ images: { url: string }[] }>(
      "Upload panorama",
      201,
      () => page.request.post(admin + "images/upload/", { multipart: { file } }),
    );
    const src = images[0].url;
    const candidates = [600, 1000, 1600]
      .map((size) => imageSizeUrl(src, size) + " " + size + "w")
      .concat(src + " 1800w")
      .join(", ");
    const href = destination(link);
    const web = { nonMember: false, memberSegment };
    const caption = `<span>${link.label}</span>`;
    const markup = `<figure class="kg-card kg-image-card kg-card-hascaption"><a href="${href}"><img src="${src}" class="kg-image" alt="${alt}" loading="lazy" title="${title}" width="1800" height="700" srcset="${candidates}" sizes="(min-width: 720px) 720px"></a><figcaption>${caption}</figcaption></figure>`;
    return webCard({ ...link, image: { src, alt, title, candidates } }, web, markup, {
      type: "image",
      version: 1,
      src,
      width: 1800,
      height: 700,
      alt,
      title,
      caption,
      href,
      cardWidth: "regular",
      visibility: { web, email: { memberSegment: "status:free" } },
    });
  }
  const club = await upload(timetable, members, "Sunrise ferry", "Eastern crossing");
  const premium = await upload(invitation, "status:-free", "Evening ferry", "Western crossing");
  return {
    cards: [club, premium],
    visibleTo: { anonymous: [], free: [club], paid: [club, premium] },
  };
}

test("A public article respects restricted images as reader grants change", () =>
  compareWebCards({
    name: "restricted images",
    directory: "web-image",
    port: 38160,
    prepare: imageCards,
  }));

async function fileCards(page: Page, origin: string) {
  const { node, html, text, link: src } = await publicFile(page, origin);
  const web = { nonMember: false, memberSegment: "status:-free" };
  const visibility = { web, email: { memberSegment: "status:free" } };
  const link = { label: fileTitle, path: new URL(src).pathname, download: src };
  const card = { ...webCard(link, web, html, { ...node, visibility }), text };
  return { cards: [card], visibleTo: { anonymous: [], free: [], paid: [card] } };
}

test("A public article respects a paid-only file as reader grants change", () =>
  compareWebCards({
    name: "paid-only file",
    directory: "web-file",
    port: 38260,
    prepare: fileCards,
  }));

async function audioCards(page: Page, origin: string) {
  const { node, html, text, link: src } = await publicAudio(page, origin);
  const web = { nonMember: false, memberSegment: "status:-free" };
  const visibility = { web, email: { memberSegment: members } };
  const link = {
    label: node.title,
    path: new URL(src).pathname,
    recording: { src, cover: node.thumbnailSrc },
  };
  const card = { ...webCard(link, web, html, { ...node, visibility }), text };
  return { cards: [card], visibleTo: { anonymous: [], free: [], paid: [card] } };
}

test("A public article respects paid-only audio as reader grants change", () =>
  compareWebCards({
    name: "paid-only audio",
    directory: "web-audio",
    port: 38560,
    prepare: audioCards,
  }));

async function videoCards(page: Page, origin: string) {
  const { node, html, text, link: src } = await publicVideo(page, origin);
  const web = { nonMember: false, memberSegment: "status:-free" };
  const visibility = { web, email: { memberSegment: members } };
  const link = {
    label: "Moonlight crossing",
    path: new URL(src).pathname,
    clip: { src, thumbnailSrc: node.thumbnailSrc, customThumbnailSrc: node.customThumbnailSrc },
  };
  const card = { ...webCard(link, web, html, { ...node, visibility }), text };
  return { cards: [card], visibleTo: { anonymous: [], free: [], paid: [card] } };
}

test("A public article respects paid-only video as reader grants change", () =>
  compareWebCards({
    name: "paid-only video",
    directory: "web-video",
    port: 38660,
    prepare: videoCards,
  }));

type Scenario = {
  cards: Card[];
  visibleTo: Record<Audience, Card[]>;
};

function webContent(cards: Card[]) {
  const paragraph = (text: string) => JSON.parse(content(text).lexical).root.children[0];
  const children = [paragraph(lead), ...cards.map((card) => card.node), paragraph(end)];
  const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
  return { children, lexical };
}

function webDocument({ cards, visibleTo }: Scenario) {
  const { children, lexical } = webContent(cards);
  const html = `<p>${lead}</p>${cards.map((card) => card.html).join("")}<p>${end}</p>`;
  // Public cards have no markers or intervening whitespace. Gated cards
  // retain their surrounding newlines even when the link disappears.
  const rendered = cards.filter((card) => card.html);
  const gated = rendered.some((card) => card.html !== card.markup);
  const labels = rendered.map((card) => card.text).join(gated ? "\n\n" : "");
  // Ghost omits figure captions from plaintext, even for members who see both images.
  const images = cards.every((card) => card.image);
  const withoutLabels = lead + "\n\n".repeat(rendered.length + 1) + end;
  const storedText = images
    ? withoutLabels
    : [lead, ...(labels ? [labels] : []), end].join(gated ? "\n\n\n" : "\n\n");
  function excerpt(visible: Card[]) {
    if (visible.length === rendered.length) return storedText;
    if (!visible.length || images) return withoutLabels;
    return visible[0] === rendered[0]
      ? `${lead}\n\n\n${visible[0].text}\n\n\n\n\n${end}`
      : `${lead}\n\n\n\n\n${visible[0].text}\n\n\n${end}`;
  }
  const publicText = excerpt(visibleTo.anonymous);

  function checkCards(raw: string, visible: Card[], surface: string) {
    for (const card of cards) {
      const needles = [card.label.split(" ")[0], card.path];
      if (card.download) needles.push(fileCaption, file.name, "kg-file-card", "download-circle");
      if (card.clip)
        needles.push(
          "kg-video-card",
          new URL(card.clip.thumbnailSrc).pathname,
          new URL(card.clip.customThumbnailSrc).pathname,
        );
      if (card.recording) needles.push("kg-audio-card", new URL(card.recording.cover).pathname);
      if (card.image)
        needles.push(
          card.image.alt,
          card.image.title,
          new URL(card.image.src).pathname.split("/").pop()!,
        );
      if (card.emphasis) needles.push(card.emphasis);
      for (const needle of needles) {
        expect.soft(raw.includes(needle), surface + " " + needle).toBe(visible.includes(card));
      }
    }
    expect.soft(raw.includes("kg-gated-block"), surface + " marker").toBe(false);
  }

  const searchIncludesHiddenText = !worker && gated && !images;
  return {
    children,
    lexical,
    html,
    storedText,
    excerpt,
    publicText,
    checkCards,
    rendered,
    gated,
    searchIncludesHiddenText,
  };
}

async function compareWebCards(
  options: { name: string; directory: string; removeEmailFrom?: Card } & (
    | Scenario
    | { port: number; prepare: (page: Page, origin: string) => Promise<Scenario> }
  ),
) {
  const { name, directory } = options;
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl, read, origin }) => {
      const staff = page.request;
      const session = await staff.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const { cards, visibleTo } =
        "prepare" in options ? await options.prepare(page, origin) : options;
      const {
        children,
        lexical,
        html,
        storedText,
        excerpt,
        publicText,
        checkCards,
        rendered,
        gated,
        searchIncludesHiddenText,
      } = webDocument({ cards, visibleTo });
      const initial = options.removeEmailFrom
        ? webContent([options.removeEmailFrom]).lexical
        : lexical;
      const {
        posts: [created],
      } = await checkedAdminJson<{ posts: AdminPost[] }>("Save " + name + " web cards", 201, () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title, lexical: initial }] },
        }),
      );
      const draft = options.removeEmailFrom ? await removeButtonEmail(staff, created) : created;
      const path = admin + "posts/" + draft.id + "/";
      async function verify(post: AdminPost, status: string) {
        const {
          posts: [saved],
        } = await checkedAdminJson<{ posts: AdminPost[] }>("Reopen post", 200, () =>
          staff.get(path, { params: { formats } }),
        );
        for (const row of [post, saved]) {
          expect.soft(JSON.parse(row.lexical ?? "").root.children).toEqual(children);
          let body = row.html ?? "";
          if (cards[0].download) body = withIconTitle(body);
          if (cards[0].recording) body = withAudioControls(body);
          if (cards[0].clip) body = withVideoControls(body);
          expect.soft({ ...row, html: body }).toMatchObject({
            id: draft.id,
            status,
            visibility: "public",
            html,
            plaintext: storedText,
            excerpt: storedText,
          });
        }
      }
      await verify(draft, "draft");
      const reader = await openViewer();
      const slug = "/" + draft.slug + "/";
      const key = (await (await reader.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(key);
      const api = "/ghost/api/content/posts/";
      const bySlug =
        api + "slug" + slug + "?" + new URLSearchParams({ key, formats: "html,plaintext" });
      const browse = api + "?" + new URLSearchParams({ key, fields: "slug,plaintext,excerpt" });
      const search = "/ghost/api/content/search-index/posts/?key=" + key;
      const attributed = (url: string) => url + "?ref=" + new URL(origin).hostname;
      const publicCards = rendered.map((card) => {
        const shown = visibleTo.anonymous.includes(card)
          ? card.markup.replace(card.url, attributed(card.url))
          : "";
        return gated ? "\n" + shown + "\n" : shown;
      });
      const publicHtml = `<p>${lead}</p>${publicCards.join("")}<p>${end}</p>`;
      async function article(viewer: Page, address: string, status: Audience, audience: string) {
        const visible = visibleTo[status];
        const response = await viewer.goto(address, { waitUntil: "domcontentloaded" });
        assert(response);
        expect(response.status(), audience).toBe(200);
        checkCards(await response.text(), visible, audience);
        checkCards(await viewer.content(), visible, audience + " DOM");
        const metadata = viewer.locator('meta[property="og:description"]');
        const twitter = viewer.locator('meta[name="twitter:description"]');
        const schema = viewer.locator('script[type="application/ld+json"]');
        if (address !== slug && worker) {
          // Draft previews on the Worker currently omit structured data.
          expect.soft(await metadata.count(), audience).toBe(0);
          expect.soft(await twitter.count(), audience).toBe(0);
          expect.soft(await schema.count(), audience).toBe(0);
        } else {
          const expected = excerpt(visible);
          const description = await metadata.getAttribute("content");
          expect.soft(description, audience + " metadata").toBe(expected);
          expect.soft(await twitter.getAttribute("content"), audience + " Twitter").toBe(expected);
          const article = JSON.parse((await schema.textContent())!);
          expect
            .soft(article, audience)
            .toMatchObject({ "@type": "Article", description: expected });
        }
        const body = viewer.locator(".gh-content");
        expect(await body.locator(".gh-post-upgrade-cta").count(), audience).toBe(0);
        for (const text of [lead, end])
          expect(await body.getByText(text, { exact: true }).isVisible(), audience).toBe(true);
        for (const card of cards) {
          if (card.clip) {
            const count = await body.locator(".kg-video-card").count();
            expect(count, audience).toBe(visible.includes(card) ? 1 : 0);
            if (visible.includes(card)) await checkVideoPlayer(body, card.clip, address !== slug);
            continue;
          }
          if (card.recording) {
            const count = await body.locator(".kg-audio-card").count();
            expect(count, audience).toBe(visible.includes(card) ? 1 : 0);
            if (visible.includes(card)) {
              await checkAudioPlayer(
                body,
                card.recording.src,
                card.recording.cover,
                card.label,
                address !== slug,
              );
            }
            continue;
          }
          if (card.download) {
            const box = body.locator(".kg-file-card");
            expect(await box.count(), audience).toBe(visible.includes(card) ? 1 : 0);
            if (!visible.includes(card)) continue;
            const link = box.getByRole("link");
            expect(await link.isVisible(), audience).toBe(true);
            expect(await link.getAttribute("href")).toBe(card.download);
            expect(await link.getAttribute("download")).toBe("");
            expect(await link.getAttribute("title")).toBe("Download");
            for (const [key, value] of Object.entries({
              title: fileTitle,
              caption: fileCaption,
              filename: file.name,
              filesize: "24 Bytes",
            })) {
              expect(await box.locator(".kg-file-card-" + key).innerText()).toBe(value);
            }
            await checkDownloadHover(link);
            const [download] = await Promise.all([viewer.waitForEvent("download"), link.click()]);
            expect(download.suggestedFilename()).toBe(file.name);
            expect(await readFile(await download.path())).toEqual(file.buffer);
            continue;
          }
          if (card.emphasis) {
            const highlight = body
              .locator(".kg-callout-text strong")
              .filter({ hasText: card.emphasis });
            expect
              .soft(await highlight.count(), audience + " emphasis")
              .toBe(visible.includes(card) ? 1 : 0);
          }
          if (card.image) {
            const { src, candidates, title, alt } = card.image;
            const figure = body.locator("figure.kg-image-card").filter({ hasText: card.label });
            expect.soft(await figure.count(), audience).toBe(visible.includes(card) ? 1 : 0);
            if (visible.includes(card) && (await figure.count())) {
              const image = figure.getByRole("img", { name: alt, exact: true });
              expect(await image.isVisible(), audience).toBe(true);
              expect(await figure.locator("figcaption").innerText()).toBe(card.label);
              expect(await image.getAttribute("title")).toBe(title);
              expect(await image.getAttribute("src")).toBe(src);
              expect(await image.getAttribute("srcset")).toBe(candidates);
              expect(await image.getAttribute("sizes")).toBe("(min-width: 720px) 720px");
              await image.scrollIntoViewIfNeeded();
              await image.evaluate((img: HTMLImageElement) => img.decode());
            }
          }
          const link = body.getByRole("link", { name: card.image?.alt ?? card.label, exact: true });
          const count = await link.count();
          expect.soft(count, audience + " " + card.label).toBe(visible.includes(card) ? 1 : 0);
          if (visible.includes(card) && count) {
            expect.soft(await link.isVisible(), audience).toBe(true);
            expect.soft(await link.getAttribute("href"), audience).toBe(attributed(card.url));
          }
        }
        if (cards[0].image) {
          const margins = await body
            .locator(":scope > .kg-image-card")
            .evaluateAll((figures) => figures.map((figure) => getComputedStyle(figure).marginTop));
          expect
            .soft(margins, audience + " image spacing")
            .toEqual(visible.map((_, index) => (index === 0 ? "48px" : "28px")));
        }
        if (!changed && address === slug) {
          await body.screenshot({
            path: `test-results/${directory}/${worker ? "worker" : "ghost"}-${audience}.png`,
          });
        }
      }
      const preview = "/p/" + draft.uuid + "/?member_status=";
      for (const status of ["anonymous", "free", "paid"] as const) {
        await article(reader, preview + status, status, "Draft " + status);
      }
      const {
        posts: [live],
      } = await checkedAdminJson<{ posts: AdminPost[] }>("Publish card", 200, () =>
        staff.put(path, {
          params: { formats },
          data: { posts: [{ updated_at: draft.updated_at, status: "published" }] },
        }),
      );
      await verify(live, "published");

      function checkApi(raw: string, address: string) {
        const row = JSON.parse(raw).posts.find(
          (post: { slug: string }) => post.slug === draft.slug,
        );
        assert(row, "Published article in keyed reader output");
        if (changed && address === browse)
          row.excerpt += cards[0].download ? file.name : cards[0].label;
        // G06b remains open. The pinned search index includes the label of a
        // hidden card. Require the Worker to omit it while a decision is pending.
        if (address === search && searchIncludesHiddenText) {
          for (const card of cards) expect.soft(raw).not.toContain(card.path);
          expect.soft(row).toMatchObject({ slug: draft.slug, excerpt: storedText });
          return;
        }
        expect
          .soft(row, "Projected excerpt")
          .toMatchObject({ slug: draft.slug, excerpt: publicText });
        if (address === bySlug) {
          expect.soft(row).toMatchObject({
            access: true,
            html: publicHtml,
            plaintext: publicText,
          });
        } else if (address === browse) {
          expect
            .soft(row)
            .toEqual({ slug: draft.slug, plaintext: publicText, excerpt: publicText });
        }
      }
      function publicOutput(raw: string, address: string, surface: string) {
        if (address === "/" || address === browse || address === search) {
          // Excerpts include a visible label without its destination.
          expect.soft(raw, surface).not.toContain("kg-gated-block");
          for (const card of cards) {
            expect.soft(raw, surface).not.toContain(card.path);
            if (card.clip) {
              expect.soft(raw, surface).not.toContain("kg-video-card");
              expect.soft(raw, surface).not.toContain(new URL(card.clip.thumbnailSrc).pathname);
              expect
                .soft(raw, surface)
                .not.toContain(new URL(card.clip.customThumbnailSrc).pathname);
              expect.soft(raw, surface).not.toContain(card.label);
            }
            if (card.recording) {
              expect.soft(raw, surface).not.toContain("kg-audio-card");
              expect.soft(raw, surface).not.toContain(new URL(card.recording.cover).pathname);
            }
          }
          if (address === search && searchIncludesHiddenText) return;
          for (const card of cards) {
            if (card.download) {
              expect.soft(raw, surface).not.toContain(fileCaption);
              expect.soft(raw, surface).not.toContain(file.name);
              expect.soft(raw, surface).not.toContain("download-circle");
            }
            if (card.image) {
              expect.soft(raw, surface).not.toContain(card.image.alt);
              expect.soft(raw, surface).not.toContain(card.image.title);
              expect.soft(raw, surface).not.toContain(new URL(card.image.src).pathname);
            }
            if (visibleTo.anonymous.includes(card)) expect.soft(raw, surface).toContain(card.text);
            else {
              expect.soft(raw, surface).not.toContain(card.label.split(" ")[0]);
              if (card.emphasis) expect.soft(raw, surface).not.toContain(card.emphasis);
            }
          }
        } else {
          checkCards(raw, visibleTo.anonymous, surface);
        }
      }
      async function anonymous() {
        for (const address of ["/", slug, "/rss/", bySlug, browse, search]) {
          for (const warm of [false, true]) {
            const result = await read(address);
            expect(result.status).toBe(200);
            if (worker && warm) expect(result.headers.get("x-ghostflare-cache")).toBe("HIT");
            const raw = await result.text();
            publicOutput(raw, address, "Public " + address.split("?")[0]);
            if (address === "/rss/" && visibleTo.anonymous.length) {
              const links = await reader.evaluate(
                ({ raw, title }) => {
                  const parser = new DOMParser();
                  const feed = parser.parseFromString(raw, "application/xml");
                  const item = Array.from(feed.querySelectorAll("item")).find(
                    (row) => row.querySelector("title")?.textContent === title,
                  );
                  const body = item?.getElementsByTagName("content:encoded")[0]?.textContent;
                  const article = parser.parseFromString(body ?? "", "text/html");
                  return Array.from(article.links, (link) => [
                    link.textContent,
                    link.getAttribute("href"),
                  ]);
                },
                { raw, title },
              );
              expect
                .soft(links, "Guest feed cards")
                .toEqual(visibleTo.anonymous.map((card) => [card.label, attributed(card.url)]));
            }
            if (address.startsWith("/ghost/")) checkApi(raw, address);
            else {
              expect(raw).toContain(title);
              expect(raw).toContain(lead);
            }
          }
        }
      }
      await anonymous();
      async function signIn(email: string, count: number) {
        const {
          members: [member],
        } = await checkedAdminJson<{ members: { id: string }[] }>("Free reader", 201, () =>
          staff.post(admin + "members/", { data: { members: [{ email, newsletters: [] }] } }),
        );
        const viewer = await openViewer();
        await viewer.goto("/");
        await requestLink(viewer, "signin", email);
        await followLink(viewer, mailUrl, "signin", count, email);
        return {
          id: member.id,
          page: viewer,
          async check(paid: boolean, role: string) {
            const account = await viewer.request.get("/members/api/member/");
            expect(account.status()).toBe(200);
            expect(await account.json()).toMatchObject({
              email,
              paid,
              status: paid ? "comped" : "free",
            });
            await article(viewer, slug, paid ? "paid" : "free", role);
          },
        };
      }
      const email = "pier@example.test";
      const member = await signIn(email, 1);
      const other = await signIn("quay@example.test", 2);
      const tier = { name: "Pier", monthly_price: 800, yearly_price: 8000, currency: "usd" };
      const { tiers } = await checkedAdminJson<{ tiers: { id: string }[] }>(
        "Create tier",
        201,
        () => staff.post(admin + "tiers/", { data: { tiers: [tier] } }),
      );
      await member.check(false, "Free");
      await other.check(false, "Second free");
      for (const grant of [true, false]) {
        const result = await checkedAdminJson<{ members: { status: string }[] }>(
          "Change access",
          200,
          () =>
            staff.put(admin + "members/" + member.id + "/", {
              data: { members: [{ email, tiers: grant ? [{ id: tiers[0].id }] : [] }] },
            }),
        );
        expect(result.members[0].status).toBe(grant ? "comped" : "free");
        await member.check(grant, grant ? "Comped" : "Free again");
        await other.check(false, grant ? "Second during grant" : "Second after revocation");
        await article(reader, slug, "anonymous", "Anonymous");
        // The card controls discovery. The underlying upload stays public by URL.
        const assetUrl = cards[0].download ?? cards[0].recording?.src ?? cards[0].clip?.src;
        if (assetUrl) {
          const asset = await reader.request.get(assetUrl);
          expect(asset.status()).toBe(200);
          const fixture = cards[0].download ? file : cards[0].clip ? video : audio;
          expect(await asset.body()).toEqual(fixture.buffer);
        }
        for (const address of [bySlug, browse, search]) {
          const result = await member.page.request.get(address);
          expect(result.status()).toBe(200);
          const raw = await result.text();
          publicOutput(raw, address, "Keyed read with cookie " + address.split("?")[0]);
          checkApi(raw, address);
        }
        await anonymous();
      }
    },
    {
      port: "prepare" in options ? options.port : 37800,
      secondReader: true,
      complimentaryTiers: true,
      useStructuredData: true,
    },
  );
}
