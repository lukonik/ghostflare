import type { Page } from "playwright";
import { expect, test } from "vitest";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const closing = "Board at the east dock.";
const addition = " Bring a lantern.";
const greeting = "Hello subscribers.";
const link = "Boarding map";
const path = "/boarding/";
const join = "/reserve/";
const revised = "Reserve a lantern";
const cardData = {
  version: 1,
  html: `<p>Hello <strong>subscribers</strong>. <a href="${path}">${link}</a>.</p>`,
  showButton: true,
  buttonText: "Reserve a seat",
  buttonUrl: join,
};
const mobiledoc = JSON.stringify({
  version: "0.3.1",
  ghostVersion: "4.0",
  markups: [],
  atoms: [],
  cards: [["email-cta", cardData]],
  sections: [
    [1, "p", [[0, [], 0, fixture.body]]],
    [10, 0],
    [1, "p", [[0, [], 0, closing]]],
  ],
});
const web = fixture.html + "<p>" + closing + "</p>";

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/mobiledoc-email-cta-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig edits a converted email CTA and keeps its message and button off the website", async () => {
  await withMemberPublication(
    async ({ page: staff, openViewer, origin, password, mailUrl }) => {
      await staff.setViewportSize({ width: 1280, height: 800 });
      staff.setDefaultNavigationTimeout(30000);
      const login = await staff.request.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(login.status()).toBe(201);
      await singlePostFixture(staff.request, origin);
      const mailBefore = await (await fetch(mailUrl)).json();
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Mobiledoc draft", 201, () =>
        staff.request.post(admin + "posts/", {
          data: { posts: [{ title: fixture.title, mobiledoc }] },
        }),
      );
      const { id } = posts[0];
      async function read() {
        const result = await checkedAdminJson<{ posts: AdminPost[] }>("Read post", 200, () =>
          staff.request.get(admin + "posts/" + id + "/", {
            params: { formats: "mobiledoc,lexical,html" },
          }),
        );
        return result.posts[0];
      }
      const draft = await read();
      expect(draft).toMatchObject({
        status: "draft",
        slug: fixture.slug,
        mobiledoc: null,
        html: web,
      });
      const mapUrl = origin + path;
      const buttonUrl = origin + join;
      expect.soft(JSON.parse(draft.lexical ?? "").root.children[1]).toEqual({
        type: "email-cta",
        ...cardData,
        html: cardData.html.replace(path, mapUrl),
        buttonUrl,
      });
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const card = staff.getByTestId("editor-body").locator('[data-kg-card="email-cta"]');
      const line = card.locator('[data-lexical-editor="true"]');
      async function checkEditor(label: string, suffix = "") {
        expect((await line.innerText()).trim()).toBe(greeting + " " + link + "." + suffix);
        expect(await line.locator("strong").innerText()).toBe("subscribers");
        expect.soft(await line.locator("a").getAttribute("href")).toBe(mapUrl);
        expect(await card.getByTestId("cta-button").textContent()).toBe(label);
        await card.getByText("Hidden on website and paid newsletter").waitFor();
        await card.getByTestId("top-divider").waitFor();
        await card.getByTestId("bottom-divider").waitFor();
      }
      await checkEditor(cardData.buttonText);
      await card.click();
      await staff.locator('[data-kg-card-toolbar="email-cta"] button[aria-label="Edit"]').click();
      expect.soft(await staff.getByTestId("button-url").inputValue()).toBe(buttonUrl);
      await staff.getByTestId("button-text").fill(revised);
      await line.click();
      await line.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
      await expectCaretAtEnd(line, "Email call to action");
      await staff.keyboard.insertText(addition);
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      await expect.poll(async () => (await read()).lexical, { timeout: 15000 }).toContain(addition);
      const saved = await read();
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null, html: web });
      const children = JSON.parse(saved.lexical ?? "").root.children;
      expect(children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        {
          type: "email-cta",
          version: 1,
          html: expect.stringContaining(addition),
          segment: "status:free",
          showButton: true,
          showDividers: true,
          alignment: "left",
          buttonText: revised,
          buttonUrl,
        },
        { type: "paragraph", children: [{ text: closing }] },
      ]);
      // Koenig adds editing spans to the nested HTML as it saves.
      const edited = await staff.evaluate((value: string) => {
        const document = new DOMParser().parseFromString(value, "text/html");
        return {
          text: document.body.textContent,
          bold: document.querySelector("strong")?.textContent,
          href: document.querySelector("a")?.getAttribute("href"),
        };
      }, children[1].html);
      expect(edited).toEqual({
        text: greeting + " " + link + "." + addition,
        bold: "subscribers",
        href: mapUrl,
      });
      await staff.reload();
      await checkEditor(revised, addition);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      async function checkFreePreview() {
        const response = await staff.request.get(admin + "email_previews/posts/" + id + "/", {
          params: { member_status: "free" },
        });
        expect(response.status()).toBe(200);
        const {
          email_previews: [preview],
        } = await response.json();
        expect(preview.plaintext).toContain(`${greeting} ${link} [${mapUrl}].${addition}`);
        expect(preview.plaintext).toContain(`${revised} [${buttonUrl}]`);
        expect(preview.plaintext).not.toContain(cardData.buttonText);
        const links = await staff.evaluate((markup: string) => {
          const document = new DOMParser().parseFromString(markup, "text/html");
          const body = document.querySelector('[data-testid="email-preview-content"]');
          return [...(body?.querySelectorAll("a") ?? [])].map((a) => [
            a.textContent?.trim(),
            a.getAttribute("href"),
          ]);
        }, preview.html);
        expect(links).toEqual([
          [link, mapUrl],
          [revised, buttonUrl],
        ]);
      }
      await checkFreePreview();
      await publish(staff, id);
      expect(await read()).toMatchObject({
        status: "published",
        email: null,
        lexical: saved.lexical,
        html: web,
      });
      await checkFreePreview();
      const reader = await openViewer();
      await reader.setViewportSize({ width: 1280, height: 800 });
      const result = await reader.goto("/" + fixture.slug + "/");
      expect(result?.status(), "Published article").toBe(200);
      const article = reader.locator(".gh-content");
      expect(await article.locator(":scope > p").allTextContents()).toEqual([
        fixture.body,
        closing,
      ]);
      if (!result) throw new Error("Missing published article response");
      const source = await result.text();
      const observed = changed ? source + revised : source;
      for (const marker of [greeting, link, path, addition, cardData.buttonText, revised, join]) {
        expect(observed.includes(marker), `Source hides the email CTA's ${marker}`).toBe(false);
      }
      await capture(reader, "published");
      expect((await (await fetch(mailUrl)).json()).length).toBe(mailBefore.length);
    },
    { port: 2787 },
  );
});
