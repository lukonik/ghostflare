import type { Page } from "playwright";
import { expect } from "vitest";
import { fixture } from "./fixture";

const worker = process.env.PARITY_WORKER === "1";
const adminPosts = "/ghost/api/admin/posts/";

export async function unpublish(
  page: Page,
  id: string,
  publishedAt: string,
  updatedAt: string,
  slug: string = fixture.slug,
) {
  await page.goto(`/ghost/#/editor/post/${id}/`);
  await page.getByTestId("editor-status").filter({ hasText: "Published" }).waitFor();
  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Unpublish", exact: true }).click();
  const confirm = page.getByTestId("publish-revert-to-draft");
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `${adminPosts}${id}/` &&
        response.request().method() === "PUT" &&
        response.request().postDataJSON()?.posts?.[0]?.status === "draft",
    ),
    confirm.click(),
  ]);
  expect(response.request().postDataJSON().posts[0].updated_at, "Unpublish revision").toBe(
    updatedAt,
  );
  expect(response.status(), "Unpublish PUT").toBe(200);
  if (worker) {
    // Status-only withdrawal must not overwrite an imported document with
    // Koenig's normalized representation from the editor's initial render.
    const [patch] = response.request().postDataJSON().posts;
    expect(patch).not.toHaveProperty("lexical");
    expect(patch).not.toHaveProperty("title");
  }
  expect(await response.headerValue("x-cache-invalidate"), "Unpublish invalidation header").toBe(
    "/*",
  );
  const { posts } = await response.json();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    id,
    slug,
    status: "draft",
    published_at: publishedAt,
  });
  await page.getByTestId("editor-status").filter({ hasText: "Draft" }).waitFor();
}
