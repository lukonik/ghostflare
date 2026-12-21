import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fixture } from "../../packages/parity/fixture.ts";

const { strToU8, zipSync } = createRequire(
  new URL("../../packages/parity/package.json", import.meta.url),
)("fflate");

// Like theme-helpers.ts, use five entries per page. Liquid exposes posts only through get.
function archive(liquid) {
  const pkg = {
    name: "harbor",
    version: "1.0.0",
    author: { email: fixture.email },
    keywords: ["ghost-theme"],
    config: { posts_per_page: 5, card_assets: true },
  };
  const shell = (body) =>
    "<!doctype html><html><head>" +
    (liquid ? "" : "{{ghost_head}}") +
    "</head><body>" +
    body +
    (liquid ? "" : "{{ghost_foot}}") +
    "</body></html>";
  const files = { "package.json": JSON.stringify(pkg) };
  if (liquid) {
    files["index.liquid"] = shell(
      "{% get posts, limit: 5 %}{% for item in posts %}<h2>{{ item.title }}</h2>{% endfor %}",
    );
    files["post.liquid"] = shell("<h1>{{ post.title }}</h1>");
  } else {
    files["index.hbs"] = shell("{{#foreach posts}}<h2>{{title}}</h2>{{/foreach}}");
    files["post.hbs"] = shell("{{#post}}<h1>{{title}}</h1>{{/post}}");
    files["assets/cards.css"] = ".kg-width-wide{width:100%}.kg-width-full{width:100vw}";
  }
  return {
    name: "harbor.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync(Object.fromEntries(Object.entries(files).map(([key, text]) => [key, strToU8(text)]))),
    ),
  };
}

export async function compareArchive(staff, origin, liquid) {
  // Only the disposable Ghost instance has an extra seeded post.
  if (!liquid) {
    const response = await staff.get("posts/?filter=slug:coming-soon");
    assert.equal(response.status(), 200);
    const { posts } = await response.json();
    assert.equal(posts.length, 1);
    assert.equal(posts[0].slug, "coming-soon");
    assert.equal((await staff.delete("posts/" + posts[0].id + "/")).status(), 204);
  }
  for (let number = 1; number <= 6; number++) {
    const post = {
      title: "Ferry " + number,
      tags: [number % 2 ? "North" : "South"],
      published_at: "2025-05-0" + number + "T00:00:00.000Z",
      status: "published",
    };
    const saved = await staff.post("posts/", { data: { posts: [post] } });
    assert.equal(saved.status(), 201, "Create archive post");
  }
  const upload = await staff.post("themes/upload/", { multipart: { file: archive(liquid) } });
  assert.equal(upload.status(), 200, "Upload five-post theme");
  const activate = async (name) => {
    const response = await staff.put("themes/" + name + "/activate/");
    assert.equal(response.status(), 200, "Activate " + name);
  };
  await activate("harbor");
  const results = {};
  try {
    for (const path of ["/", "/page/2/", "/page/999/", "/tag/north/", "/author/test/page/2/"]) {
      const read = async () => {
        const res = await fetch(origin + path, { redirect: "manual" });
        const titles = [...(await res.text()).matchAll(/<h2>Ferry (\d)<\/h2>/g)].map((m) => m[1]);
        return res.status + " [" + titles.join(",") + "]";
      };
      results[path] = await read();
      assert.equal(await read(), results[path], "Repeated listing " + path);
    }
    assert.equal(results["/"], "200 [6,5,4,3,2]", "Uploaded theme first page");
    return results;
  } finally {
    await activate("source");
  }
}
