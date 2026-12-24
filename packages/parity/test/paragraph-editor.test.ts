import { randomUUID } from "node:crypto";
import { chromium, type Locator, type Page } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { disposableGhost } from "../target";

const changed = import.meta.env.MODE === "changed";
const desktop = { width: 1280, height: 800 };
const mobile = { width: 390, height: 844 };
const permalink = `/${fixture.slug}/`;
const contentPath = `/ghost/api/content/posts/slug${permalink}`;

const first = "Keep the ticket";
const nested = "Show it at the gate";
const last = "Check the time";
const revision = " before boarding";

function leaf(text: string, format = 0) {
  return { type: "extended-text", version: 1, detail: 0, format, mode: "normal", style: "", text };
}

function paragraph(...children: object[]) {
  return { type: "paragraph", version: 1, direction: "ltr", format: "", indent: 0, children };
}

// Use Koenig's serialized clipboard format so the browser's HTML parser
// cannot close the outer paragraph before the editor receives the nesting.
const clipboard = JSON.stringify({
  namespace: "KoenigEditor",
  nodes: [paragraph(leaf(first, 1), paragraph(leaf(nested, 2)), leaf(last))],
});

function articleHtml(edited: boolean) {
  return (
    fixture.html +
    `<p><strong>${first}</strong></p><p><em>${nested}</em></p><p>${last}${edited ? revision : ""}</p>`
  );
}

async function seedDraft(staff: Page) {
  const { email, name, site: blogTitle, title, body } = fixture;
  const password = randomUUID();
  await checkedAdminJson("Owner setup", 201, () =>
    staff.request.post(admin + "authentication/setup/", {
      data: { setup: [{ blogTitle, name, email, password }] },
    }),
  );
  const login = await staff.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(login.status(), "Owner signs in").toBe(201);
  const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Paragraph fixture", 201, () =>
    staff.request.post(admin + "posts/", {
      data: { posts: [{ title, lexical: content(body).lexical }] },
    }),
  );
  expect(posts[0]).toMatchObject({ status: "draft", slug: fixture.slug });
  return posts[0].id;
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/paragraph-editor/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function flatParagraphs(container: Locator, edited: boolean) {
  await container.getByText(last + (edited ? revision : ""), { exact: true }).waitFor();
  const paragraphs = container.locator(":scope > p");
  expect(
    await paragraphs.allTextContents(),
    "Surrounding text stays in order after cleanup",
  ).toEqual([fixture.body, first, nested, last + (edited ? revision : "")]);
  expect(await paragraphs.locator("p").count(), "No paragraph remains nested").toBe(0);
  expect(await paragraphs.locator("strong").allTextContents()).toEqual([first]);
  expect(await paragraphs.locator("em").allTextContents()).toEqual([nested]);
}

function verifyDraft(post: AdminPost, edited: boolean) {
  expect(post.status).toBe("draft");
  expect(post.html, "Rendered Admin HTML retains the marks and paragraph order").toBe(
    articleHtml(edited),
  );
  const blocks = JSON.parse(post.lexical ?? "").root.children;
  expect(
    blocks,
    "Saved Koenig paragraphs keep inline children on each side of the lifted block",
  ).toMatchObject([
    { type: "paragraph", children: [{ text: fixture.body, format: 0 }] },
    { type: "paragraph", children: [{ text: first, format: 1 }] },
    { type: "paragraph", children: [{ text: nested, format: 2 }] },
    { type: "paragraph", children: [{ text: last + (edited ? revision : ""), format: 0 }] },
  ]);
}

test("Koenig lifts a nested paragraph on paste and preserves surrounding text through publication", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2706);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openPage(browser, site.origin);
      await staff.setViewportSize(desktop);
      staff.setDefaultNavigationTimeout(30000);
      const id = await seedDraft(staff);
      await singlePostFixture(staff.request, site.origin);
      const adminPath = admin + "posts/" + id + "/";
      async function draft() {
        const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(
          "Read saved draft",
          200,
          () => staff.request.get(adminPath, { params: { formats: "lexical,html" } }),
        );
        return posts[0];
      }

      function savedBody(edited: boolean) {
        return staff.waitForResponse((response) => {
          if (
            new URL(response.url()).pathname !== adminPath ||
            response.request().method() !== "PUT"
          ) {
            return false;
          }
          const lexical = response.request().postDataJSON()?.posts?.[0]?.lexical;
          if (!lexical) return false;
          return lexical.includes(last + (edited ? revision : ""));
        });
      }

      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const editor = staff.getByTestId("editor-body").getByRole("textbox").first();
      const opening = editor.getByText(fixture.body, { exact: true });
      await opening.click();
      await staff.keyboard.press(process.platform === "darwin" ? "Control+e" : "End");
      await expectCaretAtEnd(opening, "Opening paragraph");
      await staff.keyboard.press("Enter");
      const [pasted] = await Promise.all([
        savedBody(false),
        (async () => {
          // Follow the pasteLexical fixture in Koenig’s upstream editor tests.
          await editor.evaluate((element, lexical) => {
            const clipboardData = new DataTransfer();
            clipboardData.setData("application/x-lexical-editor", lexical);
            element.dispatchEvent(
              new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
            );
          }, clipboard);
          await flatParagraphs(editor, false);
          await staff.keyboard.press("ControlOrMeta+s");
        })(),
      ]);
      expect(pasted.status(), "Save a Koenig draft after pasting a nested paragraph").toBe(200);
      verifyDraft(await draft(), false);

      await staff.reload();
      await flatParagraphs(editor, false);
      await capture(staff, "reopened");
      const reopened = editor.getByText(last, { exact: true });
      await reopened.click();
      await staff.keyboard.press(process.platform === "darwin" ? "Control+e" : "End");
      await expectCaretAtEnd(reopened, "Reopened last paragraph");
      const [editedSave] = await Promise.all([
        savedBody(true),
        (async () => {
          await staff.keyboard.insertText(revision);
          await staff.keyboard.press("ControlOrMeta+s");
        })(),
      ]);
      expect(editedSave.status(), "Save the revised paragraph after reopening").toBe(200);
      const edited = await draft();
      verifyDraft(edited, true);

      await staff.mouse.move(900, 32, { steps: 8 });
      await staff.getByRole("button", { name: "Preview", exact: true }).click();
      const preview = staff.getByTestId("post-preview-modal");
      const frame = preview.frameLocator(`iframe[src*="/p/${edited.uuid}/"]`).first();
      const previewContent = frame.locator(".gh-content");
      await flatParagraphs(previewContent, true);
      expect(
        await previewContent.evaluate(() =>
          new URL(location.href).searchParams.get("member_status"),
        ),
        "Preview uses the free-member audience",
      ).toBe("free");
      await capture(staff, "preview");
      await staff.keyboard.press("Escape");
      await preview.waitFor({ state: "hidden" });

      const reader = await openPage(browser, site.origin);
      await reader.setViewportSize(desktop);
      const home = await reader.goto("/");
      const key = (await home?.text())?.match(/data-key="([a-f0-9]+)"/)?.[1];
      if (!key) throw new Error("Expected a Content API key on the fixture homepage");
      for (const path of [permalink, contentPath]) {
        const response = await reader.request.get(path, {
          params: path === contentPath ? { key } : {},
          maxRedirects: 0,
        });
        expect(response.status(), `Anonymous draft read at ${path}`).toBe(404);
        expect((await response.text()).includes(nested)).toBe(false);
      }

      await publish(staff, id);
      const published = await reader.goto(permalink);
      expect(published?.status(), "Published Source permalink").toBe(200);
      expect((await published?.text())?.includes(articleHtml(true)), "Published Source HTML").toBe(
        true,
      );
      const source = reader.locator(".gh-content");
      await flatParagraphs(source, true);
      await capture(reader, "source");
      await reader.setViewportSize(mobile);
      await flatParagraphs(source, true);
      await capture(reader, "source");

      const result = await reader.request.get(contentPath, { params: { key } });
      expect(result.status(), "Content API reads the published post").toBe(200);
      const { posts } = await result.json();
      expect(posts).toHaveLength(1);
      expect(posts[0].id).toBe(id);
      const observed = changed
        ? posts[0].html.replace(`<p><em>${nested}</em></p>`, "")
        : posts[0].html;
      expect(observed, "Content API retains the lifted paragraph and surrounding marks").toBe(
        articleHtml(true),
      );
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
