import assert from "node:assert/strict";

const origin = "http://127.0.0.1:2368";
const slug = "coming-soon";

async function read(path) {
  const response = await fetch(origin + path, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200, `HTTP ${response.status} for ${path.split("?")[0]}`);
  return response;
}

const admin = await (await read("/ghost/")).text();
assert.ok(admin.includes('<body class="react-admin">'), "Expected Ghost Admin");

const page = await (await read(`/${slug}/`)).text();
assert.ok(page.includes('src="/assets/built/source.js?'), "Expected the bundled Source theme");
assert.ok(page.includes('content="Ghost 6.85"'), "Unexpected Ghost version");

// Use the public key Ghost embeds for Portal. Each fresh publication gets a new one.
const key = page.match(/data-key="([a-f0-9]+)"/)?.[1];
assert.ok(key, "Missing public Content API key");
const api = await read(`/ghost/api/content/posts/slug/${slug}/?key=${key}`);
const { posts } = await api.json();
assert.equal(posts.length, 1);
const [post] = posts;
assert.equal(post.slug, slug);
assert.equal(post.url, `${origin}/${slug}/`);
assert.equal(post.title, "Coming soon");
assert.equal(post.visibility, "public");
assert.ok(page.includes(`>${post.title}</h1>`), "Post heading differs from the API");
assert.ok(post.html.includes("This is a brand new site"), "Unexpected seed content");
assert.ok(page.includes(post.html), "Rendered body differs from the API");
console.log(`Ghost Admin loaded. Source and Content API agree on “${post.title}” at ${post.url}`);
