import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(new URL("./.local/browser-check/package.json", import.meta.url))(
  "playwright-core",
);
const origin = "http://127.0.0.1:2369";
const title = "Harbor notes";
const slug = "harbor-notes";
const body = "The morning ferry leaves at seven.";
const adminPosts = "/ghost/api/admin/posts/";
const project = "ghostflare-trace-" + randomUUID();

// Keep the Phase 0 image, health check, isolated SMTP and SQLite configuration.
// Only this run's project gets an owner, a writeable volume and a port on 2369.
function compose(...args) {
  execFileSync("docker", ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args], {
    cwd: fileURLToPath(new URL(".", import.meta.url)),
    input: `services:
  ghost:
    ports: !override ["127.0.0.1:2369:2368"]
    environment:
      url: ${origin}
`,
    stdio: ["pipe", "inherit", "inherit"],
  });
}

function check(response, status, label) {
  assert.equal(response.status(), status, label);
  console.log(`${status} ${label}`);
}

async function trace(browser) {
  const staff = await browser.newPage();
  const reader = await browser.newPage(); // Separate browser context, no staff cookies.
  for (const page of [staff, reader]) {
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
  }
  const write = (method, path) =>
    staff.waitForResponse(
      (res) => res.request().method() === method && new URL(res.url()).pathname === path,
    );

  check(await staff.goto(origin + "/ghost/"), 200, "GET Admin");
  await staff.getByLabel("Site title").fill("Ferry journal");
  await staff.getByLabel("Full name").fill("Test Editor");
  await staff.getByLabel("Email address").fill("editor@example.test");
  await staff.getByLabel("Password", { exact: true }).fill(randomUUID());
  const [setup, login] = await Promise.all([
    write("POST", "/ghost/api/admin/authentication/setup/"),
    write("POST", "/ghost/api/admin/session/"),
    staff.getByRole("button", { name: /Create account/ }).click(),
  ]);
  check(setup, 201, "POST setup");
  check(login, 201, "POST session");
  await staff.waitForURL(/#\/setup\/onboarding/);
  await staff.goto(origin + "/ghost/#/editor/post/");
  const [created] = await Promise.all([
    write("POST", adminPosts),
    (async () => {
      await staff.getByTestId("editor-title-input").fill(title);
      const editor = staff.getByTestId("editor-body").getByRole("textbox").first();
      await editor.click();
      await staff.keyboard.type(body);
    })(),
  ]);
  check(created, 201, "POST draft");
  const [draft] = (await created.json()).posts;
  assert.equal(draft.status, "draft");
  assert.equal(draft.slug, slug);
  const item = adminPosts + draft.id + "/";
  const url = origin + "/" + slug + "/";
  const home = await reader.request.get(origin);
  const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
  assert.ok(key, "Expected Portal key on Source homepage");
  const content = () =>
    reader.request.get(origin + "/ghost/api/content/posts/slug/" + slug + "/", {
      params: { key },
      maxRedirects: 0,
    });
  check(await reader.request.get(origin + item), 403, "GET Admin post without session");
  check(await reader.request.get(url, { maxRedirects: 0 }), 404, "GET draft permalink");
  check(await content(), 404, "GET draft by slug with Content API key");

  // Typing hides the editor toolbar until the pointer moves again.
  await staff.mouse.move(900, 32, { steps: 8 });
  await staff.getByRole("button", { name: "Publish", exact: true }).click();
  await staff.getByTestId("publish-continue").click();
  const confirm = staff.getByTestId("publish-confirm");
  assert.match(await confirm.innerText(), /Publish post, right now/);
  const [saved] = await Promise.all([
    staff.waitForResponse(
      (res) =>
        res.request().method() === "PUT" &&
        new URL(res.url()).pathname === item &&
        res.request().postDataJSON().posts[0].status === "published",
    ),
    confirm.click(),
  ]);
  check(saved, 200, "PUT publish");
  const [sent] = saved.request().postDataJSON().posts;
  assert.equal(sent.status, "published");
  assert.ok(sent.updated_at);
  const [published] = (await saved.json()).posts;
  assert.equal(published.id, draft.id);
  assert.equal(published.status, "published");
  assert.ok(published.published_at);
  assert.equal(await saved.headerValue("x-cache-invalidate"), "/*");
  console.log("Publish invalidation header /*");
  await staff.waitForURL(/#\/posts\/?$/);
  await staff
    .getByRole("dialog")
    .filter({ hasText: /published/ })
    .waitFor();
  console.log("Admin returned to Posts and showed publication confirmation");

  const read = await staff.request.get(origin + item + "?formats=lexical&include=email,newsletter");
  check(read, 200, "GET saved Admin post");
  const [stored] = (await read.json()).posts;
  assert.equal(stored.status, "published");
  assert.equal(stored.email, null);
  assert.equal(stored.published_at, published.published_at);
  assert.ok(
    JSON.parse(stored.lexical).root.children.some((p) => p.children?.some((c) => c.text === body)),
  );
  const result = await content();
  check(result, 200, "GET published post by slug with Content API key");
  const [post] = (await result.json()).posts;
  assert.equal(post.id, draft.id);
  assert.equal(post.visibility, "public");
  assert.equal(post.title, title);
  assert.equal(post.url, url);
  assert.match(published.published_at, /Z$/);
  assert.match(post.published_at, /\+00:00$/);
  assert.ok(Number.isFinite(Date.parse(post.published_at)));
  assert.equal(Date.parse(post.published_at), Date.parse(published.published_at));
  console.log("Same publication instant, Admin uses Z and Content uses +00:00");
  assert.ok(!("lexical" in post));
  assert.ok(post.html.includes(body));
  const page = await reader.goto(url);
  check(page, 200, "GET published permalink in reader browser");
  const html = await page.text();
  assert.ok(html.includes(post.html));
  assert.ok(html.includes('src="/assets/built/source.js?'));
  assert.equal(await reader.locator("link[rel=canonical]").getAttribute("href"), url);
  assert.equal(await reader.locator("article h1").innerText(), title);
  assert.equal(await reader.locator("article .gh-content").innerText(), body);
  console.log("Source heading, body and canonical URL agree with the Content API");

  compose("restart", "ghost");
  compose("up", "-d", "--wait");
  const afterRestart = await content();
  check(afterRestart, 200, "GET published post after Ghost restart");
  const [reloaded] = (await afterRestart.json()).posts;
  assert.equal(reloaded.id, draft.id);
  assert.equal(reloaded.published_at, post.published_at);
  assert.equal(reloaded.html, post.html);
}

console.log("Temporary Compose project", project);
try {
  compose("up", "-d", "--wait");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await trace(browser);
  } finally {
    await browser.close();
  }
} finally {
  compose("down", "--volumes");
}
