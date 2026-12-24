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
const html = `<p>Hello <strong>subscribers</strong>. <a href="${path}">${link}</a>.</p>`;
const mobiledoc = JSON.stringify({
  version: "0.3.1",
  ghostVersion: "4.0",
  markups: [],
  atoms: [],
  cards: [["email", { version: 1, html }]],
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
    path: `test-results/mobiledoc-email-editor/${worker ? "worker" : "ghost"}-${scene}.png`,
    fullPage: scene === "published",
    animations: "disabled",
  });
}

test("Koenig edits a converted Mobiledoc email card and keeps it off the published web page", async () => {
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
      const destination = origin + path;
      expect.soft(JSON.parse(draft.lexical ?? "").root.children[1]).toEqual({
        type: "email",
        version: 1,
        html: html.replace(path, destination),
      });
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const card = staff.getByTestId("editor-body").locator('[data-kg-card="email"]');
      const line = card.getByRole("textbox");
      async function checkEditor(suffix = "") {
        expect((await line.innerText()).trim()).toBe(greeting + " " + link + "." + suffix);
        expect(await line.locator("strong").innerText()).toBe("subscribers");
        expect.soft(await line.locator("a").getAttribute("href")).toBe(destination);
      }
      await checkEditor();
      await card.click();
      await staff.locator('[data-kg-card-toolbar="email"] button[aria-label="Edit"]').click();
      await line.click();
      await line.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
      await expectCaretAtEnd(line, "Email card");
      await staff.keyboard.insertText(addition);
      await staff.getByTestId("editor-title-input").click();
      await staff.keyboard.press("ControlOrMeta+s");
      await expect.poll(async () => (await read()).lexical, { timeout: 15000 }).toContain(addition);
      const saved = await read();
      expect(saved).toMatchObject({ status: "draft", mobiledoc: null, html: web });
      const children = JSON.parse(saved.lexical ?? "").root.children;
      expect(children).toMatchObject([
        { type: "paragraph", children: [{ text: fixture.body }] },
        { type: "email", version: 1, html: expect.stringContaining(addition) },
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
        href: destination,
      });
      await staff.reload();
      await checkEditor(addition);
      await staff.mouse.move(165, 25);
      await capture(staff, "reopened");
      await publish(staff, id);
      expect(await read()).toMatchObject({
        status: "published",
        email: null,
        lexical: saved.lexical,
        html: web,
      });
      const response = await staff.request.get(admin + "email_previews/posts/" + id + "/", {
        params: { member_status: "free" },
      });
      expect(response.status()).toBe(200);
      const {
        email_previews: [preview],
      } = await response.json();
      expect(preview.plaintext).toContain(`${greeting} ${link} [${destination}].${addition}`);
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
      const observed = changed ? source + addition : source;
      for (const marker of ["subscribers.", link, path, addition]) {
        expect(observed.includes(marker), `Source hides the email card's ${marker}`).toBe(false);
      }
      await capture(reader, "published");
      expect((await (await fetch(mailUrl)).json()).length).toBe(mailBefore.length);
    },
    { port: 2782 },
  );
});
