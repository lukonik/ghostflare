import { setTimeout as delay } from "node:timers/promises";
import type { Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const session = admin + "session/";
const edited = fixture.body + " Still in port.";
const mode = import.meta.env.MODE;
const gap = worker && mode !== "strict";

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

test("Timed draft save after sign-out retains the edit through cancellation and retry", async () => {
  await withMemberPublication(
    async ({ page, password, origin, openViewer, mailUrl }) => {
      const data = { username: fixture.email, password };
      expect((await page.request.post(session, { data })).status()).toBe(201);
      const observer = await openViewer();
      expect((await observer.request.post(session, { data })).status()).toBe(403);
      const token = await freshCode(mailUrl, 1);
      expect((await observer.request.put(session + "verify/", { data: { token } })).status()).toBe(
        200,
      );

      const created = await page.request.post(admin + "posts/", {
        data: {
          posts: [
            { title: fixture.title, status: "draft", lexical: content(fixture.body).lexical },
          ],
        },
      });
      expect(created.status()).toBe(201);
      const [post] = (await created.json()).posts;
      const path = admin + "posts/" + post.id + "/";
      const editor = origin + "/ghost/#/editor/post/" + post.id + "/";
      const before = await privateDraft(observer, path);
      expect(before.lexical).toContain(fixture.body);
      await page.setViewportSize({ width: 1280, height: 800 });
      const capture = async (stage: string) => {
        if (!process.env.PARITY_CAPTURE) return;
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.screenshot({
          path:
            process.env.PARITY_CAPTURE + "/" + (worker ? "worker" : "ghost") + "-" + stage + ".png",
          animations: "disabled",
        });
      };
      await page.goto(editor);
      const text = page
        .getByTestId("editor-body")
        .getByRole("textbox", { includeHidden: true })
        .first();
      await text.getByText(fixture.body, { exact: true }).waitFor();
      await capture("initial");
      await text.click();
      await page.keyboard.press("End");
      expect((await page.request.delete(session)).status()).toBe(204);
      expect((await page.request.get(path)).status()).toBe(403);

      const writes: number[] = [];
      const isSave = (response: Response) =>
        new URL(response.url()).pathname === path && response.request().method() === "PUT";
      page.on("response", (response) => {
        if (isSave(response)) writes.push(response.status());
      });
      const [denied] = await Promise.all([
        page.waitForResponse(isSave),
        page.keyboard.insertText(" Still in port."),
      ]);
      expect(denied.status()).toBe(403);
      expect((await denied.json()).errors[0].type).toBe("NoPermissionError");
      expect(denied.request().postDataJSON().posts[0].lexical.includes(edited)).toBe(true);

      const dialog = page.getByRole("alertdialog");
      const error = page.getByTestId("editor-save-error");
      const retry = page.getByRole("button", { name: "Retry", exact: true });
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
        const guest = await fetch(origin + path, { redirect: "manual" });
        expect(guest.status).toBe(403);
        const body = await guest.text();
        expect(
          [fixture.title, fixture.body, "Still in port.", post.uuid].some((value) =>
            body.includes(value),
          ),
        ).toBe(false);
      }
      await dialog.or(error).first().waitFor();
      await retained("refusal");
      await capture("refusal");
      const offered = await dialog.isVisible();
      expect.soft(offered, "In-place sign-in").toBe(!gap);
      if (offered) {
        await dialog.getByRole("button", { name: "Cancel" }).click();
        await dialog.waitFor({ state: "hidden" });
        await retained("cancel");
        await capture("cancel");
      }
      await page.context().setOffline(true);
      await page.waitForFunction(() => !navigator.onLine);
      await page.context().setOffline(false);
      await page.waitForFunction(() => navigator.onLine);
      // Both editors debounce a draft edit for three seconds.
      await delay(3500);
      await retained("reconnect");
      await capture("reconnect");
      expect(writes).toEqual([403]);
      await retry.click();
      await expect.poll(() => writes.slice()).toEqual([403, 403]);
      await dialog.or(error).first().waitFor();
      if (!offered) {
        await retained("retry");
        await capture("retry");
        return;
      }
      await dialog.waitFor();
      await capture("retry");
      try {
        await dialog.locator('input[type="password"]').fill(password);
      } catch {
        throw new Error("Password input unavailable");
      }
      const [login] = await Promise.all([
        page.waitForResponse(
          (r) => new URL(r.url()).pathname === session && r.request().method() === "POST",
        ),
        dialog.getByRole("button", { name: "Sign in" }).click(),
      ]);
      if (login.status() === 403) {
        const code = await freshCode(mailUrl, 2);
        try {
          await dialog.getByLabel("Verification code").fill(code);
        } catch {
          throw new Error("Challenge input unavailable");
        }
        await dialog.getByRole("button", { name: "Verify", exact: true }).click();
      } else expect(login.status()).toBe(201);
      await dialog.waitFor({ state: "hidden" });
      await expect.poll(() => writes.slice(), { timeout: 10000 }).toEqual([403, 403, 200]);
      await delay(3500);
      expect(writes).toEqual([403, 403, 200]);
      await capture("saved");
      const latest = await privateDraft(observer, path);
      expect(latest.updated_at !== before.updated_at).toBe(true);
      expect(latest.lexical.includes(edited)).toBe(true);
      await observer.goto(editor);
      await observer.getByTestId("editor-body").getByText(edited, { exact: true }).waitFor();
      if (process.env.PARITY_CAPTURE)
        await observer.screenshot({
          path: process.env.PARITY_CAPTURE + "/ghost-reopened.png",
          animations: "disabled",
        });
    },
    { port: 28569 },
  );
});
