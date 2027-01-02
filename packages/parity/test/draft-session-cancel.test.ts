import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { inviteEditor } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker, type MemberFixture } from "../member-helpers";

const session = admin + "session/";
const edited = fixture.body + " Still in port.";
const mode = import.meta.env.MODE;
const me = admin + "users/me/?include=roles";

async function currentStaff(page: Page, role: string) {
  const response = await page.request.get(me);
  expect(response.status()).toBe(200);
  const [staff] = (await response.json()).users;
  expect(staff.roles.map((item: { name: string }) => item.name)).toEqual([role]);
  assert(typeof staff.id === "string" && staff.id.length > 0, "Missing staff identity");
  return staff.id as string;
}

async function capture(page: Page, stage: string) {
  if (!process.env.PARITY_CAPTURE) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({
    path: process.env.PARITY_CAPTURE + "/" + (worker ? "worker" : "ghost") + "-" + stage + ".png",
    animations: "disabled",
  });
}

async function roleRefusal(
  owner: Page,
  writer: Page,
  mailUrl: string,
  origin: string,
  path: string,
  editor: string,
) {
  await inviteEditor(owner.request, writer, origin, mailUrl);
  const person = await currentStaff(writer, "Editor");
  await writer.setViewportSize({ width: 1280, height: 800 });
  await writer.goto(editor);
  const text = writer.getByTestId("editor-body").getByRole("textbox").first();
  await text.getByText(fixture.body, { exact: true }).waitFor();
  const roles = await owner.request.get(admin + "roles/?permissions=assign");
  expect(roles.status()).toBe(200);
  const role = (await roles.json()).roles.find((role: { name: string }) => role.name === "Author");
  assert(role, "Assignable Author");
  const changed = await owner.request.put(admin + "users/" + person + "/", {
    data: { users: [{ roles: [{ id: role.id }] }] },
  });
  expect(changed.status()).toBe(200);
  expect((await currentStaff(writer, "Author")) === person).toBe(true);
  const writes: number[] = [];
  const isSave = (response: Response) =>
    new URL(response.url()).pathname === path && response.request().method() === "PUT";
  writer.on("response", (response) => {
    if (isSave(response)) writes.push(response.status());
  });
  await text.click();
  await writer.keyboard.press("End");
  const [denied] = await Promise.all([
    writer.waitForResponse(isSave),
    writer.keyboard.insertText(" No longer allowed."),
  ]);
  expect(denied.status()).toBe(403);
  const error = (await denied.json()).errors[0];
  expect(error.type).toBe("NoPermissionError");
  expect(error.message).toBe("Permission error, cannot edit post.");
  expect(error.context).toBe("You do not have permission to edit posts");
  await delay(3500);
  expect(await writer.getByRole("alertdialog").isVisible()).toBe(false);
  expect(await writer.getByRole("button", { name: "Retry", exact: true }).isVisible()).toBe(false);
  await writer
    .getByText(/You no longer have permission to edit this post/)
    .first()
    .waitFor();
  await writer
    .getByTestId("editor-body")
    .getByText(fixture.body + " No longer allowed.", { exact: true })
    .waitFor();
  expect(writer.url() === editor).toBe(true);
  expect((await currentStaff(writer, "Author")) === person).toBe(true);
  expect(writes).toEqual([403]);
  await capture(writer, "role");
}

async function createDraft(page: Page, origin: string) {
  const created = await page.request.post(admin + "posts/", {
    data: {
      posts: [{ title: fixture.title, status: "draft", lexical: content(fixture.body).lexical }],
    },
  });
  expect(created.status()).toBe(201);
  const [post] = (await created.json()).posts;
  return {
    post,
    path: admin + "posts/" + post.id + "/",
    editor: origin + "/ghost/#/editor/post/" + post.id + "/",
  };
}

async function freshCode(mailUrl: string, index: number) {
  const messages: { to: string; subject: string }[] = await (await fetch(mailUrl)).json();
  const codes = messages.filter(
    ({ to, subject }) => to === fixture.email && subject.includes("sign in verification code"),
  );
  expect(codes.length).toBe(index);
  const code = codes[index - 1].subject.match(
    /^(\d{6}) is your Ghost sign in verification code$/,
  )?.[1];
  assert(code, "Missing local sign-in challenge");
  return code;
}

async function privateDraft(page: Page, path: string) {
  const response = await page.request.get(path + "?formats=lexical,html");
  expect(response.status()).toBe(200);
  const [draft] = (await response.json()).posts;
  expect(draft.status).toBe("draft");
  expect(draft.title).toBe(fixture.title);
  return draft;
}

async function signInOwners({ page, password, owner, openViewer, mailUrl }: MemberFixture) {
  const data = { username: fixture.email, password };
  expect((await page.request.post(session, { data })).status()).toBe(201);
  expect((await currentStaff(page, "Owner")) === owner.id).toBe(true);
  const observer = await openViewer();
  expect((await observer.request.post(session, { data })).status()).toBe(403);
  const token = await freshCode(mailUrl, 1);
  expect((await observer.request.put(session + "verify/", { data: { token } })).status()).toBe(200);
  expect((await currentStaff(observer, "Owner")) === owner.id).toBe(true);
  return observer;
}

async function openEditor(page: Page, editor: string) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(editor);
  const text = page
    .getByTestId("editor-body")
    .getByRole("textbox", { includeHidden: true })
    .first();
  await text.getByText(fixture.body, { exact: true }).waitFor();
  await capture(page, "initial");
  await text.click();
  await page.keyboard.press("End");
  return text;
}

async function signOutWhileEditing(page: Page, editor: string, path: string) {
  const text = await openEditor(page, editor);
  expect((await page.request.delete(session)).status()).toBe(204);
  expect((await page.request.get(path)).status()).toBe(403);
  return text;
}

test("Timed draft save after sign-out retains the edit through cancellation and retry", async () => {
  await withMemberPublication(
    async (publication) => {
      const { page, password, origin, openViewer, mailUrl, owner } = publication;
      const observer = await signInOwners(publication);
      // Keep the other writer's active editor out of the session test.
      const separate = await createDraft(page, origin);
      const original = await privateDraft(observer, separate.path);
      await roleRefusal(page, await openViewer(), mailUrl, origin, separate.path, separate.editor);
      const unchanged = await privateDraft(observer, separate.path);
      expect(
        unchanged.updated_at === original.updated_at && unchanged.lexical === original.lexical,
      ).toBe(true);
      const { post, path, editor } = await createDraft(page, origin);
      const before = await privateDraft(observer, path);
      expect(before.lexical).toContain(fixture.body);
      const text = await signOutWhileEditing(page, editor, path);
      // Compare the returning browser with an editor that also lost device trust.
      if (mode === "fresh-device") await page.context().clearCookies();
      const logins: number[] = [];
      const writes: number[] = [];
      const isSave = (response: Response) =>
        new URL(response.url()).pathname === path && response.request().method() === "PUT";
      page.on("response", (response) => {
        if (new URL(response.url()).pathname === session && response.request().method() === "POST")
          logins.push(response.status());
        if (isSave(response)) writes.push(response.status());
      });
      const [denied] = await Promise.all([
        page.waitForResponse(isSave),
        page.keyboard.insertText(" Still in port."),
      ]);
      expect(denied.status()).toBe(403);
      expect((await denied.json()).errors[0]).toMatchObject({
        type: "NoPermissionError",
        message: "Authorization failed",
      });
      expect(denied.request().postDataJSON().posts[0].lexical.includes(edited)).toBe(true);

      const dialog = page.getByRole("alertdialog");
      const retry = page.getByRole("button", { name: "Retry", exact: true });
      async function guestDenied() {
        const guest = await fetch(origin + path, { redirect: "manual" });
        expect(guest.status).toBe(403);
        const body = await guest.text();
        expect(
          [fixture.title, fixture.body, "Still in port.", post.uuid].some((value) =>
            body.includes(value),
          ),
        ).toBe(false);
      }
      async function retained(stage: string) {
        expect(page.url() === editor, stage + " editor route").toBe(true);
        const copy = {
          text: await text.innerText(),
          writes: writes.filter((status) => status === 200).length,
        };
        if (stage === "reconnect" && mode === "changed-edit") copy.text = fixture.body;
        if (stage === "reconnect" && mode === "changed-count") copy.writes++;
        expect(copy.text, stage + " retained edit").toBe(edited);
        expect(copy.writes, stage + " successful writes").toBe(0);
        const saved = await privateDraft(observer, path);
        expect(
          saved.updated_at === before.updated_at && saved.lexical === before.lexical,
          stage + " original revision",
        ).toBe(true);
        await guestDenied();
      }
      await dialog.waitFor();
      const email = dialog.getByLabel("Email", { exact: true });
      expect((await email.inputValue()) === fixture.email).toBe(true);
      expect(await email.evaluate((element) => (element as HTMLInputElement).readOnly)).toBe(true);
      await retained("refusal");
      await capture(page, "refusal");
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await dialog.waitFor({ state: "hidden" });
      await retained("cancel");
      await capture(page, "cancel");
      await page.context().setOffline(true);
      await page.waitForFunction(() => !navigator.onLine);
      await page.context().setOffline(false);
      await page.waitForFunction(() => navigator.onLine);
      // Both editors debounce a draft edit for three seconds.
      await delay(3500);
      await retained("reconnect");
      await capture(page, "reconnect");
      expect(writes).toEqual([403]);
      expect(logins).toEqual([]);
      expect((await page.request.get(me)).status()).toBe(403);
      await retry.click();
      await expect.poll(() => writes.slice()).toEqual([403, 403]);
      await dialog.waitFor();
      await retained("retry");
      await capture(page, "retry");
      async function signIn(secret: string) {
        try {
          await dialog.locator('input[type="password"]').fill(secret);
        } catch {
          throw new Error("Password input unavailable");
        }
        const [login] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === session && r.request().method() === "POST",
          ),
          dialog.getByRole("button", { name: "Sign in" }).click(),
        ]);
        return login;
      }
      expect((await signIn(randomUUID())).status()).toBe(422);
      await dialog.getByText("Your email or password is incorrect.", { exact: true }).waitFor();
      expect((await page.request.get(me)).status()).toBe(403);
      await retained("invalid");
      await capture(page, "invalid");
      expect(writes).toEqual([403, 403]);
      const login = await signIn(password);
      expect(login.status()).toBe(mode === "fresh-device" ? 403 : 201);
      if (login.status() === 403) {
        expect((await login.json()).errors[0]).toMatchObject({
          type: "Needs2FAError",
          code: "2FA_NEW_DEVICE_DETECTED",
        });
        expect((await page.request.get(me)).status()).toBe(403);
        await retained("challenge");
        const code = await freshCode(mailUrl, 2);
        await dialog.getByLabel("Verification code").waitFor();
        await capture(page, "challenge");
        try {
          await dialog.getByLabel("Verification code").fill(code);
        } catch {
          throw new Error("Challenge input unavailable");
        }
        const [verified] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === session + "verify/" && r.request().method() === "PUT",
          ),
          dialog.getByRole("button", { name: "Verify", exact: true }).click(),
        ]);
        expect(verified.status()).toBe(200);
      }
      await dialog.waitFor({ state: "hidden" });
      await expect.poll(() => writes.slice(), { timeout: 10000 }).toEqual([403, 403, 200]);
      await delay(3500);
      expect(writes).toEqual([403, 403, 200]);
      expect((await currentStaff(page, "Owner")) === owner.id).toBe(true);
      expect(page.url() === editor).toBe(true);
      expect(logins).toEqual([422, login.status()]);
      await capture(page, "saved");
      const latest = await privateDraft(observer, path);
      expect(latest.updated_at !== before.updated_at).toBe(true);
      expect(latest.lexical.includes(edited)).toBe(true);
      await guestDenied();
      await observer.goto(editor);
      await observer.getByTestId("editor-body").getByText(edited, { exact: true }).waitFor();
      await capture(observer, "reopened");
    },
    { port: 28280 },
  );
});

// Exercise the account switch separately on a disposable Worker.
if (worker && mode === "switch-at-write") {
  test("Switching staff during recovery cannot transfer a pending draft edit", async () => {
    await withMemberPublication(
      async (publication) => {
        const { page, password, owner, origin, mailUrl } = publication;
        const observer = await signInOwners(publication);
        const { editor, path } = await createDraft(page, origin);
        const before = await privateDraft(observer, path);
        const text = await signOutWhileEditing(page, editor, path);
        await page.keyboard.insertText(" Still in port.");
        const dialog = page.getByRole("alertdialog");
        await dialog.waitFor();
        // Hold the genuine draft read while another tab in this context
        // switches to an equally authorized Editor. No credentials are copied.
        const [other] = await Promise.all([
          page.context().waitForEvent("page"),
          page.evaluate(() => {
            window.open("about:blank", "_blank", "noopener");
          }),
        ]);
        expect(other.context() === page.context()).toBe(true);
        await page.bringToFront();
        let switched = false;
        const writes: number[] = [];
        page.on("response", (response) => {
          if (new URL(response.url()).pathname === path && response.request().method() === "PUT")
            writes.push(response.status());
        });
        await page.route(
          (url) => url.origin === origin && url.pathname === path,
          async (route) => {
            if (route.request().method() !== "GET" || switched) return route.continue();
            const response = await route.fetch();
            expect(response.status()).toBe(200);
            expect((await currentStaff(other, "Owner")) === owner.id).toBe(true);
            expect((await other.request.delete(session)).status()).toBe(204);
            await inviteEditor(observer.request, other, origin, mailUrl);
            expect((await currentStaff(page, "Editor")) !== owner.id).toBe(true);
            switched = true;
            await route.fulfill({ response });
          },
        );
        await dialog.locator('input[type="password"]').fill(password);
        await dialog.getByRole("button", { name: "Sign in" }).click();
        await expect.poll(() => writes.slice(), { timeout: 15000 }).toEqual([403]);
        expect(switched).toBe(true);
        await page
          .getByText("Sign in as the original writer before retrying this save.", { exact: true })
          .waitFor();
        await delay(3500);
        expect(writes).toEqual([403]);
        expect((await currentStaff(page, "Editor")) !== owner.id).toBe(true);
        expect(page.url() === editor).toBe(true);
        expect(await text.innerText()).toBe(edited);
        const latest = await privateDraft(observer, path);
        expect(latest.updated_at === before.updated_at && latest.lexical === before.lexical).toBe(
          true,
        );
      },
      { port: 28280 },
    );
  });
}

if (worker && mode === "switch-writer") {
  test("Changing staff after a failed save cannot transfer a draft on Retry", async () => {
    await withMemberPublication(
      async (publication) => {
        const { page, owner, origin, mailUrl } = publication;
        const observer = await signInOwners(publication);
        const { editor, path } = await createDraft(page, origin);
        const before = await privateDraft(observer, path);
        const text = await openEditor(page, editor);
        const writes: number[] = [];
        page.on("response", (r) => {
          if (r.request().method() === "PUT" && new URL(r.url()).pathname === path)
            writes.push(r.status());
        });
        await page.route(
          (url) => url.origin === origin && url.pathname === path,
          (route) => route.fulfill({ status: 500, json: { errors: [{ message: "Save failed" }] } }),
          { times: 1 },
        );
        await page.keyboard.insertText(" Still in port.");
        const retry = page.getByRole("button", { name: "Retry", exact: true });
        await retry.waitFor();
        expect(writes).toEqual([500]);
        expect((await page.request.delete(session)).status()).toBe(204);
        await inviteEditor(observer.request, page, origin, mailUrl);
        expect((await currentStaff(page, "Editor")) !== owner.id).toBe(true);
        await retry.click();
        await page
          .getByText("Sign in as the original writer before retrying this save.", { exact: true })
          .waitFor();
        await delay(3500);
        expect(writes).toEqual([500, 403]);
        expect(await page.getByRole("alertdialog").isVisible()).toBe(false);
        expect(await text.innerText()).toBe(edited);
        const latest = await privateDraft(observer, path);
        expect(latest.updated_at === before.updated_at && latest.lexical === before.lexical).toBe(
          true,
        );
      },
      { port: 28280 },
    );
  });

  test("Changing staff after Cancel cannot replay the first writer's edit", async () => {
    await withMemberPublication(
      async (publication) => {
        const { page, owner, origin, mailUrl } = publication;
        const observer = await signInOwners(publication);
        const { editor, path } = await createDraft(page, origin);
        const before = await privateDraft(observer, path);
        const text = await signOutWhileEditing(page, editor, path);
        let attempts = 0;
        page.on("request", (r) => {
          if (r.method() === "PUT" && new URL(r.url()).pathname === path) attempts++;
        });
        await page.keyboard.insertText(" Still in port.");
        const dialog = page.getByRole("alertdialog");
        await dialog.getByRole("button", { name: "Cancel" }).click();
        await dialog.waitFor({ state: "hidden" });
        expect(attempts).toBe(1);
        await inviteEditor(observer.request, page, origin, mailUrl);
        expect((await currentStaff(page, "Editor")) !== owner.id).toBe(true);
        await page.getByRole("button", { name: "Retry", exact: true }).click();
        await page
          .getByText("Sign in as the original writer before retrying this save.", { exact: true })
          .waitFor();
        await delay(3500);
        expect(attempts).toBe(1);
        expect(await dialog.isVisible()).toBe(false);
        expect(page.url() === editor).toBe(true);
        expect(await text.innerText()).toBe(edited);
        const latest = await privateDraft(observer, path);
        expect(latest.updated_at === before.updated_at && latest.lexical === before.lexical).toBe(
          true,
        );
      },
      { port: 28280 },
    );
  });
}
