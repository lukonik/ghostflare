import type { Page, Request } from "playwright";
import { expect } from "vitest";
import { json, membersComments, thread } from "./comment-fixture";

export const message = "Can I bring my bicycle?";
export const html = "<p>" + message + "</p>";

// Start each comparison with the same fully expanded editor and button position.
export async function submitQuestion(
  page: Page,
  postId: string,
  member: { id: string; name: string },
) {
  const root = thread(page);
  const bodies = root.getByTestId("comment-content");
  const marks = root.locator("mark");
  const width = page.viewportSize()!.width;
  const form = root.getByTestId("main-form");
  const editor = form.getByTestId("editor");
  const submit = form.getByTestId("submit-form-button");
  await marks.first().waitFor({ state: "hidden", timeout: 5000 });
  const header = width === 390 ? 48 : 40;
  const formHeight = async () => (await form.boundingBox())!.height;
  const closedHeight = await formHeight();
  await editor.fill(message);
  await expect
    .poll(() => form.getByTestId("form-header").evaluate((el) => getComputedStyle(el).opacity))
    .toBe("1");
  await expect.poll(formHeight).toBe(closedHeight + header);
  const box = (await submit.boundingBox())!;
  await page.evaluate((dy) => window.scrollBy(0, dy), box.y - 340);
  expect(Math.abs((await submit.boundingBox())!.y - 340)).toBeLessThan(1);
  const before = await page.evaluate(() => window.scrollY);
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === "POST" &&
        new URL(res.url()).pathname.replace(/\/?$/, "/") === membersComments,
    ),
    submit.click(),
  ]);
  const request = response.request();
  expect(new URL(request.url()).search).toBe("");
  const [saved] = (await json(response, 201, "Post the new question")).comments;
  expect(request.postDataJSON().comments).toEqual([{ post_id: postId, html, status: "published" }]);
  expect(saved).toMatchObject({
    id: expect.any(String),
    member,
    parent_id: null,
    in_reply_to_id: null,
    status: "published",
    html,
  });
  const newBody = bodies.filter({ hasText: message });
  await newBody.waitFor({ timeout: 5000 });
  // Ghost centers the new row while the expanded composer is still open.
  // Observe the final viewport after the header has closed, without scrolling.
  await expect.poll(formHeight).toBe(closedHeight);
  let previousY: number | undefined;
  await expect
    .poll(
      async () => {
        const box = await newBody.boundingBox();
        const settled = box && box.y === previousY;
        previousY = box?.y;
        return settled
          ? Math.abs(box.y + box.height / 2 - (page.viewportSize()!.height / 2 - header))
          : Infinity;
      },
      { timeout: 4000, message: "The saved question settles one editor header above center" },
    )
    .toBeLessThan(6);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  expect(await submit.isDisabled()).toBe(true);
  return { request, id: saved.id as string };
}

// The page and count may start in either order. Direct links also read the
// target, even when the first page contains it or it is no longer available.
export async function checkDiscussionReads(
  requests: Request[],
  postId: string,
  link?: { id: string; missing?: boolean; secondPage?: boolean },
) {
  const reads = [];
  for (const req of requests.splice(0)) {
    const url = new URL(req.url());
    expect(req.method()).toBe("GET");
    const path = url.pathname.replace(/\/?$/, "/");
    const targetMissing = link?.missing && path === membersComments + link.id + "/";
    expect((await req.response())?.status()).toBe(targetMissing ? 404 : 200);
    const params = Object.fromEntries(url.searchParams);
    expect(url.searchParams.size).toBe(Object.keys(params).length);
    reads.push({ path, params });
  }
  const browse = (number: number) => ({
    path: membersComments + "post/" + postId + "/",
    params: {
      order: "count__net_score desc, created_at desc",
      page: String(number),
      limit: "20",
    },
  });
  const count = { path: membersComments + "counts/", params: { ids: postId } };
  expect(reads.slice(0, 2)).toContainEqual(count);
  reads.splice(
    reads.findIndex((item) => item.path === count.path),
    1,
  );
  expect(reads).toEqual([
    browse(1),
    ...(link ? [{ path: membersComments + link.id + "/", params: {} }] : []),
    ...(link?.secondPage ? [browse(2)] : []),
  ]);
}
