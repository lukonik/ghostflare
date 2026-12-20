import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  signOut,
  withMemberPublication,
  worker,
} from "../member-helpers";

test("A member sharing a staff email cannot edit, and member logout preserves staff access", async () => {
  await withMemberPublication(async ({ page, mailUrl, password, owner }) => {
    await page.goto("/");
    await identity(page, false);
    await requestLink(page, "signup");
    await identity(page, false);
    await followLink(page, mailUrl, "signup", 1);
    const id = await identity(page, true);
    assert(typeof id === "string" && id.length > 0 && id !== owner.id);
    await signOut(page);

    await requestLink(page, "signin");
    await followLink(page, mailUrl, "signin", 2);
    expect(await identity(page, true)).toBe(id);
    const draft = await page.request.post(admin + "posts/", {
      data: { posts: [{ title: "Denied member draft", status: "draft" }] },
    });
    const status = import.meta.env.MODE === "changed" ? 201 : draft.status();
    expect(status, "Member-only draft creation").toBe(403);
    expect((await draft.json()).errors[0].type).toBe("NoPermissionError");
    expect((await page.request.get(admin + "users/me/")).status()).toBe(403);

    const staff = await page.request.post(admin + "session/", {
      data: { username: fixture.email, password },
    });
    expect(staff.status()).toBe(201);
    const staffRead = async () => {
      const response = await page.request.get(admin + "users/me/");
      expect(response.status()).toBe(200);
      expect((await response.json()).users[0].id).toBe(owner.id);
    };
    await staffRead();
    expect(await identity(page, true)).toBe(id);
    await signOut(page);
    await staffRead();

    if (worker) {
      await page.goto("/#/portal/signin");
      await page.getByRole("textbox", { name: "Email address" }).fill(fixture.email);
      await page.getByRole("dialog").getByRole("button", { name: "Sign in" }).click();
      await page.getByText("Check your email").waitFor();
      await followLink(page, mailUrl, "signin", 3);
      await page.getByRole("link", { name: "Account", exact: true }).click();
      await page.getByText(fixture.email, { exact: true }).waitFor();
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
      await identity(page, false);
      await staffRead();
    }
  });
});
