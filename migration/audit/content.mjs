// Phase 8 observations and verified remediation checks. Use fresh local publications and print no URLs, keys or bodies.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { content } from "../../packages/database/test/content.ts";
import { fixture } from "../../packages/parity/fixture.ts";
import { activeOffer, seedActiveOffer } from "../../packages/parity/offer-fixture.ts";
import { disposableGhost } from "../../packages/parity/target.ts";
import { workerPublication } from "../../packages/parity/worker-target.ts";
import { compareArchive } from "./theme.mjs";

const { request } = createRequire(new URL("../../packages/parity/package.json", import.meta.url))(
  "playwright",
);

const absentOfferPath = "offers/000000000000000000000001";
const activeOfferPath = "offers/" + activeOffer.id;
const paths = [
  "posts",
  "pages",
  "authors",
  "tags",
  "settings",
  "tiers",
  "newsletters",
  "recommendations",
  absentOfferPath,
  activeOfferPath,
  "search-index/posts",
  "search-index/authors",
  "search-index/tags",
];

async function editorial(origin, key, password, liquid) {
  const staff = await request.newContext({
    baseURL: origin + "/ghost/api/admin/",
    extraHTTPHeaders: { Origin: origin },
    maxRedirects: 0,
  });
  try {
    const login = await staff.post("session/", { data: { username: fixture.email, password } });
    assert.equal(login.status(), 201, "Owner sign-in");
    const results = {};
    for (const path of ["posts", "pages"]) {
      results["Admin " + path + " limit=101"] = (await staff.get(path + "/?limit=101")).status();
    }
    const pages = await fetch(origin + "/ghost/api/content/pages/?limit=101&key=" + key, {
      redirect: "manual",
    });
    results["Content pages limit=101"] = pages.status;
    await pages.body?.cancel();

    for (const type of ["paragraph", "extended-heading"]) {
      const doc = JSON.parse(content(fixture.body).lexical);
      if (type === "extended-heading") Object.assign(doc.root.children[0], { type, tag: "h2" });
      const data = { posts: [{ title: type, status: "draft", lexical: JSON.stringify(doc) }] };
      const saved = await staff.post("posts/", { data });
      results[type + " create"] = saved.status();
      if (saved.status() === 201) {
        const {
          posts: [row],
        } = await saved.json();
        const read = await staff.get("posts/" + row.id + "/?formats=lexical,html");
        assert.equal(read.status(), 200);
        const {
          posts: [copy],
        } = await read.json();
        assert.deepEqual(JSON.parse(copy.lexical), doc);
        assert.equal(
          copy.html,
          type === "paragraph"
            ? fixture.html
            : '<h2 id="the-morning-ferry-leaves-at-seven">' + fixture.body + "</h2>",
        );
      }
    }
    assert.equal(results["paragraph create"], 201, "Draft control");
    Object.assign(results, await compareArchive(staff, origin, liquid));
    // Compare a normal Owner setting with the readback in the same disposable publication.
    const edit = await staff.put("settings/", {
      data: {
        settings: [
          { key: "password", value: randomUUID() },
          { key: "is_private", value: true },
        ],
      },
    });
    results["Privacy update"] = edit.status();
    const settings = await staff.get("settings/");
    assert.equal(settings.status(), 200);
    const flag = (await settings.json()).settings.find((s) => s.key === "is_private");
    results["Privacy enabled on reread"] = flag ? String(flag.value) === "true" : "absent";
    return results;
  } finally {
    await staff.dispose();
  }
}

async function observe(site, liquid) {
  try {
    site.start?.();
    const { origin } = site;
    const { site: blogTitle, name, email } = fixture;
    const password = randomUUID();
    const setup = await fetch(origin + "/ghost/api/admin/authentication/setup/", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ setup: [{ blogTitle, name, email, password }] }),
    });
    assert.equal(setup.status, 201, "Owner setup");
    const home = await (await fetch(origin + "/", { redirect: "error" })).text();
    const key = home.match(/data-key="([a-f0-9]+)"/)?.[1];
    assert.ok(key, "Missing fixture Content key");
    await seedActiveOffer(site);
    const results = {};
    for (const path of paths) {
      const url = new URL("/ghost/api/content/" + path + "/", origin);
      url.searchParams.set("key", key);
      const cells = [];
      for (const method of ["GET", "HEAD", "OPTIONS"]) {
        const headers = { Origin: "https://reader.example.test" };
        if (method === "OPTIONS") headers["Access-Control-Request-Method"] = "GET";
        const res = await fetch(url, { headers, method, redirect: "manual" });
        const cors = res.headers.get("access-control-allow-origin");
        const body = await res.text();
        if (method === "HEAD") assert.equal(body.length, 0);
        if (method === "GET" && path === "posts") {
          assert.equal(res.status, 200, "Keyed posts control");
          assert.ok(Array.isArray(JSON.parse(body).posts));
        }
        if (method === "GET" && path === activeOfferPath && res.status === 200) {
          assert.deepEqual(JSON.parse(body), { offers: [activeOffer] }, "Public offer and tier");
        }
        cells.push(res.status + (cors === "*" ? "*" : cors ? " other" : ""));
      }
      results[path] = cells.join(" ");
    }
    return { ...results, ...(await editorial(origin, key, password, liquid)) };
  } finally {
    await site.stop();
  }
}

const ghost = await observe(disposableGhost(2594), false);
const worker = await observe(await workerPublication(), true);
console.log("Content GET HEAD OPTIONS (* means wildcard Origin), then editorial observations");
console.table(
  Object.keys(ghost).map((path) => ({ path, Ghost: ghost[path], Worker: worker[path] })),
);
// Check both the baseline and the Worker for each resolved obligation.
const observed = { ...worker };
if (process.argv.includes("--changed")) observed.posts = "404";
assert.equal(observed.posts, ghost.posts, "Keyed post protocol differs");

if (process.argv.includes("--changed-privacy")) observed["Privacy enabled on reread"] = "absent";
if (process.argv.includes("--changed-heading")) observed["extended-heading create"] = 422;
if (process.argv.includes("--changed-archive")) observed["/page/2/"] = observed["/"];
if (process.argv.includes("--changed-content")) observed.pages = "200* 405* 204*";
if (process.argv.includes("--changed-search")) observed["search-index/posts"] = "404* 404* 204*";
if (process.argv.includes("--changed-newsletters")) observed.newsletters = "404* 404* 204*";
if (process.argv.includes("--changed-recommendations")) observed.recommendations = "404* 404* 204*";
if (process.argv.includes("--changed-offer")) observed[activeOfferPath] = "404* 404* 204*";
if (process.argv.includes("--changed-listing")) observed["Admin pages limit=101"] = 400;
for (const result of [ghost, observed]) {
  for (const label of ["Admin posts", "Admin pages", "Content pages"]) {
    assert.equal(result[label + " limit=101"], 200, label + " listing cap");
  }
  for (const path of paths) {
    const expected = path === absentOfferPath ? "404" : "200";
    assert.equal(result[path], `${expected}* ${expected}* 204*`, "Content protocol for " + path);
  }
  for (const [path, expected] of Object.entries({
    "/": "200 [6,5,4,3,2]",
    "/page/2/": "200 [1]",
    "/page/999/": "404 []",
    "/tag/north/": "200 [5,3,1]",
    "/author/test/page/2/": "200 [1]",
  })) {
    assert.equal(result[path], expected, "Uploaded archive " + path);
  }
  assert.equal(result["extended-heading create"], 201, "Extended H2 draft creation");
  assert.equal(result["Privacy update"], 200, "Owner privacy update");
  assert.equal(result["Privacy enabled on reread"], true, "Privacy setting was not retained");
}
