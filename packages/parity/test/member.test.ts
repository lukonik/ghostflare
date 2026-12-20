import { readFileSync } from "node:fs";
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
import { archive, themeApi, themes } from "../theme-helpers";

test("A member sharing a staff email has no staff access, and member logout preserves staff access", async () => {
  await withMemberPublication(async ({ page, openViewer, mailUrl, password, owner }) => {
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

    const member = await openViewer();
    await member.context().addCookies(await page.context().cookies(page.url()));
    await member.goto("/");
    expect(await identity(member, true)).toBe(id);
    expect(
      (
        await page.request.post(admin + "session/", {
          data: { username: fixture.email, password },
        })
      ).status(),
    ).toBe(201);
    const staffApi = page.request;
    const created = await staffApi.post(admin + "posts/", {
      data: { posts: [{ title: fixture.title, status: "draft" }] },
    });
    expect(created.status()).toBe(201);
    const [draftPost] = (await created.json()).posts;
    const postPath = admin + "posts/" + draftPost.id + "/";
    const readPost = async () => {
      const response = await staffApi.get(postPath);
      expect(response.status()).toBe(200);
      const [{ title, status, updated_at }] = (await response.json()).posts;
      return { title, status, updated_at };
    };
    const draftState = await readPost();

    const hidden = await member.request.get(postPath);
    expect(hidden.status(), "Member-only draft read").toBe(403);
    expect(await hidden.text()).not.toContain(fixture.title);
    for (const [action, change] of [
      ["edit", { title: "Member edit" }],
      ["publish", { status: "published" }],
    ] as const) {
      const response = await member.request.put(postPath, {
        data: { posts: [{ updated_at: draftState.updated_at, ...change }] },
      });
      expect(response.status(), "Member-only " + action).toBe(403);
      expect(await readPost()).toEqual(draftState);
    }
    const published = await staffApi.put(postPath, {
      data: { posts: [{ updated_at: draftState.updated_at, status: "published" }] },
    });
    expect(published.status()).toBe(200);
    const publishedState = await readPost();
    expect(publishedState.status).toBe("published");
    const withdrawn = await member.request.put(postPath, {
      data: { posts: [{ updated_at: publishedState.updated_at, status: "draft" }] },
    });
    expect(withdrawn.status(), "Member-only withdrawal").toBe(403);
    expect(await readPost()).toEqual(publishedState);

    const imagePath = admin + "images/upload/";
    const imageRequest = {
      multipart: {
        file: {
          name: "member-isolation.png",
          mimeType: "image/png",
          buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
        },
      },
    };
    const deniedImage = await member.request.post(imagePath, imageRequest);
    expect(deniedImage.status(), "Member-only image upload").toBe(403);
    const staffImage = await staffApi.post(imagePath, imageRequest);
    expect(staffImage.status()).toBe(201);
    expect(new URL((await staffImage.json()).images[0].url).pathname).toMatch(
      /\/member-isolation\.png$/,
    );

    const staffThemes = themeApi(page);
    const readThemes = async () => {
      const response = await staffApi.get(themes);
      expect(response.status()).toBe(200);
      return (await response.json()).themes;
    };
    const staffTheme = await staffThemes.upload(archive("member-isolation", "Isolation"));
    expect(staffTheme.status()).toBe(200);
    const installedThemes = await readThemes();
    expect(installedThemes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "member-isolation", active: false }),
      ]),
    );
    const deniedTheme = await themeApi(member).upload(archive("member-upload", "Hidden"));
    expect(deniedTheme.status(), "Member-only theme upload").toBe(403);
    expect(await readThemes()).toEqual(installedThemes);
    const deniedActivation = await member.request.put(themes + "member-isolation/activate/");
    expect(deniedActivation.status(), "Member-only theme activation").toBe(403);
    expect(await readThemes()).toEqual(installedThemes);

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
      await page.getByRole("dialog").getByRole("button", { name: "Continue" }).click();
      await page.getByText("Check your email").waitFor();
      await followLink(page, mailUrl, "signin", 3);
      await page.getByRole("link", { name: "Account", exact: true }).click();
      await page.getByText(fixture.email, { exact: true }).waitFor();
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.waitForURL((url) => url.pathname === "/" && !url.hash);
      await page.getByRole("link", { name: "Sign in", exact: true }).waitFor();
      await identity(page, false);
      await staffRead();
    }
  });
});
