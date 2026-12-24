import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { before, after, formats, withLegacyEmail } from "../legacy-email";
import { file } from "../media-fixture";
import { admin } from "../member-helpers";
import { newsletterImages, imageCards, checkNewsletterImages } from "../newsletter-images";
import { checkCalloutEmail, newsletterCallouts } from "../newsletter-callouts";
import { newsletterAudio, audioCards, checkNewsletterAudio } from "../newsletter-audio";
import { newsletterFiles, fileCards, checkNewsletterFiles } from "../newsletter-files";
import { newsletterVideo, videoCards, checkNewsletterVideo } from "../newsletter-video";

const changed = import.meta.env.MODE === "changed";
const audience = ["free", "paid", "all"] as const;
const publicWords = before + "\n\n" + after;

test("video newsletter previews link to restricted clips independently of the web audience", async () => {
  await withLegacyEmail(38344, async ({ staff, origin, preview }) => {
    const { root } = JSON.parse(content(before).lexical);
    const clips = await newsletterVideo(staff, origin);
    root.children.push(
      { type: "email", version: 1, html: `<p>${after}</p>` },
      ...clips.map(({ node }) => node),
    );
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Clips", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Videos", lexical: JSON.stringify({ root }) }] },
      }),
    );
    const draft = origin + "/p/" + posts[0].uuid + "/";
    for (const status of audience) {
      const message = await preview(posts[0], status);
      const cards = await message.article.evaluate(videoCards);
      if (changed && status === "free" && cards[0]) cards[0].href = draft;
      const links = checkNewsletterVideo(clips, status, publicWords, draft, message, cards);
      for (const { preview, destination, link, caption } of links) {
        expect.soft(preview, status + " video destination").toBe(destination);
        expect.soft(link, status + " caption destination").toBe(caption);
      }
    }
  });
});

test("audio newsletter previews link to the recording whenever web access is restricted", async () => {
  await withLegacyEmail(38343, async ({ staff, origin, preview }) => {
    const { root } = JSON.parse(content(before).lexical);
    const recordings = await newsletterAudio(staff, origin);
    root.children.push({ type: "email", version: 1, html: `<p>${after}</p>` }, ...recordings);
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Recordings", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Soundings", lexical: JSON.stringify({ root }) }] },
      }),
    );
    const draft = origin + "/p/" + posts[0].uuid + "/";
    for (const status of audience) {
      const message = await preview(posts[0], status);
      const cards = await message.article.evaluate(audioCards);
      if (changed && status === "free" && cards[0]) cards[0][3].href = draft;
      const links = checkNewsletterAudio(recordings, status, publicWords, draft, message, cards);
      for (const { hrefs, destination } of links)
        expect.soft(hrefs, status + " audio destinations").toEqual(Array(5).fill(destination));
    }
  });
});

test("file newsletter previews link to the upload when the web card is restricted", async () => {
  await withLegacyEmail(38342, async ({ staff, origin, preview }) => {
    const { root } = JSON.parse(content(before).lexical);
    const files = await newsletterFiles(staff, origin);
    root.children.push({ type: "email", version: 1, html: `<p>${after}</p>` }, ...files);
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Files", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Charts", lexical: JSON.stringify({ root }) }] },
      }),
    );
    const draft = origin + "/p/" + posts[0].uuid + "/";
    for (const status of audience) {
      const message = await preview(posts[0], status);
      const cards = await message.article.evaluate(fileCards);
      if (changed && status === "free" && cards[0]) cards[0][0].href = draft;
      const links = checkNewsletterFiles(files, status, publicWords, draft, message, cards);
      for (const { hrefs, destination } of links)
        expect.soft(hrefs, status + " file destinations").toEqual(Array(4).fill(destination));
    }
  });
});

test("image newsletter previews select cards by email audience independently of web access", async () => {
  await withLegacyEmail(38340, async ({ staff, preview }) => {
    const { root } = JSON.parse(content(before).lexical);
    const images = await newsletterImages(staff);
    root.children.push({ type: "email", version: 1, html: `<p>${after}</p>` }, ...images);
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Image", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Ferries", lexical: JSON.stringify({ root }) }] },
      }),
    );
    for (const status of audience) {
      const { article, html, plaintext, preheader } = await preview(posts[0], status);
      const cards = await article.evaluate(imageCards);
      if (changed && status === "all" && cards[0]) cards[0].alt = "Wrong channel";
      const links = checkNewsletterImages(
        images,
        status,
        publicWords,
        { html, plaintext, preheader },
        cards,
      );
      for (const { link, destination } of links)
        expect.soft(link, status + " image link").toBe(destination);
    }
  });
});

test("a paragraph caption starts a new line after the adjacent image links", async () => {
  await withLegacyEmail(38341, async ({ staff, preview }) => {
    const { root } = JSON.parse(content(before).lexical);
    const [free, paid, common] = await newsletterImages(staff);
    root.children.push(free, paid, { ...common, caption: "<p>Channel crossing</p>" });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Paragraph caption", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Channel", lexical: JSON.stringify({ root }) }] },
      }),
    );
    const { preheader, plaintext } = await preview(posts[0], "free");
    const expected =
      before + "\n\n" + free.href + free.caption + common.href + "\n\nChannel crossing";
    expect.soft(changed ? preheader?.replace(common.href, "") : preheader).toBe(expected);
    expect.soft(plaintext.includes(expected), "Paragraph caption in plaintext").toBe(true);
  });
});

test("callout newsletter previews filter links and preheaders independently of the web", async () => {
  await withLegacyEmail(38100, async ({ staff, preview }) => {
    const { root } = JSON.parse(content(before).lexical);
    root.children.push(
      { type: "email", version: 1, html: `<p>${after}</p>` },
      ...newsletterCallouts,
    );
    const title = "Crossing plans";
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title, lexical: JSON.stringify({ root }) }] },
      }),
    );
    const { posts: saved } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Read callouts",
      200,
      () => staff.get(admin + "posts/" + posts[0].id + "/", { params: { formats } }),
    );
    for (const post of [posts[0], saved[0]]) {
      expect(JSON.parse(post.lexical ?? "").root.children).toEqual(root.children);
      expect(post.html).toContain("Berth");
      expect(post.html).not.toContain("Timetable");
    }
    for (const status of audience) {
      const { article, html, plaintext, preheader } = await preview(saved[0], status);
      const links = await article
        .locator(".kg-callout-card a")
        .evaluateAll((nodes) => nodes.map((a) => [a.textContent, a.getAttribute("href")]));
      const visible = checkCalloutEmail(status, publicWords, {
        article: await article.textContent(),
        html,
        plaintext,
        preheader,
      });
      if (changed && status === "all") links.push(["Directions", "https://example.test/berth/"]);
      expect
        .soft(links, status + " preview links")
        .toEqual(visible.map(({ url }) => ["Directions", url]));
      const text = visible.map(({ label, url }) => label + " Directions [" + url + "]").join("");
      expect.soft(plaintext, status + " plaintext").toContain(publicWords + "\n\n" + text);
    }
  });
});

const invitation = "Join the reserved crossing.";
const paidCard = {
  type: "email-cta",
  version: 1,
  segment: "status:-free",
  showDividers: false,
  showButton: false,
  html: `<p>${invitation}</p>`,
};

function paragraph(text: string) {
  return JSON.parse(content(text).lexical).root.children[0];
}

function notice(memberSegment: string) {
  return {
    type: "callout",
    version: 1,
    calloutEmoji: "",
    calloutText: "Check-in code",
    visibility: {
      web: { nonMember: true, memberSegment: "status:free,status:-free" },
      email: { memberSegment },
    },
  };
}

test("newsletter previews choose stored web text or audience-filtered email for the preheader", async () => {
  await withLegacyEmail(37200, async ({ staff, preview, origin }) => {
    async function draft(title: string, children: object[], settings = {}) {
      const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
        staff.post(admin + "posts/", {
          data: { posts: [{ title, lexical, ...settings }] },
        }),
      );
      return posts[0];
    }

    async function check(
      post: AdminPost,
      status: (typeof audience)[number],
      expected: string,
      visible: string[],
      hidden: string[] = [],
    ) {
      const { article, preheader, plaintext } = await preview(post, status);
      const label = post.title + " " + status;
      const observed =
        changed && post.title === "Boarding" && status === "paid"
          ? preheader + invitation
          : preheader;
      expect.soft(observed, label + " preheader").toBe(expected);
      const body = await article.textContent();
      for (const marker of visible) {
        expect.soft(body, label + " article").toContain(marker);
        expect.soft(plaintext, label + " plaintext").toContain(marker);
      }
      for (const marker of hidden) {
        expect.soft(body, label + " article").not.toContain(marker);
        expect.soft(plaintext, label + " plaintext").not.toContain(marker);
      }
    }

    const first = paragraph(before);
    const last = paragraph(after);
    const post = await draft("Boarding", [first, paidCard, last]);
    for (const status of audience) {
      if (status === "paid") await check(post, status, publicWords, [before, invitation, after]);
      else await check(post, status, publicWords, [before, after], [invitation]);
    }

    const { files } = await checkedAdminJson<{ files: { url: string }[] }>(
      "Upload schedule",
      201,
      () => staff.post(admin + "files/upload/", { multipart: { file } }),
    );
    const download = await draft("Timetable", [
      {
        type: "file",
        version: 1,
        src: new URL(files[0].url, origin).href,
        fileName: file.name,
        fileSize: file.buffer.length,
      },
    ]);
    const url = origin + "/p/" + download.uuid + "/";
    const web = file.name + "24 Bytesdownload-circle";
    const email =
      "\n".repeat(13) +
      file.name +
      " • 24 Bytes [" +
      url +
      "]" +
      "\n".repeat(8) +
      url +
      "\n".repeat(6);
    for (const status of audience) {
      await check(
        download,
        status,
        status === "free" ? email : web,
        [file.name],
        ["download-circle"],
      );
    }

    for (const segment of ["", "status:free"]) {
      const restricted = await draft("Restricted " + (segment || "web"), [
        first,
        notice(segment),
        paidCard,
        last,
      ]);
      for (const status of audience) {
        const hasNotice = status === "free" && segment === "status:free";
        const visible = [before, after];
        const hidden: string[] = [];
        (hasNotice ? visible : hidden).push("Check-in code");
        (status === "paid" ? visible : hidden).push(invitation);
        const text = [
          before,
          ...(hasNotice ? ["Check-in code"] : []),
          ...(status === "paid" ? [invitation] : []),
          after,
        ];
        await check(restricted, status, text.join("\n\n"), visible, hidden);
      }
    }

    const everyone = notice("status:free,status:-free");
    const unrestricted = await draft("All readers", [first, everyone, paidCard, last]);
    await check(unrestricted, "paid", [before, "Check-in code", after].join("\n\n"), [
      before,
      "Check-in code",
      invitation,
      after,
    ]);
    const onlyWeb = await draft("Web only", [notice("")]);
    await check(onlyWeb, "paid", "", [], ["Check-in code"]);

    // Ghost scans saved descendants for restrictions, even when inline
    // formatting metadata does not change the paragraph's rendering.
    const nested = paragraph(before);
    nested.children[0].visibility = notice("").visibility;
    const inline = await draft("Inline visibility", [nested, paidCard, last]);
    await check(inline, "paid", [before, invitation, after].join("\n\n"), [
      before,
      invitation,
      after,
    ]);

    const secret = "The boarding code is 95.";
    const gated = [first, { type: "paywall", version: 1 }, paidCard, paragraph(secret)];
    const premium = await draft("Ticket holders", gated, { visibility: "paid" });
    await check(premium, "free", before, [before], [secret, invitation]);
    await check(premium, "paid", before + "\n\n" + secret, [before, secret, invitation]);
    await check(premium, "all", before + "\n\n" + secret, [before, secret], [invitation]);

    // Both previews are paid. The wrong tier still sees the invitation
    // before the divider, but its preheader must omit the protected text.
    const tier = { name: "Ferry pass", monthly_price: 800, yearly_price: 8000, currency: "usd" };
    const { tiers } = await checkedAdminJson<{ tiers: { id: string; slug: string }[] }>(
      "Create a tier",
      201,
      () => staff.post(admin + "tiers/", { data: { tiers: [tier] } }),
    );
    const restricted = await draft(
      "Pass holders",
      [first, paidCard, { type: "paywall", version: 1 }, paragraph(secret)],
      { visibility: "tiers", tiers: [{ id: tiers[0].id }] },
    );
    for (const member_tier of [tiers[0].slug, "another-pass"]) {
      const access = member_tier === tiers[0].slug;
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string }[];
      }>("Paid preview for " + member_tier, 200, () =>
        staff.get(admin + "email_previews/posts/" + restricted.id + "/", {
          params: { member_status: "paid", member_tier },
        }),
      );
      const { html, plaintext } = email_previews[0];
      const preheader = html.match(/<span\b[^>]*class="preheader"[^>]*>([^<]*)<\/span>/)?.[1];
      expect
        .soft(preheader, member_tier + " preheader")
        .toBe(before + "\n\n" + (access ? secret : invitation));
      for (const body of [html, plaintext]) {
        expect.soft(body.includes(secret), member_tier + " access").toBe(access);
        expect.soft(body, member_tier + " invitation").toContain(invitation);
      }
    }

    const excerpt = "A private sailing.";
    const custom = await draft("Custom", gated, { visibility: "paid", custom_excerpt: excerpt });
    await check(custom, "free", excerpt, [before], [secret, invitation]);
    await check(custom, "paid", excerpt, [before, secret, invitation]);

    const greeting = "Welcome %%{first_name}%%";
    const personal = await draft("Greeting", [paragraph(greeting), paidCard]);
    await check(personal, "paid", "Welcome Jamie", [invitation]);
    const introduction = await draft("Introduction", [first, paidCard], {
      custom_excerpt: greeting,
    });
    await check(introduction, "free", "Welcome Jamie", [before], [invitation]);

    const empty = await draft("No web text", [paidCard]);
    await check(empty, "paid", "No web text – ", [invitation]);
    const long = await draft("Cutoff", [
      { type: "email", version: 1, html: "<p>Extra</p>" },
      paragraph("a".repeat(499) + "XY"),
    ]);
    await check(long, "paid", "a".repeat(499) + "X", ["Extra", "XY"]);
    await check(long, "free", "Extra\n\n" + "a".repeat(493), ["Extra", "XY"]);
  });
});
