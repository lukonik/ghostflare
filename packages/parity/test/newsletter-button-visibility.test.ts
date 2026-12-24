import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { before, formats, withLegacyEmail } from "../legacy-email";
import { admin, worker } from "../member-helpers";
import {
  buttonAudiences,
  newsletterButtons,
  paidButton,
  removeButtonEmail,
} from "../newsletter-buttons";

const changed = import.meta.env.MODE === "changed";
const everyone = "status:free,status:-free";
const web = { nonMember: true, memberSegment: everyone };
const note = "Your sailing reminder.";
const buttonText = "Reserve a berth";
const buttonUrl = "https://example.test/berths/";
const link = buttonText + " [" + buttonUrl + "]";
const webButton = `<div class="kg-card kg-button-card kg-align-center"><a href="${buttonUrl}" class="kg-btn kg-btn-accent">${buttonText}</a></div>`;

// One button per post lets the email-only note distinguish a preheader
// derived from stored web text from one rebuilt after audience filtering.
const cases = [
  ["Explicit combined", { showOnEmail: true, segment: everyone }, "none"],
  ["Implicit free", { segment: "status:free" }, "everyone"],
  ["Explicit free", { showOnEmail: true, segment: "status:free" }, "free"],
  ["Disabled", { showOnEmail: false, segment: "status:free" }, "none"],
  ["Unknown", { showOnEmail: true, segment: "unknown" }, "none"],
  ["Implicit unknown", { segment: "unknown" }, "everyone"],
  ["Implicit paid", { segment: "status:-free" }, "everyone"],
  ["Legacy exclusion", { showOnEmail: true, segment: "status:-free+status:-paid" }, "none"],
  ["Legacy blank", { showOnEmail: true, segment: "" }, "everyone"],
  ["Legacy emailOnly", { emailOnly: false, segment: "status:free" }, "free"],
  ["Legacy paid", { showOnEmail: true, segment: "status:paid" }, "paid"],
  ["Current blank", { email: { memberSegment: "" } }, "none"],
  ["Current paid alias", { email: { memberSegment: "status:paid" } }, "none"],
  ["Current all", { email: { memberSegment: everyone }, showOnEmail: false }, "everyone"],
  ["Current paid", { email: { memberSegment: "status:-free" }, segment: "status:free" }, "paid"],
  ["Paid divider", { segment: "status:free" }, "everyone", true],
] as const;

test("saved button audiences govern newsletter links and preheaders", () =>
  compareButtonPreheaders(
    cases.map(([title, fields, audience, gated]) => [title, { web, ...fields }, audience, gated]),
  ));

test("a public button with an omitted email flag leaves the paid preheader unrestricted", () =>
  compareButtonPreheaders([
    ["Public sailings", { showOnWeb: true, segment: "status:paid" }, "everyone"],
    ["Public timetable", { showOnWeb: true }, "everyone"],
  ]));

test("buttons with an omitted web flag keep their email audience and public web text", () =>
  compareButtonPreheaders([
    ["Paid sailings", { showOnEmail: true, segment: "status:paid" }, "paid"],
    ["Disabled paid sailings", { showOnEmail: false, segment: "status:paid" }, "none"],
    ["All sailings", { showOnEmail: true }, "everyone"],
    ["Disabled sailings", { showOnEmail: false }, "none"],
    ["Blank segment", { showOnEmail: true, segment: "" }, "everyone"],
    ["Free sailings", { showOnEmail: true, segment: "status:free" }, "free"],
    ["Non-free sailings", { showOnEmail: true, segment: "status:-free" }, "paid"],
    ["Excluded sailings", { showOnEmail: true, segment: "status:-free+status:-paid" }, "none"],
    ["Combined segment", { showOnEmail: true, segment: everyone }, "none"],
  ]));

test("buttons with no legacy flags reach everyone regardless of the saved segment", () =>
  compareButtonPreheaders([
    ["Empty visibility", {}, "everyone"],
    ["Blank segment alone", { segment: "" }, "everyone"],
    ["Free segment alone", { segment: "status:free" }, "everyone"],
    ["Paid segment alone", { segment: "status:paid" }, "everyone"],
    ["Non-free segment alone", { segment: "status:-free" }, "everyone"],
    ["Exclusion alone", { segment: "status:-free+status:-paid" }, "everyone"],
    ["Combined segment alone", { segment: everyone }, "everyone"],
  ]));

async function compareButtonPreheaders(
  scenarios: ReadonlyArray<readonly [string, object, string, boolean?]>,
) {
  await withLegacyEmail(37400, async ({ staff, preview }) => {
    const path = admin + "posts/";
    const first = JSON.parse(content(before).lexical).root.children[0];
    const message = { type: "email", version: 1, html: `<p>${note}</p>` };
    const divider = { type: "paywall", version: 1 };
    for (const [title, visibility, audience, gated = false] of scenarios) {
      const button = {
        type: "button",
        version: 1,
        alignment: "center",
        buttonText,
        buttonUrl,
        visibility,
      };
      const children = [first, message, ...(gated ? [divider] : []), button];
      const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
        staff.post(path, {
          params: { formats },
          data: { posts: [{ title, lexical, visibility: gated ? "paid" : "public" }] },
        }),
      );
      const { posts: saved } = await checkedAdminJson<{ posts: AdminPost[] }>(
        title + " read",
        200,
        () => staff.get(path + posts[0].id + "/", { params: { formats } }),
      );
      const html = `<p>${before}</p>` + (gated ? "<!--members-only-->" : "") + webButton;
      for (const post of [posts[0], saved[0]]) {
        expect
          .soft(JSON.parse(post.lexical ?? "").root.children, title + " saved cards")
          .toEqual(children);
        expect.soft(post.html, title + " web").toBe(html);
        expect
          .soft(post, title + " web text")
          .toMatchObject({ plaintext: before + "\n\n" + buttonText });
      }

      for (const status of ["free", "paid", "all"] as const) {
        const { article, plaintext, preheader } = await preview(saved[0], status);
        const label = title + " " + status;
        const visible =
          (audience === "everyone" || audience === status) && !(gated && status === "free");
        const links = await article
          .locator(".kg-button-card a")
          .evaluateAll((nodes) => nodes.map((a) => [a.textContent, a.getAttribute("href")]));
        if (changed && title === "Explicit combined" && status === "free")
          links.push([buttonText, buttonUrl]);
        if (changed && title === "Paid segment alone" && status === "free") links.length = 0;
        expect.soft(links, label + " links").toEqual(visible ? [[buttonText, buttonUrl]] : []);
        const body = await article.textContent();
        expect.soft(body, label + " article").toContain(note);
        expect.soft(body?.includes(buttonText), label + " button").toBe(visible);
        expect.soft(plaintext, label + " plaintext").toContain(before + "\n\n" + note);
        if (visible) expect.soft(plaintext, label + " plaintext link").toContain(link);
        else {
          expect.soft(plaintext, label + " hidden label").not.toContain(buttonText);
          expect.soft(plaintext, label + " hidden URL").not.toContain(buttonUrl);
        }
        const email = [before, note, ...(visible ? [link] : [])].join("\n\n");
        const webText = before + "\n\n" + buttonText;
        const filtered = status === "free" || audience !== "everyone";
        const alter =
          (gated && status === "free") ||
          (title === "Public sailings" && status === "paid") ||
          (title === "Disabled sailings" && status === "paid");
        const observed = changed && alter ? preheader + link : preheader;
        expect.soft(observed, label + " preheader").toBe(filtered ? email : webText);
      }
    }
  });
}

test.each([
  { audience: "Free", webSegment: "status:free", emailSegment: "status:-free", recipient: "paid" },
  { audience: "Paid", webSegment: "status:-free", emailSegment: "status:free", recipient: "free" },
])(
  "$audience web buttons use their own email audience in newsletter previews",
  async ({ webSegment, emailSegment, recipient }) => {
    await withLegacyEmail(37400, async ({ staff, preview }) => {
      const web = { nonMember: false, memberSegment: webSegment };
      for (const memberSegment of [everyone, emailSegment]) {
        const visibility = { web, email: { memberSegment } };
        const { root } = JSON.parse(content(before).lexical);
        root.children.push(
          { type: "email", version: 1, html: `<p>${note}</p>` },
          { type: "button", version: 1, buttonText, buttonUrl, visibility },
        );
        const title = memberSegment === everyone ? "Shared crossing" : recipient + " crossing";
        const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
          staff.post(admin + "posts/", {
            data: { posts: [{ title, lexical: JSON.stringify({ root }), visibility: "public" }] },
          }),
        );
        for (const status of ["free", "paid", "all"] as const) {
          const { article, html, preheader, plaintext } = await preview(posts[0], status);
          const label = title + " " + status;
          const visible = memberSegment === everyone || status === recipient;
          const links = await article
            .locator(".kg-button-card a")
            .evaluateAll((nodes) => nodes.map((a) => [a.textContent, a.getAttribute("href")]));
          const observed =
            changed && memberSegment === everyone && status === recipient ? [] : links;
          expect.soft(observed, label + " links").toEqual(visible ? [[buttonText, buttonUrl]] : []);
          const body = await article.textContent();
          expect.soft(body, label + " article").toContain(note);
          expect.soft(body?.includes(buttonText), label + " label").toBe(visible);
          const text = [before, note, ...(visible ? [link] : [])].join("\n\n");
          expect.soft(preheader, label + " preheader").toBe(text);
          expect.soft(plaintext, label + " plaintext").toContain(text);
          if (!visible) {
            for (const output of [html, plaintext]) {
              expect.soft(output, label).not.toContain(buttonText);
              expect.soft(output, label).not.toContain(buttonUrl);
            }
          }
        }
      }
    });
  },
);

test("Newsletter previews compare paid and public buttons with a missing email object", () =>
  withLegacyEmail(37400, async ({ staff, preview }) => {
    async function draft(title: string, button: object) {
      const { root } = JSON.parse(content(before).lexical);
      root.children.push({ type: "email", version: 1, html: `<p>${note}</p>` }, button);
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title, lexical: JSON.stringify({ root }), visibility: "public" }] },
        }),
      );
      expect(JSON.parse(posts[0].lexical ?? "").root).toEqual(root);
      return posts[0];
    }
    const control = await draft("An evening departure", paidButton);
    const publicButton = {
      ...paidButton,
      visibility: { web: { nonMember: true, memberSegment: everyone } },
    };
    for (const phase of ["control", "edited", "public"] as const) {
      let post = control;
      if (phase === "edited") post = await removeButtonEmail(staff, control);
      if (phase === "public") post = await draft("An open crossing", publicButton);
      const restricted = phase === "control" || (phase === "edited" && worker);
      for (const status of ["free", "paid", "all"] as const) {
        const { article, html, preheader, plaintext } = await preview(post, status);
        const label = phase + " " + status;
        const visible = !restricted || status === "paid";
        const links = await article
          .locator(".kg-button-card a")
          .evaluateAll((nodes) => nodes.map((a) => [a.textContent, a.getAttribute("href")]));
        if (changed && phase !== "control" && status === "free") {
          if (links.length) links.pop();
          else links.push([buttonText, buttonUrl]);
        }
        expect.soft(links, label + " links").toEqual(visible ? [[buttonText, buttonUrl]] : []);
        const body = await article.textContent();
        expect.soft(body, label + " article").toContain(note);
        expect.soft(body?.includes(buttonText), label + " label").toBe(visible);
        const text = [before, note, ...(visible ? [link] : [])].join("\n\n");
        expect.soft(plaintext, label + " plaintext").toContain(text);
        if (!visible) {
          for (const output of [html, plaintext]) {
            expect.soft(output, label + " hidden link").not.toContain(buttonUrl);
            expect.soft(output, label + " hidden label").not.toContain(buttonText);
          }
        }
        const webText = before + "\n\n" + buttonText;
        expect
          .soft(preheader, label + " preheader")
          .toBe(restricted || status === "free" ? text : webText);
      }
    }
  }));

test.each(buttonAudiences)(
  "Newsletter previews filter %s buttons by email segment",
  async (audience) => {
    await withLegacyEmail(37400, async ({ staff, preview }) => {
      const { forFree, forPaid, webOnly, sharedButtons } = newsletterButtons(audience);
      const { root } = JSON.parse(content(before).lexical);
      const cards = [...sharedButtons, forFree, forPaid, ...webOnly];
      root.children.push({ type: "email", version: 1, html: `<p>${note}</p>` }, ...cards);
      const title = "Pier access";
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title, lexical: JSON.stringify({ root }), visibility: "public" }] },
        }),
      );
      if (audience === "hidden web" || audience === "unknown web" || audience === "legacy hidden") {
        expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual(root.children);
        expect(posts[0]).toMatchObject({ html: `<p>${before}</p>`, plaintext: before });
      }
      if (
        audience === "legacy public" ||
        audience === "legacy omitted web" ||
        audience === "no legacy flags"
      ) {
        expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual(root.children);
        for (const card of cards) {
          expect(posts[0].html).toContain(`href="${card.buttonUrl}"`);
          expect(posts[0].html).toContain(card.buttonText);
        }
      }
      if (audience === "legacy omitted email") {
        expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual(root.children);
        for (const card of sharedButtons) {
          expect(posts[0].html?.includes(card.buttonUrl)).toBe(
            "showOnWeb" in card.visibility && card.visibility.showOnWeb,
          );
        }
      }
      const sharedLinks = sharedButtons.map((card) => [card.buttonText, card.buttonUrl]);
      const freeLink = [forFree.buttonText, forFree.buttonUrl];
      const paidLink = [forPaid.buttonText, forPaid.buttonUrl];
      const excluded = webOnly.map((card) => [card.buttonText, card.buttonUrl]);
      for (const [status, expected, hidden] of [
        ["free", [...sharedLinks, freeLink], [paidLink, ...excluded]],
        ["paid", [...sharedLinks, paidLink], [freeLink, ...excluded]],
        ["all", sharedLinks, [freeLink, paidLink, ...excluded]],
      ] as const) {
        const { article, html, preheader, plaintext } = await preview(posts[0], status);
        const links = await article
          .locator(".kg-button-card a")
          .evaluateAll((nodes) => nodes.map((a) => [a.textContent, a.getAttribute("href")]));
        if (changed && status === "all") {
          if (sharedLinks.length) links.shift();
          else links.push(paidLink);
        }
        expect.soft(links, status + " links").toEqual(expected);
        const body = await article.textContent();
        expect.soft(body, status + " article").toContain(note);
        for (const [label] of expected) expect.soft(body, status + " article").toContain(label);
        const text = [
          before,
          note,
          ...expected.map(([label, url]) => label + " [" + url + "]"),
        ].join("\n\n");
        expect.soft(preheader, status + " preheader").toBe(text);
        expect.soft(plaintext, status + " plaintext").toContain(text);
        for (const [label, url] of hidden) {
          for (const output of [html, plaintext]) {
            expect.soft(output, status + " hidden label").not.toContain(label);
            expect.soft(output, status + " hidden URL").not.toContain(url);
          }
        }
      }
    });
  },
);

const hiddenWeb = { nonMember: false, memberSegment: "" };
const unknownWeb = { nonMember: true, memberSegment: "status:gold" };
const soleButtons = {
  "hidden web": [
    ["All crossings", { web: hiddenWeb, email: { memberSegment: everyone } }, "everyone"],
    ["No crossings", { web: hiddenWeb, email: { memberSegment: "" } }, "none"],
  ],
  "unknown web": [
    ["All crossings", { web: unknownWeb, email: { memberSegment: everyone } }, "everyone"],
    [
      "No crossings",
      { web: { ...unknownWeb, nonMember: false }, email: { memberSegment: "" } },
      "none",
    ],
  ],
  "legacy hidden": [
    ["All crossings", { emailOnly: true, segment: "" }, "everyone"],
    ["No crossings", { showOnWeb: false, showOnEmail: false, segment: "status:paid" }, "none"],
    ["Default audience", { emailOnly: true }, "everyone"],
    ["Paid crossings", { emailOnly: true, segment: "status:-free" }, "paid"],
    ["Explicit exclusion", { emailOnly: true, segment: "status:-free+status:-paid" }, "none"],
    ["Old combined segment", { showOnWeb: false, showOnEmail: true, segment: everyone }, "none"],
  ],
  "legacy omitted email": [
    ["Empty segment", { showOnWeb: false, segment: "" }, "everyone"],
    ["Free segment", { showOnWeb: false, segment: "status:free" }, "everyone"],
    ["Non-free segment", { showOnWeb: false, segment: "status:-free" }, "everyone"],
    ["Exclusion segment", { showOnWeb: false, segment: "status:-free+status:-paid" }, "everyone"],
    ["Combined segment", { showOnWeb: false, segment: everyone }, "everyone"],
  ],
} as const;

test.each(["hidden web", "unknown web", "legacy hidden", "legacy omitted email"] as const)(
  "A sole %s button leaves the newsletter preheader at the title",
  async (audience) => {
    await withLegacyEmail(38000, async ({ staff, preview }) => {
      for (const [title, visibility, recipient] of soleButtons[audience]) {
        const button = { type: "button", version: 1, buttonText, buttonUrl, visibility };
        const lexical = JSON.stringify({ root: { type: "root", version: 1, children: [button] } });
        const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
          staff.post(admin + "posts/", {
            params: { formats },
            data: { posts: [{ title, lexical }] },
          }),
        );
        expect(JSON.parse(posts[0].lexical ?? "").root.children).toEqual([button]);
        expect(posts[0]).toMatchObject({ html: null, excerpt: null });
        expect(posts[0]).not.toHaveProperty("plaintext");
        for (const status of ["free", "paid", "all"] as const) {
          const { article, preheader, html, plaintext } = await preview(posts[0], status);
          const observed =
            changed && (title === "All crossings" || title === "Free segment") && status === "paid"
              ? link
              : preheader;
          expect.soft(observed, title + " " + status).toBe(title + " – ");
          const buttons = article.locator(".kg-button-card a");
          if (recipient === "everyone" || status === recipient) {
            expect(await buttons.allTextContents()).toEqual([buttonText]);
            expect(await buttons.getAttribute("href")).toBe(buttonUrl);
            expect(plaintext).toContain(link);
          } else {
            expect(await buttons.count()).toBe(0);
            for (const output of [html, plaintext]) {
              expect(output).not.toContain(buttonText);
              expect(output).not.toContain(buttonUrl);
            }
          }
        }
      }
    });
  },
);

test("code and horizontal rules follow the post gate even with button visibility metadata", async () => {
  await withLegacyEmail(37500, async ({ staff, preview }) => {
    const sample = "print(42)";
    for (const [title, fields, gated = false] of [
      ["Combined", { showOnEmail: true, segment: everyone }],
      ["Disabled", { showOnEmail: false }],
      ["Current blank", { email: { memberSegment: "" } }],
      ["Behind divider", { showOnEmail: true, segment: everyone }, true],
    ] as const) {
      const visibility = { web, ...fields };
      const { root } = JSON.parse(content(before).lexical);
      root.children.push({ type: "email", version: 1, html: `<p>${note}</p>` });
      if (gated) root.children.push({ type: "paywall", version: 1 });
      root.children.push(
        { type: "codeblock", version: 1, code: sample, visibility },
        { type: "horizontalrule", version: 1, visibility },
        { type: "button", version: 1, buttonText, buttonUrl, visibility },
      );
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: {
            posts: [
              { title, lexical: JSON.stringify({ root }), visibility: gated ? "paid" : "public" },
            ],
          },
        }),
      );
      const [post] = posts;
      expect(post.html).toContain("<pre><code>" + sample + "</code></pre><hr>" + webButton);
      expect(JSON.parse(post.lexical ?? "").root.children).toEqual(root.children);
      for (const status of ["free", "paid", "all"] as const) {
        const { article, plaintext, preheader } = await preview(post, status);
        const label = title + " " + status;
        const access = !gated || status !== "free";
        const rules = await article.locator(".kg-hr-card").count();
        const observed = changed && label === "Combined free" ? 0 : rules;
        expect.soft(observed, label + " rule").toBe(access ? 1 : 0);
        for (const text of [await article.textContent(), plaintext, preheader]) {
          expect.soft(text, label).toContain(note);
          expect.soft(text, label).not.toContain(buttonText);
          expect.soft(text?.includes(sample), label + " code").toBe(access);
        }
      }
    }
  });
});
