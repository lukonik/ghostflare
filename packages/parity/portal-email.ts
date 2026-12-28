import type { Page } from "playwright";
import { expect } from "vitest";
import { readerEmail } from "./comment-fixture";
import { portalRoot } from "./portal-fixture";

const changed = import.meta.env.MODE === "changed";
const memberPath = "/members/api/member/";
const sessionPath = "/members/api/session/";
const emailPath = memberPath + "email/";
export const pendingEmailNotice = "Check your inbox to verify email update";

export async function memberMail(mailUrl: string, addresses: string[]) {
  const response = await fetch(mailUrl);
  expect(response.status).toBe(200);
  const messages: { to: string; memberLink?: string }[] = await response.json();
  // Include every member link and all mail to the test inboxes, even if
  // no link was recognized. Keep the links themselves out of comparisons.
  return messages
    .filter(({ to, memberLink }) => memberLink || addresses.includes(to))
    .map(({ to, memberLink }) => [
      to,
      memberLink ? new URL(memberLink).searchParams.get("action") : null,
    ]);
}

export function watchEmailSave(reader: Page) {
  const portal = portalRoot(reader);
  const requests: string[] = [];
  reader.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === sessionPath || (path.startsWith(memberPath) && request.method() !== "GET")) {
      requests.push(request.method() + " " + path);
    }
  });

  async function save(address: string, scene: string) {
    // Observe the actual request and copy the response before returning it to
    // Portal. Chrome may not expose a body that the page never consumes.
    let created = false;
    await reader.route("**" + emailPath, async (route) => {
      const result = await route.fetch({ maxRedirects: 0 });
      created = result.status() === 201 && (await result.text()) === "Created.";
      await route.fulfill({ response: result });
    });
    const [saved, session, post] = await Promise.all([
      reader.waitForResponse(
        (r) => new URL(r.url()).pathname === memberPath && r.request().method() === "PUT",
      ),
      reader.waitForResponse((r) => new URL(r.url()).pathname === sessionPath),
      reader.waitForResponse((r) => new URL(r.url()).pathname === emailPath),
      portal.getByRole("button", { name: "Save", exact: true }).click(),
    ]);
    expect([saved.status(), session.status(), post.status()]).toEqual([200, 200, 201]);
    expect(saved.request().postDataJSON()).toEqual({});
    expect(requests).toEqual(["PUT " + memberPath, "GET " + sessionPath, "POST " + emailPath]);
    const body = post.request().postDataJSON();
    expect(Object.keys(body).sort()).toEqual(["email", "identity"]);
    expect(body.email).toBe(address);
    expect(
      typeof body.identity === "string" &&
        !!body.identity &&
        body.identity === (await session.text()),
      "Member identity forwarded",
    ).toBe(true);
    expect.soft(changed ? !created : created, "Confirmation response / " + scene).toBe(true);
    await portal.getByText("Your account", { exact: true }).waitFor();
    const notice = portal.getByText(pendingEmailNotice, { exact: true });
    await notice.waitFor();
    await portal.getByText(readerEmail, { exact: true }).waitFor();
    expect
      .soft(changed ? "" : await notice.innerText(), "Inbox notice / " + scene)
      .toBe(pendingEmailNotice);
    return notice;
  }
  return { requests, save };
}
