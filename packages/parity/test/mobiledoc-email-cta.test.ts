import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { before, after, formats, withLegacyEmail } from "../legacy-email";
import { admin } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const rule = "-".repeat(40);
const initial = {
  version: 1,
  html: "<p>First invitation for {first_name}.</p>",
  buttonText: "Hidden button",
  buttonUrl: "https://example.test/hidden/",
};
const blank = [
  {},
  { html: "" },
  { showButton: true, buttonText: "No destination" },
  { showButton: true, buttonUrl: "/unused/" },
];
const path = "/walks//chart/?day=2&amp;pier=3#map";
const invitation = {
  html:
    "<p>Private   walk for <code>{first_name}</code>. " +
    `<a href="${path}" title="For {name}"><strong>Pier chart</strong></a>.</p>`,
  alignment: "center",
  showButton: true,
  buttonUrl: "/reserve//seat/?for={first_name}&day=2#booking",
  buttonText: "Book &amp; board, {first_name}",
};
const button = {
  segment: "",
  showButton: true,
  showDividers: false,
  buttonUrl: "desk/",
  buttonText: "Ticket desk",
};
const markers = [
  "Pier chart",
  "First invitation",
  "Private walk",
  "first_name",
  "Hidden button",
  "/walks/",
  "/reserve/",
  "Book &",
  "Ticket desk",
  "No destination",
  "/unused/",
];

test("converted email CTAs keep their links and default to the free newsletter only", async () => {
  await withLegacyEmail(2786, async ({ origin, preview, checkWrites, staff }) => {
    const chart = origin + "/walks/chart/?day=2&amp;pier=3#map";
    const booking = origin + "/reserve/seat/?for={first_name}&day=2#booking";
    const destination = booking.replace("{first_name}", "Jamie");
    const map = chart.replace("&amp;", "&");
    const visible = [before, after].join("\n\n");
    // An explicit empty segment survives in Lexical. Ghost still imports it
    // with the free default before filtering the message and preheader.
    async function checkAudience(post: AdminPost) {
      for (const audience of ["paid", "all"] as const) {
        const { article, preheader, plaintext } = await preview(post, audience);
        expect.soft(preheader, audience + " preheader").toBe(visible);
        const text =
          changed && audience === "paid" && post.status === "published"
            ? plaintext + " Ticket desk"
            : plaintext;
        expect.soft(text.includes(visible), audience + " public text").toBe(true);
        expect
          .soft(
            markers.filter((marker) => text.includes(marker)),
            audience + " email privacy",
          )
          .toEqual([]);
        expect
          .soft(await article.locator("a,hr,[data-gh-segment]").count(), audience + " CTA elements")
          .toBe(0);
        expect.soft(await article.locator("p").allTextContents()).toEqual([before, after]);
      }
    }

    await checkWrites({
      type: "email-cta",
      initial,
      cards: [...blank, invitation, button],
      expectedCards: [
        ...blank.map((card) =>
          card.buttonUrl ? { ...card, buttonUrl: origin + card.buttonUrl } : card,
        ),
        { ...invitation, html: invitation.html.replace(path, chart), buttonUrl: booking },
        button,
      ],
      markers,
      async checkInitial(post) {
        const { article, preheader, plaintext } = await preview(post);
        const initialText = [before, rule, "First invitation for Jamie.", rule, after].join("\n\n");
        expect.soft(preheader).toBe(initialText);
        expect.soft(plaintext.includes(initialText)).toBe(true);
        expect(await article.locator("hr").count()).toBe(2);
        expect(await article.locator("a").count()).toBe(0);
        expect(plaintext).not.toContain("Hidden button");
        await checkAudience(post);
      },
      async checkEdit(post) {
        const { article, preheader, plaintext } = await preview(post);
        const desk =
          origin + (post.status === "published" ? "/" + post.slug : "/p/" + post.uuid) + "/desk/";
        const label = "Book & board, Jamie";
        const text = (url: string) =>
          [
            before,
            rule,
            `Private walk for Jamie. Pier chart [${map}].`,
            `${label} [${destination}]`,
            "",
            rule,
            `Ticket desk [${url}]`,
            "",
            after,
          ].join("\n\n");
        expect.soft(preheader, "Free preheader").toBe(text("desk/"));
        expect.soft(plaintext.includes(text(desk)), "Free newsletter text").toBe(true);
        expect(plaintext).not.toMatch(/First invitation|Hidden button|No destination|\/unused\//);
        expect.soft(await article.locator("hr").count()).toBe(2);
        expect.soft(await article.locator("code,[data-gh-segment]").count()).toBe(0);
        expect
          .soft(await article.locator(".align-center strong").allTextContents())
          .toEqual(["Pier chart"]);
        expect
          .soft(await article.locator("p").allTextContents())
          .toEqual([before, "Private walk for Jamie. Pier chart.", "", "", after]);
        const links = await article
          .locator("a")
          .evaluateAll((nodes) =>
            nodes.map((a) => [
              a.textContent?.trim(),
              a.getAttribute("href"),
              a.getAttribute("target"),
              a.getAttribute("title"),
              a.closest(".btn.btn-accent table")?.getAttribute("align") ?? null,
            ]),
          );
        if (changed && post.status === "published") links[1][1] = "desk/";
        expect.soft(links, "CTA destinations and alignment").toEqual([
          ["Pier chart", map, "_blank", "For Jamie Larson", null],
          [label, destination, "_blank", null, "center"],
          ["Ticket desk", desk, "_blank", null, "left"],
        ]);
        await checkAudience(post);
      },
    });

    const children = [
      { type: "email-cta", html: null, buttonText: null, showButton: null, segment: null },
      { type: "email-cta", html: " \n " },
      {
        type: "email-cta",
        html: "<p>Station {route}</p>",
        alignment: "",
        showDividers: null,
        buttonUrl: null,
      },
    ];
    const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
    const {
      posts: [only],
    } = await checkedAdminJson<{ posts: AdminPost[] }>("Direct CTA draft", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Tides", lexical }] },
      }),
    );
    expect(JSON.parse(only.lexical ?? "").root.children).toEqual(children);
    expect(only).toMatchObject({ html: null, excerpt: null });
    const mail = await preview(only);
    expect(mail.preheader).toBe("Tides – ");
    expect(await mail.article.locator("hr").count()).toBe(4);
    expect(mail.plaintext).toContain("Station %%{route}%%");
  });
});
