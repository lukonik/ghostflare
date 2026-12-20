import type { APIResponse, Page, Response } from "playwright";
import { expect } from "vitest";
import { fixture } from "./fixture";
import { admin, followLink, requestLink } from "./member-helpers";
import { singlePostFixture } from "./publication";

export const settings = admin + "settings/";
export const membersComments = "/members/api/comments/";
export const adminComments = admin + "comments/";
export const postPath = "/" + fixture.slug + "/";
export const opener = "Is the first ferry running on Sunday?";
export const revision = "Is the early ferry running on Sunday?";
export const reply = "The Sunday crossing leaves at eight.";
export const readerName = "Harbor Reader";
export const readerEmail = "reader@example.test";
export const authorName = "Ferry Passenger";

export async function json(response: APIResponse | Response, status: number, description: string) {
  expect(response.status(), description).toBe(status);
  expect(response.headers()["content-type"], description).toContain("application/json");
  return response.json();
}

export async function setupDiscussion(page: Page, origin: string, password: string) {
  await staffLogin(page, fixture.email, password);
  await singlePostFixture(page.request, origin);
  const response = await page.request.post(admin + "posts/", {
    data: { posts: [{ title: fixture.title, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  const [post] = (await json(response, 201, "Publish the discussion article")).posts;
  expect(post).toMatchObject({ slug: fixture.slug, status: "published", visibility: "public" });
  return post.id as string;
}

export async function staffLogin(page: Page, email: string, password: string) {
  const response = await page.request.post(admin + "session/", {
    data: { username: email, password },
  });
  expect(response.status(), "Sign in as fixture staff").toBe(201);
}

export async function signInReader(
  page: Page,
  staff: Page,
  mailUrl: string,
  email: string,
  name: string,
  linkCount: number,
) {
  const written = await staff.request.post(admin + "members/", {
    data: { members: [{ email, name }] },
  });
  const [member] = (await json(written, 201, "Create a synthetic member")).members;
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await requestLink(page, "signin", email);
  await followLink(page, mailUrl, "signin", linkCount, email);
  const account = await json(await page.request.get("/members/api/member/"), 200, "Member account");
  expect(account).toMatchObject({ email, name, status: "free" });
  return member.id as string;
}

type Mode = "off" | "all" | "paid";

export async function checkMode(response: APIResponse | Response, value: Mode) {
  const body = await json(response, 200, "Read saved publication commenting policy");
  const setting = body.settings.find((row: { key: string }) => row.key === "comments_enabled");
  expect(setting?.value, "Saved comments_enabled setting").toBe(value);
}

export async function setMode(staff: Page, value: Mode) {
  const response = await staff.request.put(settings, {
    data: { settings: [{ key: "comments_enabled", value }] },
  });
  await checkMode(response, value);
  await checkMode(await staff.request.get(settings), value);
}
