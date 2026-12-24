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
const firstBullet = "Copper buoy";
const secondBullet = "Harbor beacon";
const firstNumber = "North dock";
const secondNumber = "South dock";
const revision = " at sunrise";
const revised = secondBullet + revision;
const initialHtml =
  fixture.html +
  `<ul><li>${firstBullet}</li><li>${secondBullet}</li></ul>` +
  `<ol><li>${firstNumber}</li><li>${secondNumber}</li></ol>`;
const editedHtml = initialHtml.replace(secondBullet, revised);

// Start with a known paragraph. Onboarding is covered separately by the
// draft workflow and does not need to finish before we exercise the editor.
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
    path: `test-results/list-editor/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

function listShape(tag: "ul" | "ol", labels: string[]) {
  return {
    type: "list",
    listType: tag === "ul" ? "bullet" : "number",
    tag,
    start: 1,
    children: labels.map((label, index) => ({
      type: "listitem",
      value: index + 1,
      children: [{ text: label }],
    })),
  };
}

async function atEnd(page: Page, item: Locator, label: string) {
  await page.keyboard.press(process.platform === "darwin" ? "Control+e" : "End");
  await expectCaretAtEnd(item, label);
}

async function listStyles(lists: Locator) {
  return lists.evaluateAll(async (elements) => {
    await document.fonts.ready;
    return elements.map((element) => {
      const first = element.children[0];
      const second = element.children[1];
      const style = getComputedStyle(element);
      return {
        tag: element.localName,
        marker: getComputedStyle(first).listStyleType,
        position: getComputedStyle(first).listStylePosition,
        padding: style.paddingInlineStart,
        blockGap: style.marginTop,
        itemGap: second.getBoundingClientRect().top - first.getBoundingClientRect().bottom,
      };
    });
  });
}

test("Merge adjacent bullet lists, keep numbering separate, then reopen and revise the saved Koenig lists", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2696);
  try {
    if ("start" in site) site.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await openPage(browser, site.origin);
      await staff.setViewportSize(desktop);
      staff.setDefaultNavigationTimeout(30000);
      const id = await seedDraft(staff);
      await singlePostFixture(staff.request, site.origin);
      const adminPath = `/ghost/api/admin/posts/${id}/`;
      async function draft() {
        const read = await staff.request.get(adminPath, { params: { formats: "lexical,html" } });
        expect(read.status(), "Owner reads saved lists").toBe(200);
        return (await read.json()).posts[0];
      }

      function verifyDraft(
        post: { status: string; html: string; lexical: string },
        edited: boolean,
      ) {
        expect(post.status).toBe("draft");
        expect(post.html, "Rendered Admin HTML preserves list type and item order").toBe(
          edited ? editedHtml : initialHtml,
        );
        expect(JSON.parse(post.lexical).root.children).toMatchObject([
          { type: "paragraph", children: [{ text: fixture.body }] },
          listShape("ul", [firstBullet, edited ? revised : secondBullet]),
          listShape("ol", [firstNumber, secondNumber]),
        ]);
      }

      async function saveLists(lastLabel: string) {
        const [saved] = await Promise.all([
          staff.waitForResponse((response) => {
            if (
              new URL(response.url()).pathname !== adminPath ||
              response.request().method() !== "PUT"
            )
              return false;
            const lexical = response.request().postDataJSON()?.posts?.[0]?.lexical;
            if (!lexical) return false;
            const blocks = JSON.parse(lexical).root.children;
            return (
              blocks.length === 3 &&
              blocks[1]?.children?.[1]?.children?.[0]?.text === lastLabel &&
              blocks[2]?.children?.[1]?.children?.[0]?.text === secondNumber
            );
          }),
          staff.keyboard.press("ControlOrMeta+s"),
        ]);
        expect(saved.status(), "Owner saves the two keyboard-created lists").toBe(200);
      }

      await expect.poll(async () => (await draft()).html, { timeout: 12000 }).toBe(fixture.html);
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const editor = staff.getByTestId("editor-body").getByRole("textbox").first();
      const opening = editor.getByText(fixture.body, { exact: true });
      await opening.click();
      await atEnd(staff, opening, "Opening paragraph");
      await staff.keyboard.press("Enter");
      await staff.keyboard.type("- " + firstBullet);
      await staff.keyboard.press("Enter");
      await staff.keyboard.type(secondBullet);

      const bullets = editor.locator(":scope > ul");
      const numbers = editor.locator(":scope > ol");
      const separator = editor.locator(":scope > ul + p + ul");
      const keyboard = staff.keyboard;
      expect(await bullets.locator("li").allTextContents()).toEqual([firstBullet, secondBullet]);
      await keyboard.press("ArrowUp");
      await atEnd(staff, bullets.locator("li").first(), "First bullet");
      await keyboard.press("Enter");
      await keyboard.press("Enter");
      await separator.waitFor();
      expect(await bullets.count(), "Empty paragraph separates the bullet lists").toBe(2);
      expect(await bullets.locator("li").allTextContents()).toEqual([firstBullet, secondBullet]);
      await keyboard.press("Backspace");
      await bullets.nth(1).waitFor({ state: "detached" });
      expect(await bullets.locator("li").allTextContents(), "Bullet lists merge in order").toEqual([
        firstBullet,
        secondBullet,
      ]);

      const lastBullet = bullets.locator("li").last();
      await keyboard.press("ArrowDown");
      await atEnd(staff, lastBullet, "Second bullet");
      await keyboard.press("Enter");
      await keyboard.press("Enter");
      await keyboard.type("1. " + firstNumber);
      await keyboard.press("Enter");
      await keyboard.type(secondNumber);
      await numbers.getByText(secondNumber, { exact: true }).waitFor();
      await keyboard.press("ArrowUp");
      await keyboard.press("ArrowUp");
      await atEnd(staff, lastBullet, "End of the bullets");
      await keyboard.press("Enter");
      await keyboard.press("Enter");
      await editor.locator(":scope > ul + p + ol").waitFor();
      await keyboard.press("Backspace");
      await editor.locator(":scope > ul + ol").waitFor();
      expect(await numbers.locator("li").allTextContents(), "Numbering stays separate").toEqual([
        firstNumber,
        secondNumber,
      ]);
      await saveLists(secondBullet);
      verifyDraft(await draft(), false);

      await staff.reload();
      await numbers.getByText(secondNumber, { exact: true }).waitFor();
      expect(await bullets.locator("li").allTextContents(), "Reopened bullets").toEqual([
        firstBullet,
        secondBullet,
      ]);
      expect(await numbers.locator("li").allTextContents(), "Reopened numbering").toEqual([
        firstNumber,
        secondNumber,
      ]);
      await capture(staff, "reopened");
      // Start from a known item even if the opening paragraph wraps.
      await editor.focus();
      await keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
      await expectCaretAtEnd(numbers.locator("li").last(), "Reopened document end");
      await keyboard.press("ArrowUp");
      await keyboard.press("ArrowUp");
      await atEnd(staff, lastBullet, "Reopened second bullet");
      await keyboard.insertText(revision);
      await saveLists(revised);
      const edited = await draft();
      verifyDraft(edited, true);

      // Like the publish flow, reveal Ghost's toolbar after keyboard editing.
      await staff.mouse.move(900, 32, { steps: 8 });
      await staff.getByRole("button", { name: "Preview", exact: true }).click();
      const preview = staff.getByTestId("post-preview-modal");
      const frame = preview.frameLocator(`iframe[src*="/p/${edited.uuid}/"]`).first();
      const previewContent = frame.locator(".gh-content");
      await previewContent.locator("ul > li").getByText(revised, { exact: true }).waitFor();
      expect(await previewContent.locator("ol > li").allTextContents()).toEqual([
        firstNumber,
        secondNumber,
      ]);
      expect(
        await previewContent.evaluate(() =>
          new URL(location.href).searchParams.get("member_status"),
        ),
      ).toBe("free");
      const previewStyle = await listStyles(previewContent.locator(":scope > :is(ul, ol)"));
      await capture(staff, "preview");
      await keyboard.press("Escape");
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
        expect((await response.text()).includes(revised)).toBe(false);
      }

      await publish(staff, id);
      const published = await reader.goto(permalink);
      expect(published?.status(), "Published Source permalink").toBe(200);
      expect(
        (await published?.text())?.includes(editedHtml),
        "Source retains the revised lists",
      ).toBe(true);
      const source = reader.locator(".gh-content");
      await source.locator("ul > li").getByText(revised, { exact: true }).waitFor();
      const sourceLists = source.locator(":scope > :is(ul, ol)");
      const desktopStyle = await listStyles(sourceLists);
      await capture(reader, "source");
      await reader.setViewportSize(mobile);
      const mobileStyle = await listStyles(sourceLists);
      await capture(reader, "source");
      const expectedStyles = [
        {
          tag: "ul",
          marker: "disc",
          position: "outside",
          padding: "28px",
          blockGap: "28px",
          itemGap: 8,
        },
        {
          tag: "ol",
          marker: "decimal",
          position: "outside",
          padding: "28px",
          blockGap: "28px",
          itemGap: 8,
        },
      ];
      expect(
        { previewStyle, desktopStyle, mobileStyle },
        "Source list markers and spacing",
      ).toEqual({
        previewStyle: expectedStyles,
        desktopStyle: expectedStyles,
        mobileStyle: expectedStyles,
      });

      const content = await reader.request.get(contentPath, { params: { key } });
      expect(content.status(), "Content API reads the published lists").toBe(200);
      const { posts } = await content.json();
      expect(posts).toHaveLength(1);
      expect(posts[0].id).toBe(id);
      const observed = changed
        ? posts[0].html.replace(
            `<li>${firstBullet}</li><li>${revised}</li>`,
            `<li>${revised}</li><li>${firstBullet}</li>`,
          )
        : posts[0].html;
      expect(observed, "Content API retains the revised order of both lists").toBe(editedHtml);
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
