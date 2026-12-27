import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type {
  APIRequestContext,
  APIResponse,
  BrowserContext,
  Locator,
  Page,
  Response,
} from "playwright";
import { assert, expect } from "vitest";
import { fixture } from "./fixture";
import { admin, followLink, requestLink, worker } from "./member-helpers";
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

export const frame = 'iframe[title="comments-frame"]';
const commentsScript = "https://cdn.jsdelivr.net/ghost/comments-ui@~1.6/umd/comments-ui.min.js";

export async function loadLocalComments(page: Page | BrowserContext, bundle?: string) {
  if (worker) return;
  // Fulfill these requests from local fixtures. Other external resources remain blocked.
  await page.route(commentsScript, (route) =>
    route.fulfill({
      path:
        bundle ??
        fileURLToPath(import.meta.resolve("@tryghost/comments-ui/umd/comments-ui.min.js")),
      contentType: "application/javascript",
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.route("https://fonts.bunny.net/css**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
}

export function thread(page: Page) {
  return worker ? page.locator("#comments") : page.frameLocator(frame);
}

export function commentInputState(input: Locator) {
  return input.evaluate((el) => {
    const selection = document.getSelection();
    const area = el instanceof HTMLTextAreaElement;
    const range = document.createRange();
    if (!area && selection?.focusNode && el.contains(selection.focusNode)) {
      range.selectNodeContents(el);
      range.setEnd(selection.focusNode, selection.focusOffset);
    }
    return [
      el === document.activeElement,
      area ? el.value : el.textContent,
      area ? el.selectionStart === el.selectionEnd : selection?.isCollapsed,
      area ? el.selectionEnd : range.toString().length,
    ] as const;
  });
}

export async function checkCommentInput(input: Locator, text: string, caret = text.length) {
  await expect.poll(() => commentInputState(input)).toEqual([true, text, true, caret]);
}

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

export async function inviteEditor(
  owner: APIRequestContext,
  editor: Page,
  origin: string,
  mailUrl: string,
) {
  const { roles } = await json(await owner.get(admin + "roles/"), 200, "List staff roles");
  const role = roles.find(({ name }: { name: string }) => name === "Editor");
  assert(role, "Expected Editor role");
  const email = "copy-editor@example.test";
  const invite = await owner.post(admin + "invites/", {
    data: { invites: [{ email, role_id: role.id }] },
  });
  expect(invite.status()).toBe(201);
  const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
  const link = messages.find((message) => message.to === email)?.invitationLink;
  assert(link && new URL(link).origin === origin, "Expected a local staff invite");
  const token = decodeURIComponent(new URL(link).pathname.split("/")[3]);
  const password = randomUUID();
  const accept = await editor.request.post(admin + "authentication/invitation/", {
    data: { invitation: [{ token, email, name: "Copy Editor", password }] },
  });
  expect(accept.status()).toBe(200);
  await staffLogin(editor, email, password);
}
