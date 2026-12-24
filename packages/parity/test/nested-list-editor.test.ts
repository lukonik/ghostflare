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
const parent = "Copper buoy";
const child = "Harbor beacon";
const last = "North dock";
const initialHtml =
  fixture.html + `<ul><li>${parent}<ul><li>${child}</li><li>${last}</li></ul></li></ul>`;
const editedHtml =
  fixture.html + `<ul><li>${parent}<ul><li>${child}</li></ul></li><li>${last}</li></ul>`;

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
    path: `test-results/nested-list-editor/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

function item(text: string, value: number) {
  return { type: "listitem", value, children: [{ type: "extended-text", text }] };
}

function list(...children: object[]) {
  return { type: "list", listType: "bullet", tag: "ul", start: 1, children };
}

async function atEnd(page: Page, item: Locator, label: string) {
  await page.keyboard.press(process.platform === "darwin" ? "Control+e" : "End");
  await expectCaretAtEnd(item, label);
}

test("Indent two bullets, reopen the draft and outdent the last item before publication", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2896);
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
          list(
            item(parent, 1),
            {
              type: "listitem",
              children: [edited ? list(item(child, 1)) : list(item(child, 1), item(last, 2))],
            },
            ...(edited ? [item(last, 2)] : []),
          ),
        ]);
      }

      async function saveLists(edited: boolean) {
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
            const items = blocks[1]?.children;
            return (
              items?.[1]?.children?.[0]?.type === "list" &&
              (edited
                ? items[2]?.children?.[0]?.text
                : items[1].children[0].children[1]?.children?.[0]?.text) === last
            );
          }),
          staff.keyboard.press("ControlOrMeta+s"),
        ]);
        expect(saved.status(), "Owner saves the nested list").toBe(200);
      }

      await expect.poll(async () => (await draft()).html, { timeout: 12000 }).toBe(fixture.html);
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const editor = staff.getByTestId("editor-body").getByRole("textbox").first();
      const opening = editor.getByText(fixture.body, { exact: true });
      await opening.click();
      await atEnd(staff, opening, "Opening paragraph");
      await staff.keyboard.press("Enter");
      const keyboard = staff.keyboard;
      await keyboard.type("- " + parent);
      await keyboard.press("Enter");
      await keyboard.type(child);
      await keyboard.press("Tab");
      await keyboard.press("Enter");
      await keyboard.type(last);
      const nested = editor.locator(":scope > ul > li > ul > li");
      expect(await nested.allTextContents()).toEqual([child, last]);
      await saveLists(false);
      verifyDraft(await draft(), false);

      await staff.reload();
      await nested.last().waitFor();
      expect(await nested.allTextContents()).toEqual([child, last]);
      await capture(staff, "reopened");
      await editor.focus();
      await keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
      await expectCaretAtEnd(nested.last(), "Last indented bullet after reload");
      await keyboard.press("Shift+Tab");
      expect(await nested.allTextContents()).toEqual([child]);
      expect(await editor.locator(":scope > ul > li").allTextContents()).toEqual([
        parent,
        child,
        last,
      ]);
      await saveLists(true);
      const edited = await draft();
      verifyDraft(edited, true);

      // Like the publish flow, reveal Ghost's toolbar after keyboard editing.
      await staff.mouse.move(900, 32, { steps: 8 });
      await staff.getByRole("button", { name: "Preview", exact: true }).click();
      const preview = staff.getByTestId("post-preview-modal");
      const frame = preview.frameLocator(`iframe[src*="/p/${edited.uuid}/"]`).first();
      const previewContent = frame.locator(".gh-content");
      await previewContent.locator("ul > li > ul > li").getByText(child, { exact: true }).waitFor();
      expect(await previewContent.locator(":scope > ul").evaluate((node) => node.outerHTML)).toBe(
        editedHtml.slice(fixture.html.length),
      );
      expect(
        await previewContent.evaluate(() =>
          new URL(location.href).searchParams.get("member_status"),
        ),
      ).toBe("free");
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
        expect((await response.text()).includes(child)).toBe(false);
      }

      await publish(staff, id);
      const published = await reader.goto(permalink);
      expect(published?.status(), "Published Source permalink").toBe(200);
      expect(
        (await published?.text())?.includes(editedHtml),
        "Source retains the revised lists",
      ).toBe(true);
      const source = reader.locator(".gh-content");
      for (const size of [desktop, mobile]) {
        await reader.setViewportSize(size);
        const nestedList = source.locator(":scope > ul > li > ul");
        const inner = nestedList.locator(":scope > li");
        expect(await inner.innerText()).toBe(child);
        expect(await inner.evaluate((item) => getComputedStyle(item).listStyleType)).toBe("circle");
        expect(await nestedList.evaluate((list) => getComputedStyle(list).marginTop)).toBe("8px");
        await capture(reader, "source");
      }

      const content = await reader.request.get(contentPath, { params: { key } });
      expect(content.status(), "Content API reads the published lists").toBe(200);
      const { posts } = await content.json();
      expect(posts).toHaveLength(1);
      expect(posts[0].id).toBe(id);
      // Direct writes also allow ordered lists at three levels. Source changes
      // the marker at each level without changing the stored numbering.
      function numbered(label: string, branch?: object) {
        return {
          ...list(
            item(label, 1),
            ...(branch ? [{ type: "listitem", value: 2, children: [branch] }] : []),
          ),
          listType: "number",
          tag: "ol",
        };
      }
      const ordered = numbered(parent, numbered(child, numbered(last)));
      const lexical = JSON.stringify({ root: { type: "root", children: [ordered] } });
      const { pages } = await checkedAdminJson<{ pages: { slug: string }[] }>(
        "Publish numbered lists",
        201,
        () =>
          staff.request.post(admin + "pages/", {
            data: { pages: [{ title: "Route numbers", lexical, status: "published" }] },
          }),
      );
      await reader.goto("/" + pages[0].slug + "/");
      for (const size of [desktop, mobile]) {
        await reader.setViewportSize(size);
        const markers = await source
          .locator("ol > li")
          .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).listStyleType));
        expect(markers).toEqual(["decimal", "lower-alpha", "lower-roman"]);
        await capture(reader, "ordered");
      }

      const observed = changed ? posts[0].html.replace(child, last) : posts[0].html;
      expect(observed, "Content API retains the indented item").toBe(editedHtml);
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
