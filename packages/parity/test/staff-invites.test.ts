import { randomUUID } from "node:crypto";
import type { APIResponse, Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
} from "../member-helpers";

const staffEmail = "staff-writer@example.test";
const staffName = "Test Writer";
const staffScreen = "/ghost/#/settings/staff";
const invitationPath = admin + "authentication/invitation/";
const postsPath = admin + "posts/";
const mePath = admin + "users/me/?include=roles";
const staffCookie = "ghost-admin-api-session";

async function useLocalFonts(page: Page) {
  // Ghost's settings bundle waits for a preloaded Bunny Fonts stylesheet.
  // Return an empty stylesheet so work stays offline and the app can load.
  await page.route("https://fonts.bunny.net/css?**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
}

function responseFor(page: Page, method: string, pathname: string) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === pathname && response.request().method() === method,
  );
}

async function screenshot(page: Page, scene: string) {
  await page.screenshot({
    path: `test-results/staff-invites/${worker ? "worker" : "ghost"}-${scene}.png`,
    animations: "disabled",
  });
}

async function checkInvitation(page: Page, valid: boolean) {
  const response = await page.request.get(invitationPath, { params: { email: staffEmail } });
  expect(response.status(), "Check the staff invitation").toBe(200);
  expect(await response.json()).toEqual({ invitation: [{ valid }] });
}

async function openInvitation(page: Page, origin: string, mailUrl: string) {
  let href: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(mailUrl, { signal: AbortSignal.timeout(5_000) });
        expect(response.status).toBe(200);
        const messages: { to: string; subject: string; invitationLink?: string }[] =
          await response.json();
        const invites = messages.filter(
          ({ to, subject }) => to === staffEmail && subject.includes("has invited you to join"),
        );
        href = invites[0]?.invitationLink;
        return invites.length;
      },
      { timeout: 5_000 },
    )
    .toBe(1);
  assert(href, "Invitation email must contain a signup link");
  const link = new URL(href);
  assert(
    link.origin === origin && /^\/ghost\/signup\/[\w%-]+\/$/.test(link.pathname),
    "Invitation link must target the disposable Admin signup route",
  );

  // Playwright can include the navigation URL and entered values in failure logs.
  try {
    await page.goto(link.href);
    await page.getByRole("heading", { name: "Create your account." }).waitFor();
  } catch {
    throw new Error("Could not open the invitation signup form");
  }
}

async function staffIdentity(page: Page, role: string) {
  const response = await page.request.get(mePath);
  expect(response.status(), `Read the ${role} identity`).toBe(200);
  const { users } = await response.json();
  expect(users).toHaveLength(1);
  const [user] = users;
  expect({
    name: user.name,
    email: user.email,
    roles: user.roles?.map((entry: { name: string }) => entry.name),
  }).toEqual({ name: staffName, email: staffEmail, roles: [role] });
  assert(typeof user.id === "string" && user.id.length > 0, "Staff ID must be present");
  return user.id as string;
}

async function post(response: APIResponse | Response, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  const { posts } = await response.json();
  expect(posts).toHaveLength(1);
  const { id, title, slug, status: state, updated_at, primary_author } = posts[0];
  assert(typeof id === "string" && /^[\w-]+$/.test(id), "Expected the post ID");
  expect(Number.isFinite(Date.parse(updated_at)), "Post revision").toBe(true);
  return { id: id as string, title, slug, status: state, updated_at, author: primary_author?.id };
}

async function deny(response: APIResponse, action: string) {
  const status =
    action === "Contributor publishes a draft" && import.meta.env.MODE === "changed"
      ? 200
      : response.status();
  expect(status, action).toBe(403);
  expect((await response.json()).errors[0]).toMatchObject({ type: "NoPermissionError" });
}

test("Invite a contributor and change their editorial permissions without changing member access", async () => {
  await withMemberPublication(
    async ({ origin, page: owner, openViewer, mailUrl, password, owner: account }) => {
      const member = await openViewer();
      await member.goto("/");
      await requestLink(member, "signup", staffEmail);
      await followLink(member, mailUrl, "signup", 1, staffEmail);
      const memberId = await identity(member, true, staffEmail);
      assert(typeof memberId === "string" && memberId.length > 0, "Member ID must be present");

      expect(
        (
          await owner.request.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
        "Owner signs in",
      ).toBe(201);
      const ownerPost = await post(
        await owner.request.post(postsPath + "?include=authors", {
          data: { posts: [{ title: "Owner's private draft", status: "draft" }] },
        }),
        201,
        "Owner creates a draft",
      );
      expect(ownerPost.author).toBe(account.id);
      const roleResponse = await owner.request.get(admin + "roles/?permissions=assign");
      expect(roleResponse.status(), "Read assignable staff roles").toBe(200);
      const roles: { id: string; name: string }[] = (await roleResponse.json()).roles;
      const contributor = roles.find(({ name }) => name === "Contributor");
      const author = roles.find(({ name }) => name === "Author");
      assert(contributor && author, "Owner must be able to assign Contributor and Author");

      await useLocalFonts(owner);
      await owner.goto(staffScreen);
      await owner.getByRole("button", { name: "Invite people" }).click();
      await owner.getByPlaceholder("jamie@example.com").fill(staffEmail);
      await owner.getByRole("radio", { name: /^Contributor\b/ }).click();
      await screenshot(owner, "invite");
      const [invited] = await Promise.all([
        responseFor(owner, "POST", admin + "invites/"),
        owner.getByRole("button", { name: "Send invitation" }).click(),
      ]);
      expect(invited.status(), "Owner sends a Contributor invitation").toBe(201);
      expect(invited.request().postDataJSON()).toMatchObject({
        invites: [{ email: staffEmail, role_id: contributor.id }],
      });
      const { invites } = await invited.json();
      expect(invites.length).toBe(1);
      expect({
        email: invites[0].email,
        role_id: invites[0].role_id,
        status: invites[0].status,
      }).toEqual({ email: staffEmail, role_id: contributor.id, status: "sent" });
      await owner.getByText("Invitation sent", { exact: true }).waitFor();

      const staff = await openViewer();
      await useLocalFonts(staff);
      await checkInvitation(staff, true);
      await openInvitation(staff, origin, mailUrl);
      const email = staff.getByLabel("Email address", { exact: true });
      expect(await email.inputValue()).toBe(staffEmail);
      expect(await email.isDisabled()).toBe(true);
      await staff.getByPlaceholder("Jamie Larson").fill(staffName);
      await screenshot(staff, "accept");
      try {
        await staff.getByPlaceholder("At least 10 characters").fill(randomUUID());
      } catch {
        throw new Error("Could not fill the signup password");
      }
      const acceptance = responseFor(staff, "POST", invitationPath).then(async (response) => {
        expect(response.status(), "Invitee accepts the invitation").toBe(200);
        return await response.json();
      });
      const [accepted, session] = await Promise.all([
        acceptance,
        responseFor(staff, "POST", admin + "session/"),
        staff.getByRole("button", { name: "Create Account" }).click(),
      ]);
      expect(accepted).toEqual({ invitation: [{ message: "Invitation accepted." }] });
      expect(session.status(), "Accepted invitation signs the staff member in").toBe(201);
      await staff.waitForURL((url) => /^#\/(?!signup)/.test(url.hash));
      const staffId = await staffIdentity(staff, "Contributor");
      expect(staffId !== memberId).toBe(true);
      await checkInvitation(member, false);

      await staff.goto("/ghost/#/editor/post/");
      const title = "Staff ferry draft";
      const [created] = await Promise.all([
        responseFor(staff, "POST", postsPath),
        (async () => {
          await staff.getByTestId("editor-title-input").fill(title);
          await staff.getByTestId("editor-body").getByRole("textbox").first().click();
          await staff.keyboard.type(fixture.body);
        })(),
      ]);
      const draft = await post(created, 201, "Contributor creates a draft in Admin");
      expect(draft.status).toBe("draft");
      const draftPath = postsPath + draft.id + "/";
      const draftEditor = "/ghost/#/editor/post/" + draft.id + "/";
      const readDraft = async () =>
        post(
          await owner.request.get(draftPath + "?include=authors"),
          200,
          "Owner reads the Contributor draft",
        );
      expect((await readDraft()).author).toBe(staffId);

      const savedTitle = title + " revised";
      const titleInput = staff.getByTestId("editor-title-input");
      await staff.waitForURL((url) => url.hash.includes(draft.id));
      await titleInput.fill(savedTitle);
      await titleInput.press("ControlOrMeta+s");
      await expect.poll(async () => (await readDraft()).title).toBe(savedTitle);
      await staff.mouse.move(900, 32, { steps: 8 });
      await staff.getByRole("button", { name: "Preview", exact: true }).waitFor();
      await staff.getByRole("button", { name: "Save", exact: true }).waitFor();
      await staff.getByText(/^Saving(…|\.\.\.)$/).waitFor({ state: "hidden" });
      await staff.getByText("Post saved", { exact: true }).waitFor({ state: "hidden" });
      expect(await staff.getByRole("button", { name: "Publish", exact: true }).count()).toBe(0);
      await screenshot(staff, "contributor-editor");

      const before = await readDraft();
      await deny(
        await staff.request.put(draftPath, {
          data: { posts: [{ updated_at: before.updated_at, status: "published" }] },
        }),
        "Contributor publishes a draft",
      );
      expect(await readDraft()).toEqual(before);
      expect(
        (await member.request.get("/" + before.slug + "/")).status(),
        "Member cannot read a draft",
      ).toBe(404);

      const ownerPostPath = postsPath + ownerPost.id + "/";
      const editForeignDraft = () =>
        staff.request.put(ownerPostPath, {
          data: { posts: [{ updated_at: ownerPost.updated_at, title: "Forbidden change" }] },
        });
      await deny(await editForeignDraft(), "Contributor edits the owner's draft");
      const cookie = async () =>
        (await staff.context().cookies(origin + admin)).find(({ name }) => name === staffCookie)
          ?.value;
      const signedInCookie = await cookie();
      assert(signedInCookie, "Accepted staff session must have a cookie");

      await owner.reload();
      await owner.getByRole("tab", { name: /^Contributors\b/ }).click();
      await owner.getByTestId("user-list-item").filter({ hasText: staffName }).click();
      const roleSelect = owner.getByTestId("role-select");
      await expect.poll(() => roleSelect.isEnabled()).toBe(true);
      await roleSelect.press("Enter");
      await owner.getByRole("option", { name: /^Author\b/ }).click();
      await screenshot(owner, "role-change");
      const [changed] = await Promise.all([
        responseFor(owner, "PUT", admin + "users/" + staffId + "/"),
        owner.getByRole("button", { name: "Save", exact: true }).click(),
      ]);
      expect(changed.status(), "Owner promotes Contributor to Author").toBe(200);
      expect(changed.request().postDataJSON()).toMatchObject({
        users: [{ id: staffId, roles: [{ id: author.id }] }],
      });
      const { users } = await changed.json();
      expect(users[0].id).toBe(staffId);
      expect(users[0].roles?.map(({ name }: { name: string }) => name)).toEqual(["Author"]);

      expect(await staffIdentity(staff, "Author")).toBe(staffId);
      expect(
        (await cookie()) === signedInCookie,
        "Role change preserves the signed-in staff session",
      ).toBe(true);
      await deny(await editForeignDraft(), "Author edits the owner's draft");
      expect(
        await post(
          await owner.request.get(ownerPostPath + "?include=authors"),
          200,
          "Owner rereads the unchanged draft",
        ),
      ).toEqual(ownerPost);
      expect(await identity(member, true, staffEmail)).toBe(memberId);
      await deny(await member.request.get(draftPath), "Same-email member reads staff draft");

      await staff.goto(draftEditor);
      await staff.reload();
      const publishButton = staff.getByRole("button", { name: "Publish", exact: true });
      await publishButton.waitFor();
      await expect.poll(() => publishButton.isEnabled()).toBe(true);
      await staff.getByTestId("editor-body").getByText(fixture.body, { exact: true }).waitFor();
      expect(await titleInput.inputValue()).toBe(savedTitle);
      await screenshot(staff, "author-editor");
      // The publish wizard is appropriate here, but the success dialog references
      // the scenario's fixed title. Check this publication at the HTTP boundary.
      await publishButton.click();
      await staff.getByTestId("publish-continue").click();
      const [published] = await Promise.all([
        responseFor(staff, "PUT", draftPath),
        staff.getByTestId("publish-confirm").click(),
      ]);
      expect(await published.headerValue("x-cache-invalidate")).toBe("/*");
      expect(await post(published, 200, "Author publishes their draft in Admin")).toMatchObject({
        id: draft.id,
        title: savedTitle,
        status: "published",
      });
      const article = await member.goto("/" + before.slug + "/");
      expect(article?.status()).toBe(200);
      await member.getByRole("heading", { level: 1, name: savedTitle }).waitFor();
      await member.locator(".gh-content").getByText(fixture.body, { exact: true }).waitFor();
      // Both names start with Test. Neither a byline nor the API may reuse the
      // owner's short slug for the newly invited writer.
      const writer = (await (await staff.request.get(mePath)).json()).users[0];
      expect(writer.slug).not.toBe("test");
      const byline = member.locator(".gh-article-author-name a").first();
      expect(await byline.textContent()).toBe(staffName);
      expect(new URL((await byline.getAttribute("href"))!, origin).pathname).toBe(
        "/author/" + writer.slug + "/",
      );
      const key = (await article!.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
      assert(key, "Expected a Content API key");
      const content = await member.request.get(
        "/ghost/api/content/posts/slug/" + before.slug + "/",
        {
          params: { key, include: "authors" },
        },
      );
      expect(content.status()).toBe(200);
      expect((await content.json()).posts[0].primary_author).toMatchObject({
        id: staffId,
        name: staffName,
        slug: writer.slug,
      });
      expect(await identity(member, true, staffEmail)).toBe(memberId);
    },
  );
});
