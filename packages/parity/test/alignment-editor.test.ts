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
const paragraph = "Bring a ticket";
const heading = "Boarding instructions";
const revision = " for tonight";
const quote = "Meet at the pier";
const item = "Check the timetable";
const pasteHtml =
  `<p style="text-align: center"><strong>${paragraph}</strong></p>` +
  `<h2 style="text-align: right">${heading}</h2>` +
  `<blockquote style="text-align: justify"><em>${quote}</em></blockquote>` +
  `<ul style="text-align: center"><li style="text-align: right">${item}</li></ul>`;

function headingId(edited: boolean) {
  return edited ? "boarding-instructions-for-tonight" : "boarding-instructions";
}

function articleHtml(edited: boolean) {
  return (
    fixture.html +
    `<p><strong>${paragraph}</strong></p>` +
    `<h2 id="${headingId(edited)}">${heading}${edited ? revision : ""}</h2>` +
    `<blockquote><em>${quote}</em></blockquote><ul><li>${item}</li></ul>`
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
    path: `test-results/alignment-editor/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function unalignedBlocks(container: Locator, edited: boolean) {
  const blocks = container.locator(":scope > :is(p, h2, blockquote, ul), :scope > ul > li");
  await container.getByText(item, { exact: true }).waitFor();
  const observed = await blocks.evaluateAll((elements) =>
    elements.map((element) => ({
      tag: element.localName,
      text: element.textContent,
      inlineAlignment: (element as HTMLElement).style.textAlign,
      computedAlignment: getComputedStyle(element).textAlign,
    })),
  );
  expect(
    observed.map(({ tag, text }) => [tag, text]),
    "Editable or rendered block order",
  ).toEqual([
    ["p", fixture.body],
    ["p", paragraph],
    ["h2", heading + (edited ? revision : "")],
    ["blockquote", quote],
    ["ul", item],
    ["li", item],
  ]);
  for (const { tag, inlineAlignment, computedAlignment } of observed) {
    expect(inlineAlignment, `${tag} has no inline alignment`).toBe("");
    expect(computedAlignment, `${tag} uses its default left alignment`).toMatch(/^(left|start)$/);
  }
}

async function quoteGeometry(container: Locator) {
  const geometry = await container.locator(":scope > blockquote").evaluate(async (quote) => {
    await document.fonts.ready;
    const style = getComputedStyle(quote);
    const box = quote.getBoundingClientRect();
    return {
      paragraphGap: getComputedStyle(quote.parentElement!.querySelector("p + p")!).marginTop,
      borderWidth: style.borderLeftWidth,
      borderStyle: style.borderLeftStyle,
      borderColor: style.borderLeftColor,
      padding: style.paddingLeft,
      gapAbove: box.top - quote.previousElementSibling!.getBoundingClientRect().bottom,
      gapBelow: quote.nextElementSibling!.getBoundingClientRect().top - box.bottom,
    };
  });
  expect(geometry, "Source sets the quote border, inset and gaps between blocks").toEqual({
    paragraphGap: "28px",
    borderWidth: "4px",
    borderStyle: "solid",
    borderColor: "rgb(255, 26, 117)",
    padding: "20px",
    gapAbove: 48,
    gapBelow: 48,
  });
}

function verifyDraft(post: AdminPost, edited: boolean) {
  expect(post.status).toBe("draft");
  expect(post.html, "Admin HTML preserves the marks and renders without explicit alignment").toBe(
    articleHtml(edited),
  );
  const blocks = JSON.parse(post.lexical ?? "").root.children;
  expect(blocks, "Saved Koenig blocks retain their text and remove pasted alignment").toMatchObject(
    [
      { type: "paragraph", format: "", children: [{ text: fixture.body }] },
      { type: "paragraph", format: "", children: [{ text: paragraph, format: 1 }] },
      {
        type: "extended-heading",
        tag: "h2",
        format: "",
        children: [{ text: heading + (edited ? revision : "") }],
      },
      { type: "extended-quote", format: "", children: [{ text: quote, format: 2 }] },
      {
        type: "list",
        listType: "bullet",
        format: "",
        children: [{ type: "listitem", format: "", children: [{ text: item }] }],
      },
    ],
  );
}

test("Paste aligned blocks into Koenig, then save, reopen, edit and publish them without alignment", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2704);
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
          const blocks = JSON.parse(lexical).root.children;
          return (
            blocks[2]?.children?.[0]?.text === heading + (edited ? revision : "") &&
            blocks[3]?.children?.[0]?.text === quote
          );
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
          // Mirror Koenig's HTML clipboard fixture through the editor's paste event.
          await editor.evaluate((element, html) => {
            const clipboardData = new DataTransfer();
            clipboardData.setData("text/html", html);
            element.dispatchEvent(
              new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
            );
          }, pasteHtml);
          await unalignedBlocks(editor, false);
          await staff.keyboard.press("ControlOrMeta+s");
        })(),
      ]);
      expect(pasted.status(), "Save a Koenig draft after pasting aligned blocks").toBe(200);
      verifyDraft(await draft(), false);

      await staff.reload();
      await unalignedBlocks(editor, false);
      await capture(staff, "reopened");
      const reopenedHeading = editor.getByRole("heading", { name: heading, level: 2 });
      await reopenedHeading.click();
      await staff.keyboard.press(process.platform === "darwin" ? "Control+e" : "End");
      await expectCaretAtEnd(reopenedHeading, "Reopened heading");
      const [editedSave] = await Promise.all([
        savedBody(true),
        (async () => {
          await staff.keyboard.insertText(revision);
          await staff.keyboard.press("ControlOrMeta+s");
        })(),
      ]);
      expect(editedSave.status(), "Save the revised heading after reopening").toBe(200);
      const edited = await draft();
      verifyDraft(edited, true);

      await staff.mouse.move(900, 32, { steps: 8 });
      await staff.getByRole("button", { name: "Preview", exact: true }).click();
      const preview = staff.getByTestId("post-preview-modal");
      const frame = preview.frameLocator(`iframe[src*="/p/${edited.uuid}/"]`).first();
      const previewContent = frame.locator(".gh-content");
      await unalignedBlocks(previewContent, true);
      await quoteGeometry(previewContent);
      expect(await previewContent.locator("h2").getAttribute("id")).toBe(headingId(true));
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
        expect((await response.text()).includes(quote)).toBe(false);
      }

      await publish(staff, id);
      const published = await reader.goto(permalink);
      expect(published?.status(), "Published Source permalink").toBe(200);
      expect((await published?.text())?.includes(articleHtml(true)), "Published Source HTML").toBe(
        true,
      );
      const source = reader.locator(".gh-content");
      await unalignedBlocks(source, true);
      await quoteGeometry(source);
      await capture(reader, "source");
      await reader.setViewportSize(mobile);
      await unalignedBlocks(source, true);
      await quoteGeometry(source);
      await capture(reader, "source");

      const result = await reader.request.get(contentPath, { params: { key } });
      expect(result.status(), "Content API reads the published post").toBe(200);
      const { posts } = await result.json();
      expect(posts).toHaveLength(1);
      expect(posts[0].id).toBe(id);
      const observed = changed
        ? posts[0].html.replace("<blockquote>", '<blockquote style="text-align: justify">')
        : posts[0].html;
      expect(observed, "Content API keeps block alignment out of the published HTML").toBe(
        articleHtml(true),
      );
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
});
