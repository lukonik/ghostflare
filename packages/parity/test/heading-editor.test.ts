import { chromium, type Browser, type Locator, type Page } from "playwright";
import { expect, test } from "vitest";
import { createDraft, expectCaretAtEnd, publish } from "../browser";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const desktop = { width: 1280, height: 800 };
const headingText = "The morning ferry leaves at seven.";
const headingId = "the-morning-ferry-leaves-at-seven";
const revised = headingText + " Bring a ticket.";
const revisedId = headingId + "-bring-a-ticket";
const revisedHtml = `<h2 id="${revisedId}">${revised}</h2>`;
const permalink = `/${fixture.slug}/`;
const sourceHeadingStyle = {
  fontSize: "27.2px",
  fontWeight: "700",
  lineHeight: "32.64px",
  letterSpacing: "-0.544px",
};

async function viewer(browser: Browser, origin: string) {
  const page = await browser.newPage({
    baseURL: origin,
    viewport: desktop,
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(10000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  return page;
}

async function capture(page: Page, scene: string) {
  if (changed) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: `test-results/heading-editor/${worker ? "worker" : "ghost"}-${scene}-${page.viewportSize()?.width}.png`,
    animations: "disabled",
  });
}

async function typography(heading: Locator) {
  return heading.evaluate(async (element) => {
    await document.fonts.ready;
    const style = getComputedStyle(element);
    const range = new Range();
    // The comparison fixture is a plain H2. Group each word by its rendered line.
    const text = element.firstChild!;
    const lines = new Map<number, string[]>();
    for (const match of (text.textContent ?? "").matchAll(/\S+/g)) {
      range.setStart(text, match.index!);
      range.setEnd(text, match.index! + match[0].length);
      const top = range.getBoundingClientRect().top;
      const line = lines.get(top) ?? [];
      line.push(match[0]);
      lines.set(top, line);
    }
    return {
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing,
      lines: Array.from(lines.values(), (line) => line.join(" ")),
    };
  });
}

test("Type, save, reopen and publish a Koenig heading with its generated anchor", async () => {
  const target = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2637);
  try {
    if ("start" in target) target.start();
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const staff = await viewer(browser, target.origin);
      const id = await createDraft(staff, target.origin);
      const adminPath = `/ghost/api/admin/posts/${id}/`;
      async function draft() {
        const read = await staff.request.get(adminPath + "?formats=lexical,html");
        expect(read.status(), "Owner reads saved draft").toBe(200);
        return (await read.json()).posts[0];
      }

      await expect.poll(async () => (await draft()).html, { timeout: 12000 }).toBe(fixture.html);
      await staff.goto(`/ghost/#/editor/post/${id}/`);
      const editor = staff.getByTestId("editor-body").getByRole("textbox").first();
      const paragraph = editor.getByText(headingText, { exact: true });
      await paragraph.click();
      const heading = editor.getByRole("heading", { level: 2 });
      const [saved] = await Promise.all([
        staff.waitForResponse((response) => {
          if (
            new URL(response.url()).pathname !== adminPath ||
            response.request().method() !== "PUT"
          )
            return false;
          const lexical = response.request().postDataJSON()?.posts?.[0]?.lexical;
          return lexical && JSON.parse(lexical).root.children[0]?.type === "extended-heading";
        }),
        (async () => {
          await staff.keyboard.press("Control+Alt+2");
          await heading.waitFor();
          await staff.keyboard.press("ControlOrMeta+s");
        })(),
      ]);
      expect(saved.status(), "Owner saves keyboard-created extended H2").toBe(200);
      const savedDraft = await draft();
      expect(savedDraft.html).toBe(`<h2 id="${headingId}">${headingText}</h2>`);
      expect(JSON.parse(savedDraft.lexical).root.children).toMatchObject([
        { type: "extended-heading", tag: "h2", children: [{ text: headingText }] },
      ]);

      await staff.reload();
      await heading.getByText(headingText, { exact: true }).waitFor();
      await capture(staff, "reopened");
      await heading.click();
      await staff.keyboard.press(process.platform === "darwin" ? "Control+e" : "End");
      await expectCaretAtEnd(heading, "Reopened heading");
      await staff.keyboard.insertText(" Bring a ticket.");
      await staff.keyboard.press("ControlOrMeta+s");
      await expect.poll(async () => (await draft()).html, { timeout: 12000 }).toBe(revisedHtml);
      const edited = await draft();
      expect(edited.status).toBe("draft");
      expect(JSON.parse(edited.lexical).root.children).toMatchObject([
        { type: "extended-heading", tag: "h2", children: [{ text: revised }] },
      ]);

      await staff.mouse.move(890, 32);
      await staff.getByRole("button", { name: "Preview", exact: true }).click();
      const preview = staff.getByTestId("post-preview-modal");
      const frame = preview.frameLocator(`iframe[src*="/p/${edited.uuid}/"]`).first();
      const previewHeading = frame.locator(".gh-content").getByRole("heading", {
        name: revised,
        exact: true,
        level: 2,
      });
      await previewHeading.waitFor();
      expect(await previewHeading.getAttribute("id")).toBe(revisedId);
      const previewAudience = await previewHeading.evaluate(() =>
        new URL(location.href).searchParams.get("member_status"),
      );
      expect(previewAudience, "Preview renders the same free-member audience").toBe("free");
      const previewStyle = await typography(previewHeading);
      await capture(staff, "preview");
      await staff.keyboard.press("Escape");
      await preview.waitFor({ state: "hidden" });

      const reader = await viewer(browser, target.origin);
      const home = await reader.goto("/");
      const key = (await home?.text())?.match(/data-key="([a-f0-9]+)"/)?.[1];
      if (!key) throw new Error("Expected a Content API key on the fixture homepage");
      const contentPath = `/ghost/api/content/posts/slug${permalink}`;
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
      expect((await published?.text())?.includes(revisedHtml)).toBe(true);
      const source = reader.locator(".gh-content").getByRole("heading", {
        name: revised,
        exact: true,
        level: 2,
      });
      await source.waitFor();
      expect(await source.getAttribute("id")).toBe(revisedId);
      const desktopStyle = await typography(source);
      await capture(reader, "source");
      await reader.setViewportSize({ width: 390, height: 844 });
      const mobileStyle = await typography(source);
      await capture(reader, "source");
      const singleLine = { ...sourceHeadingStyle, lines: [revised] };
      expect(
        { preview: previewStyle, desktop: desktopStyle, mobile: mobileStyle },
        "Source heading typography and line wrapping",
      ).toEqual({
        preview: singleLine,
        desktop: singleLine,
        mobile: {
          ...sourceHeadingStyle,
          lines: ["The morning ferry leaves", "at seven. Bring a ticket."],
        },
      });

      const content = await reader.request.get(contentPath, { params: { key } });
      expect(content.status(), "Content API reads the published heading").toBe(200);
      const { posts } = await content.json();
      expect(posts).toHaveLength(1);
      expect(posts[0].id).toBe(id);
      const observed = changed ? posts[0].html.replace(revisedId, headingId) : posts[0].html;
      expect(observed, "Content API retains the revised heading anchor").toBe(revisedHtml);
    } finally {
      await browser.close();
    }
  } finally {
    await target.stop();
  }
});
