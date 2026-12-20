import type { APIRequestContext } from "playwright";
import { createRequire } from "node:module";
import { fixture } from "./fixture";
import { expect } from "vitest";

export async function singlePostFixture(staff: APIRequestContext, origin: string) {
  if (process.env.PARITY_WORKER === "1" || process.env.PARITY_TARGET !== undefined) return;
  const result = await staff.get("/ghost/api/admin/posts/?filter=slug:coming-soon");
  expect(result.status()).toBe(200);
  const { posts } = await result.json();
  expect(posts).toHaveLength(1);
  expect(posts[0].slug).toBe("coming-soon");
  const removed = await staff.delete("/ghost/api/admin/posts/" + posts[0].id + "/", {
    headers: { Origin: origin },
  });
  expect(removed.status()).toBe(204);
}

export async function clientRead(
  origin: string,
  key: string,
  id: string,
  slug: string,
  html: string,
) {
  const permalink = "/" + slug + "/";
  const GhostContentAPI = createRequire(import.meta.url)("@tryghost/content-api");
  const api = new GhostContentAPI({ url: origin, key, version: "v6.0" });
  const [post, listing] = await Promise.all([
    api.posts.read({ slug }, { include: "authors" }),
    api.posts.browse({ include: "authors" }),
  ]).catch(() => {
    throw new Error("Ghost Content API client could not read the article and listing");
  });
  for (const item of [post, listing[0]]) {
    expect(item.id).toBe(id);
    expect(item.primary_author.name).toBe(fixture.name);
    expect(item.authors.map((a: { name: string }) => a.name)).toEqual([fixture.name]);
    expect(item.url).toBe(origin + permalink);
    expect(item.html).toBe(html);
  }
}
