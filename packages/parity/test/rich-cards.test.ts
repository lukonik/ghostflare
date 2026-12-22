import { chromium, type Browser, type Locator, type Page } from "playwright";
import { assert, expect, test } from "vitest";
import { createDraft, expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { admin, openPage, worker } from "../member-helpers";
import { clientRead, singlePostFixture } from "../publication";
import { publication } from "../target";

const visibility = {
  web: { nonMember: true, memberSegment: "status:free,status:-free" },
  email: { memberSegment: "status:free,status:-free" },
};
const code = {
  type: "codeblock",
  version: 1,
  code: "const ferry = 7;",
  language: "javascript",
  caption: "Terminal example",
};
const divider = { type: "horizontalrule", version: 1 };
const button = {
  type: "button",
  version: 1,
  visibility,
  buttonText: "Ferry schedule",
  buttonUrl: "https://example.test/old-schedule",
  alignment: "center",
};
const callout = {
  type: "callout",
  version: 1,
  visibility,
  calloutEmoji: "💡",
  calloutText: "Confirm <em>boarding</em> before leaving.",
  backgroundColor: "blue",
};
const captionText = "Terminal example for the harbor";
const editedCode = {
  ...code,
  code: "<span>Ferry & dock</span>\n<!-- tide -->",
  language: "html",
  caption:
    '<p><u><span class="underline" style="white-space: pre-wrap;">' +
    captionText +
    "</span></u></p>",
};
const editedButton = {
  ...button,
  buttonText: "Times & fares",
  buttonUrl: "https://example.test/schedule?route=harbor&day=summer",
  alignment: "left",
};
const emphasisHtml = '<i><em class="italic" style="white-space: pre-wrap;">boarding</em></i>';
const editedCallout = {
  ...callout,
  calloutText:
    '<p><span style="white-space: pre-wrap;">Confirm </span>' +
    emphasisHtml +
    '<span style="white-space: pre-wrap;"> before leaving. Check the tide.</span></p>',
  backgroundColor: "green",
};
const cardOrder = [code.type, divider.type, button.type, callout.type];
const postPath = "/" + fixture.slug + "/";
const viewport = { width: 1280, height: 800 };

// Web shapes from the pinned Koenig codeblock, horizontalrule, button and callout renderer tests.
const expectedHtml =
  fixture.html +
  '<figure class="kg-card kg-code-card"><pre><code class="language-html">' +
  "&lt;span&gt;Ferry &amp; dock&lt;/span&gt;\n&lt;!-- tide --&gt;</code></pre>" +
  "<figcaption>" +
  editedCode.caption +
  "</figcaption></figure><hr>" +
  '<div class="kg-card kg-button-card kg-align-left"><a href="https://example.test/schedule?route=harbor&amp;day=summer" class="kg-btn kg-btn-accent">Times &amp; fares</a></div>' +
  '<div class="kg-card kg-callout-card kg-callout-card-green"><div class="kg-callout-emoji">💡</div>' +
  '<div class="kg-callout-text">Confirm ' +
  emphasisHtml +
  " before leaving. Check the tide.</div></div>";

function readerLink(origin: string) {
  const url = new URL(editedButton.buttonUrl);
  url.searchParams.set("ref", new URL(origin).hostname);
  return url.href;
}

function readerHtml(origin: string) {
  return expectedHtml.replace(editedButton.buttonUrl.replace("&", "&amp;"), readerLink(origin));
}

function editorCards(page: Page) {
  const cards = page.getByTestId("editor-body").locator("[data-kg-card]");
  return {
    cards,
    code: cards.and(page.locator('[data-kg-card="codeblock"]')),
    divider: cards.and(page.locator('[data-kg-card="horizontalrule"]')),
    button: cards.and(page.locator('[data-kg-card="button"]')),
    callout: cards.and(page.locator('[data-kg-card="callout"]')),
  };
}

async function screenshot(page: Page, scene: string, fullPage = false) {
  await page.screenshot({
    path: `test-results/rich-cards/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
    fullPage,
  });
}

async function checkUnderlinedCaption(caption: Locator) {
  await expect
    .poll(() =>
      caption.evaluate(
        (element) =>
          Array.from(element.querySelectorAll("*")).find((node) =>
            getComputedStyle(node).textDecorationLine.includes("underline"),
          )?.textContent,
      ),
    )
    .toBe(captionText);
}

async function moveCaretToLineEnd(editable: Locator, label: string) {
  await editable.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
  await expectCaretAtEnd(editable, label);
}

async function editCards(page: Page) {
  const cards = editorCards(page);
  await cards.code.locator("pre").click();
  await cards.code.getByTestId("edit-code-card").click();
  const codeInput = cards.code.locator('.cm-content[contenteditable="true"]');
  await codeInput.press("ControlOrMeta+a");
  await page.keyboard.insertText(editedCode.code);
  await cards.code.getByTestId("code-card-language").fill(editedCode.language);
  await codeInput.press("Escape");
  const caption = cards.code.getByTestId("codeblock-caption").locator('[contenteditable="true"]');
  await caption.click();
  await moveCaretToLineEnd(caption, "Code caption");
  await page.keyboard.insertText(" for the harbor");
  await page.keyboard.press(process.platform === "darwin" ? "Shift+Meta+ArrowLeft" : "Shift+Home");
  // Wait for Koenig to process the browser's selectionchange before formatting.
  await page.locator("[data-kg-floating-toolbar]").waitFor();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(captionText);
  await page.keyboard.press("ControlOrMeta+u");
  await checkUnderlinedCaption(caption);

  await cards.divider.locator("hr").click();
  expect(await cards.divider.getAttribute("data-kg-card-editing")).toBe("false");

  await cards.button.click();
  await cards.button.getByTestId("edit-button-card").click();
  await cards.button.getByTestId("button-input-text").fill(editedButton.buttonText);
  await cards.button.getByTestId("button-input-url").fill(editedButton.buttonUrl);
  await cards.button.getByTestId("button-align-left").click();

  await cards.callout.click();
  await cards.callout.getByTestId("edit-callout-card").click();
  const calloutText = cards.callout.locator('[contenteditable="true"]');
  await moveCaretToLineEnd(calloutText, "Callout");
  await page.keyboard.insertText(" Check the tide.");
  const colors = cards.callout.getByTestId("callout-color-picker");
  await colors.getByTestId("color-options-button").click();
  await colors.getByRole("button", { name: "Green", exact: true }).click();

  const title = page.getByTestId("editor-title-input");
  await title.click();
  await title.press("ControlOrMeta+s");
}

async function checkReopenedCards(page: Page) {
  const cards = editorCards(page);
  const codeBlock = cards.code.locator("pre > code.language-html");
  await codeBlock.waitFor();
  expect(
    await cards.cards.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-kg-card"))),
  ).toEqual(cardOrder);
  expect(await codeBlock.textContent()).toBe(editedCode.code);
  const caption = cards.code.getByTestId("codeblock-caption").locator("[contenteditable]");
  expect((await caption.innerText()).trim()).toBe(captionText);
  await checkUnderlinedCaption(caption);
  expect(await caption.locator("p").evaluate((node) => getComputedStyle(node).fontSize)).toBe(
    "14px",
  );
  expect(await cards.divider.locator("hr").isVisible()).toBe(true);
  const buttonView = cards.button.getByTestId("button-card");
  const buttonBounds = await buttonView.getByTestId("button-card-btn").boundingBox();
  assert(buttonBounds, "Expected the reopened button");
  expect(buttonBounds.height).toBeCloseTo(41, 0);
  expect(await buttonView.getAttribute("class")).toContain("justify-start");
  expect(await buttonView.getByTestId("button-card-btn").innerText()).toBe(editedButton.buttonText);
  const calloutView = cards.callout.getByTestId("callout-bg-green");
  const calloutBounds = await calloutView.boundingBox();
  assert(
    calloutBounds && calloutBounds.y + calloutBounds.height <= viewport.height,
    "The last card fits in the desktop editor",
  );
  expect(await calloutView.getByTestId("emoji-picker-button").innerText()).toBe(
    callout.calloutEmoji,
  );
  expect((await calloutView.locator("[contenteditable]").innerText()).trim()).toBe(
    "Confirm boarding before leaving. Check the tide.",
  );
  expect(await calloutView.locator("em").innerText()).toBe("boarding");
  await screenshot(page, "admin");

  await cards.button.click();
  await cards.button.getByTestId("edit-button-card").click();
  expect(await cards.button.getByTestId("button-input-url").inputValue()).toBe(
    editedButton.buttonUrl,
  );
  await screenshot(page, "admin-button");
  await page.getByTestId("editor-title-input").click();
}

async function checkPublicCards(reader: Page, origin: string) {
  const response = await reader.goto(postPath);
  expect(response?.status()).toBe(200);
  expect(
    (await response!.text()).includes(readerHtml(origin)),
    "Source response has the card HTML",
  ).toBe(true);
  expect(await reader.locator('link[rel="canonical"]').getAttribute("href")).toBe(
    origin + postPath,
  );
  const article = reader.getByRole("article");
  expect(await article.getByRole("heading", { level: 1 }).innerText()).toBe(fixture.title);
  const body = article.locator(".gh-content");
  expect(
    await body
      .locator(":scope > *")
      .evaluateAll((nodes) => nodes.map((n) => n.className || n.tagName)),
  ).toEqual([
    "P",
    "kg-card kg-code-card",
    "HR",
    "kg-card kg-button-card kg-align-left",
    "kg-card kg-callout-card kg-callout-card-green",
  ]);
  const pre = body.locator("figure > pre > code.language-html");
  expect(await pre.textContent()).toBe(editedCode.code);
  expect(await pre.locator("*").count(), "Code samples render as text").toBe(0);
  expect(await body.locator("figure > figcaption").innerText()).toBe(captionText);
  expect(await body.locator("figcaption u").innerText()).toBe(captionText);
  expect(await body.locator(":scope > hr").isVisible()).toBe(true);
  const link = body.getByRole("link", { name: editedButton.buttonText });
  expect(await link.getAttribute("href")).toBe(readerLink(origin));
  const linkBounds = await link.boundingBox();
  const cardBounds = await body.locator(".kg-button-card").boundingBox();
  assert(linkBounds && cardBounds, "Button card and its link are visible");
  expect(linkBounds.x, "Button sits on the left edge of its card").toBeCloseTo(cardBounds.x);
  expect(await body.locator(".kg-callout-emoji").innerText()).toBe(callout.calloutEmoji);
  expect(await body.locator(".kg-callout-text em").innerText()).toBe("boarding");
  expect(await body.locator(".kg-callout-text").innerText()).toBe(
    "Confirm boarding before leaving. Check the tide.",
  );
  await reader.evaluate(() => document.fonts.ready.then(() => undefined));
  await screenshot(reader, "source", true);
}

test("Reopen, edit and publish a post with four rich cards", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : publication(undefined, 2397);
  const { origin } = target;
  let browser: Browser | undefined;
  try {
    if ("start" in target) target.start?.();
    browser = await chromium.launch({ channel: "chrome" });
    const page = await openPage(browser, origin);
    await page.setViewportSize(viewport);
    const id = await createDraft(page, origin);
    const apiPath = admin + "posts/" + id + "/?formats=lexical,html";
    const read = async () => {
      const response = await page.request.get(apiPath);
      expect(response.status()).toBe(200);
      return (await response.json()).posts[0];
    };
    await expect.poll(async () => (await read()).html, { timeout: 10_000 }).toBe(fixture.html);
    const initial = await read();
    const lexical = JSON.parse(initial.lexical);
    const [paragraph] = lexical.root.children;
    lexical.root.children.push(code, divider, button, callout);
    const seed = await page.request.put(apiPath, {
      data: { posts: [{ lexical: JSON.stringify(lexical), updated_at: initial.updated_at }] },
    });
    expect(seed.status()).toBe(200);
    expect(JSON.parse((await read()).lexical).root.children).toStrictEqual(lexical.root.children);

    await page.reload();
    const cards = editorCards(page);
    await cards.callout.getByTestId("callout-bg-blue").waitFor();
    expect(await cards.code.locator("pre > code.language-javascript").textContent()).toBe(
      code.code,
    );
    await editCards(page);
    await expect.poll(async () => (await read()).html, { timeout: 12_000 }).toBe(expectedHtml);
    const draft = await read();
    expect(draft).toMatchObject({ id, status: "draft", slug: fixture.slug, title: fixture.title });
    const savedLexical = JSON.parse(draft.lexical);
    expect(savedLexical.root.children).toStrictEqual([
      paragraph,
      editedCode,
      divider,
      editedButton,
      editedCallout,
    ]);

    await page.reload();
    await checkReopenedCards(page);
    const publishedAt = await publish(page, id);
    const published = await read();
    expect(published).toMatchObject({
      id,
      status: "published",
      visibility: "public",
      published_at: publishedAt,
      html: expectedHtml,
    });
    expect(JSON.parse(published.lexical)).toStrictEqual(savedLexical);
    await singlePostFixture(page.request, origin);

    const reader = await openPage(browser, origin);
    await reader.setViewportSize(viewport);
    const home = await reader.goto("/");
    const key = (await home!.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Missing public Content API key");
    await checkPublicCards(reader, origin);
    const mobile = await openPage(browser, origin);
    await mobile.setViewportSize({ width: 390, height: 844 });
    await checkPublicCards(mobile, origin);

    const url = new URL("/ghost/api/content/posts/slug" + postPath, origin);
    url.searchParams.set("key", key);
    const response = await fetch(url, { redirect: "manual" }).catch(() => {
      throw new Error("Could not read the rich cards from the Content API");
    });
    expect(response.status).toBe(200);
    const { posts } = await response.json();
    expect(posts).toMatchObject([
      { id, title: fixture.title, url: origin + postPath, access: true },
    ]);
    const html = posts[0].html as string;
    const comparison =
      import.meta.env.MODE === "changed" ? html.replace(captionText, code.caption) : html;
    expect(comparison, "Content API HTML preserves the edited code caption and other cards").toBe(
      readerHtml(origin),
    );
    await clientRead(origin, key, id, fixture.slug, readerHtml(origin));
  } finally {
    try {
      await browser?.close();
    } finally {
      await target.stop?.();
    }
  }
});
