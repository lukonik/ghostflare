import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { before, after, formats, withLegacyEmail } from "../legacy-email";
import { admin } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const initial = { version: 1, html: "<p>Original dispatch for {name}.</p>" };
const empty = [{}, { html: "" }, { html: " \n  " }];
const path = "/berths//today/?bay=1&amp;pier=2#map";
const html =
  '<p>\n  Harbor   note for <code><span>{first_name, "guest"}</span></code>. ' +
  `<a href="${path}" title="For {name}"><strong>Pier guide</strong></a>.</p>` +
  '<p>Pass: <code>Q17</code>. Plan: {status}. <a href="desk/">Ticket desk</a>.</p>';
const markers = [
  "Original dispatch",
  "Harbor",
  "first_name",
  "Pier guide",
  "/berths/",
  "Q17",
  "Ticket desk",
];

test("legacy email content stays editable and appears only in newsletter previews", async () => {
  await withLegacyEmail(2780, async ({ staff, origin, preview, checkWrites }) => {
    const savedPath = origin + "/berths/today/?bay=1&amp;pier=2#map";
    const destination = savedPath.replace("&amp;", "&");
    async function revisedPreview(post: AdminPost) {
      const { article, preheader, plaintext } = await preview(post);
      const desk =
        origin + (post.status === "published" ? "/" + post.slug : "/p/" + post.uuid) + "/desk/";
      const greeting = "Harbor note for Jamie. Pier guide";
      const pass = "Pass: Q17. Plan: free. Ticket desk";
      const text = (url: string) =>
        [before, greeting + " [" + destination + "].", pass + " [" + url + "].", after].join(
          "\n\n",
        );
      expect.soft(preheader, "Preheader before document link expansion").toBe(text("desk/"));
      expect.soft(plaintext.includes(text(desk)), "Resolved message text").toBe(true);
      expect(plaintext).not.toContain("Original dispatch");
      const paragraphs = await article.locator("p").allTextContents();
      expect(paragraphs.map((value) => value.trim())).toEqual([
        before,
        greeting + ".",
        pass + ".",
        after,
      ]);
      expect(await article.locator("code").allTextContents()).toEqual(["Q17"]);
      expect(await article.locator("span").allTextContents()).toContain("Jamie");
      expect(await article.locator("strong").allTextContents()).toEqual(["Pier guide"]);
      const links = await article
        .locator("a")
        .evaluateAll((nodes) =>
          nodes.map((a) => [
            a.getAttribute("href"),
            a.getAttribute("target"),
            a.getAttribute("title"),
          ]),
        );
      if (changed && post.status === "published") links[1][0] = "desk/";
      expect.soft(links, "Free newsletter links").toEqual([
        [destination, "_blank", "For Jamie Larson"],
        [desk, "_blank", null],
      ]);
    }

    await checkWrites({
      type: "email",
      initial,
      markers,
      cards: [...empty, { html }],
      expectedCards: [...empty, { html: html.replace(path, savedPath) }],
      async checkInitial(renamed) {
        const mail = await preview(renamed);
        const text = [before, "Original dispatch for Jamie Larson.", after].join("\n\n");
        expect(mail.preheader).toBe(text);
        expect(mail.plaintext.includes(text)).toBe(true);
      },
      checkEdit: revisedPreview,
    });
    // A paragraph link is public. Only the email card can personalize a link.
    const mixed = JSON.stringify({
      version: "0.3.1",
      atoms: [],
      markups: [["a", ["href", "/trip/"]]],
      cards: [
        [
          "email",
          {
            html: '<p><a href="https://{first_name}.example.test/times">Times</a> <a href="/desk/?reader={name}">Desk</a></p>',
          },
        ],
      ],
      sections: [
        [1, "p", [[0, [0], 1, "Trip"]]],
        [10, 0],
      ],
    });
    const {
      posts: [linked],
    } = await checkedAdminJson<{ posts: AdminPost[] }>("Mixed links", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Connections", mobiledoc: mixed }] },
      }),
    );
    expect(linked.html).toBe(`<p><a href="${origin}/trip/">Trip</a></p>`);
    expect(JSON.parse(linked.lexical ?? "").root.children[0].children[0].url).toBe(
      origin + "/trip/",
    );
    const links = await preview(linked);
    const line = `Trip [${origin}/trip/]

Times [https://Jamie.example.test/times] Desk [${origin}/desk/?reader=Jamie Larson]`;
    expect(links.preheader).toBe(line);
    expect(links.plaintext).toContain(line);
    expect(
      await links.article
        .locator("a")
        .evaluateAll((nodes) => nodes.map((a) => a.getAttribute("href"))),
    ).toEqual([
      origin + "/trip/",
      "https://Jamie.example.test/times",
      origin + "/desk/?reader=Jamie Larson",
    ]);

    const note = {
      type: "email",
      html: "<p>Only for <code>{first_name}</code>. Reference {route}.</p>",
    };
    const children = [{ type: "email", html: null }, note];
    const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Direct email-only draft",
      201,
      () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title: "Tides", lexical }] },
        }),
    );
    expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual(children);
    expect(posts[0]).toMatchObject({ html: null, excerpt: null });
    expect(posts[0]).not.toHaveProperty("plaintext");
    const mail = await preview(posts[0]);
    expect(mail.preheader).toBe("Tides – ");
    expect(mail.plaintext).toContain("Only for Jamie. Reference %%{route}%%.");
    expect(await mail.article.locator("p").allTextContents()).toEqual([
      "Only for Jamie. Reference %%{route}%%.",
    ]);
  });
});
