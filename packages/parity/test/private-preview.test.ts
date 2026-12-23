import { randomUUID } from "node:crypto";
import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import { inviteEditor, json, settings, setupDiscussion } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { securePublication } from "../secure-publication";

const changed = import.meta.env.MODE === "changed";
const draftText = "The unscheduled ferry boards at the north dock.";
const draftTitle = "Unpublished departure";

function observe(page: Page) {
  const attempts: Request[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/private/") {
      attempts.push(request);
    }
  });
  return attempts;
}

async function login(attempts: Request[], count: number, origin: string, code: string) {
  await expect
    .poll(() => attempts.length, {
      timeout: 5000,
      message: "One frontend login on private Admin load",
    })
    .toBe(count);
  const request = attempts[count - 1];
  expect(request.url()).toBe(origin + "/private/?r=%2F");
  expect(request.headers()["content-type"]).toContain("application/x-www-form-urlencoded");
  const submitted = new URLSearchParams(request.postData() ?? "");
  expect([...submitted.keys()]).toEqual(["password"]);
  if (changed) submitted.set("password", "altered");
  expect(submitted.get("password") === code, "Login uses the current access code").toBe(true);
  // A manual redirect is opaque in the browser. Confirm the grant with a real page read.
  await expect
    .poll(
      async () =>
        (await request.frame().page().context().cookies(origin)).some(
          (cookie) =>
            cookie.name === "ghost-private" &&
            cookie.secure &&
            cookie.httpOnly &&
            cookie.sameSite === "None",
        ),
      { message: "Browser retained the private publication grant" },
    )
    .toBe(true);
}

async function posts(page: Page) {
  await page.getByText(draftTitle, { exact: true }).first().waitFor();
}

async function assertGate(page: Page, path = "/") {
  await page.goto(path);
  expect(new URL(page.url()).pathname).toBe("/private/");
  const html = await page.content();
  expect(html.includes(fixture.title) || html.includes(draftText)).toBe(false);
}

test("Staff sign in to the private frontend once per Admin load for site and post previews", async () => {
  await using site = await securePublication(2496);
  const { origin, viewer, mailUrl } = site;
  const owner = await viewer();
  const password = randomUUID();
  const setup = await owner.request.post(admin + "authentication/setup/", {
    data: {
      setup: [{ email: fixture.email, name: fixture.name, password, blogTitle: fixture.site }],
    },
  });
  expect(setup.status(), "Set up the secure publication").toBe(201);
  await setupDiscussion(owner, origin, password);
  const created = await owner.request.post(admin + "posts/?source=html", {
    data: { posts: [{ title: draftTitle, html: `<p>${draftText}</p>`, status: "draft" }] },
  });
  const [draft] = (await json(created, 201, "Create a draft")).posts;
  const attempts = observe(owner);
  await owner.goto("/ghost/#/posts");
  await posts(owner);
  expect(attempts.length).toBe(0);
  const code = randomUUID();
  const save = await owner.request.put(settings, {
    data: {
      settings: [
        { key: "is_private", value: true },
        { key: "password", value: code },
      ],
    },
  });
  expect(save.status()).toBe(200);
  await owner.reload();
  await posts(owner);
  await login(attempts, 1, origin, code);
  // The Worker currently opens a new tab. Ghost shows the site in a frame.
  const view = owner.getByText("View site", { exact: true });
  const article = worker
    ? await Promise.all([owner.context().waitForEvent("page"), view.click()]).then(([page]) => page)
    : await owner.context().newPage();
  if (!worker) {
    await view.click();
    await owner
      .frameLocator('iframe[title="Site preview"]')
      .getByText(fixture.title, { exact: true })
      .first()
      .waitFor();
    await article.goto("/");
  }
  await article.waitForURL(origin + "/");
  expect(new URL(article.url()).pathname).toBe("/");
  await article.getByText(fixture.title, { exact: true }).first().waitFor();
  await assertGate(await viewer());
  await owner.goto("/ghost/#/editor/post/" + draft.id + "/");
  await owner.getByTestId("editor-body").getByText(draftText, { exact: true }).waitFor();
  await owner.getByRole("button", { name: "Preview", exact: true }).click();
  const previewPath = "/p/" + draft.uuid + "/";
  await assertGate(await viewer(), previewPath);
  const preview = owner.frameLocator(`iframe[src*="${previewPath}"]`).first();
  await preview.locator(".gh-content p").filter({ hasText: draftText }).first().waitFor();
  expect(attempts.length).toBe(1);

  const editor = await viewer();
  await inviteEditor(owner.request, editor, origin, mailUrl);
  const editorAttempts = observe(editor);
  await editor.goto("/ghost/#/posts");
  await posts(editor);
  await login(editorAttempts, 1, origin, code);
  expect((await editor.request.post(settings + "access_code/regenerate/")).status()).toBe(403);
  expect(
    (
      await editor.request.put(settings, {
        data: { settings: [{ key: "is_private", value: false }] },
      })
    ).status(),
  ).toBe(403);
  const editorSite = await editor.context().newPage();
  await editorSite.goto("/");
  await editorSite.getByText(fixture.title, { exact: true }).first().waitFor();
  const rotation = await json(
    await owner.request.post(settings + "access_code/regenerate/"),
    200,
    "Rotate access code",
  );
  const next = rotation.settings.find((row: { key: string }) => row.key === "password").value;
  expect(typeof next === "string" && next !== code).toBe(true);
  await assertGate(article);
  await assertGate(editorSite);
  await owner.goto("/ghost/#/posts");
  await posts(owner);
  expect(attempts.length).toBe(1);
  await owner.route("**/private/**", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await owner.reload();
  await posts(owner);
  await expect.poll(() => attempts.length).toBe(2);
  await assertGate(article);
  await owner.goto("/ghost/#/editor/post/" + draft.id + "/");
  await owner.getByTestId("editor-title-input").waitFor();
  await owner.getByRole("button", { name: "Preview", exact: true }).click();
  await preview.locator('input[name="password"]').first().waitFor({ state: "attached" });
  expect((await preview.locator("body").innerText()).includes(draftText)).toBe(false);
  expect(attempts.length, "A failed sign-in is not retried during navigation").toBe(2);
  await owner.goto("/ghost/#/posts");
  await posts(owner);
  await owner.unroute("**/private/**");
  await owner.reload();
  await posts(owner);
  await login(attempts, 3, origin, next);
  await article.goto("/");
  await article.getByText(fixture.title, { exact: true }).first().waitFor();
  await assertGate(await viewer());

  // A private setting with no usable code must never trigger a blank login.
  const cleared = await owner.request.put(settings, {
    data: { settings: [{ key: "password", value: "" }] },
  });
  const rows = (await json(cleared, 200, "Clear the code on a disposable site")).settings;
  expect(rows.find((row: { key: string }) => row.key === "is_private")?.value).toBe(true);
  await owner.reload();
  await posts(owner);
  await assertGate(article);
  expect(attempts.length).toBe(3);
});
