import { isDeepStrictEqual } from "node:util";
import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const zone = "Pacific/Auckland";
const day = 86400000;
const time = "02:35";
const posts = admin + "posts/";
const mode = import.meta.env.MODE;
const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: zone,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

// A UTC day brackets each Auckland change. Count matches independently
// of the editors by formatting possible UTC minutes in local wall time.
function transition(label: string) {
  const earliest = Date.now() + 7 * day;
  const start = Math.floor(earliest / day) * day;
  const offset = (ms: number) => Date.parse(clock.format(ms).replace(" ", "T") + "Z") - ms;
  for (let end = start + day; end <= start + 400 * day; end += day) {
    const delta = offset(end) - offset(end - day);
    if (delta !== (label === "gap" ? 3600000 : -3600000)) continue;
    // Include a change exactly a week away, even within the first UTC day.
    let change = end - day;
    while (change < end && offset(change) === offset(end - day)) change += 60000;
    if (change < earliest) continue;
    const date = clock.format(end).slice(0, 10);
    const prior = clock.format(end - day).slice(0, 10);
    const labels = (date: string, minute: string) => {
      const wall = Date.parse(date + "T" + minute + "Z");
      const matches: string[] = [];
      for (let instant = wall - day; instant <= wall + day; instant += 60000) {
        if (clock.format(instant) !== date + " " + minute) continue;
        const hours = (wall - instant) / 3600000;
        expect([12, 13]).toContain(hours);
        matches.push(hours === 13 ? "NZDT" : "NZST");
      }
      return matches;
    };
    const gap = label === "gap";
    expect(labels(prior, time)).toEqual([gap ? "NZST" : "NZDT"]);
    expect(labels(date, time)).toEqual(gap ? [] : ["NZDT", "NZST"]);
    if (gap) expect(labels(date, "03:35")).toEqual(["NZDT"]);
    expect(labels(date, "04:35")).toEqual([gap ? "NZDT" : "NZST"]);
    return { prior, date, gap };
  }
  throw new Error("Missing Auckland transition: " + label);
}

async function capture(page: Page, label: string, scene: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    );
  });
  if (mode.startsWith("changed")) return;
  await page.screenshot({
    path: `test-results/scheduling-auckland-picker/${worker ? "worker" : "ghost"}-${label}-${scene}.png`,
    animations: "disabled",
    mask: [page.getByText(/\/p\/[a-z0-9-]{10,}/i), page.locator('[data-testid="user-menu"]')],
  });
}

async function visit(page: Page, guest: Page, label: string, checkMail: () => Promise<void>) {
  const { date, prior, gap } = transition(label);
  const title = "Harbour " + label;
  const body = "Arrival " + label + ".";
  await page.goto("/ghost/#/editor/post/");
  expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("UTC");
  expect(page.viewportSize()).toEqual({ width: 1280, height: 720 });
  const [created] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === posts && r.request().method() === "POST",
    ),
    (async () => {
      await page.getByTestId("editor-title-input").fill(title);
      await page.getByTestId("editor-body").getByRole("textbox").first().click();
      await page.keyboard.type(body);
    })(),
  ]);
  expect(created.status()).toBe(201);
  const { id } = (await created.json()).posts[0];
  const path = posts + id + "/";
  const read = async () => {
    const response = await page.request.get(
      path + "?formats=html,lexical&include=email,newsletter",
    );
    expect(response.status()).toBe(200);
    const rows = (await response.json()).posts;
    expect(rows).toHaveLength(1);
    return rows[0];
  };
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(async () => (await read()).html).toBe(`<p>${body}</p>`);
  const draft = await read();
  expect(draft.status).toBe("draft");
  expect(draft.title).toBe(title);
  const origin = new URL(page.url()).origin;
  // Preserve the harness origin filter and permit only same-origin editor presence.
  let attempts = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (["GET", "HEAD", "OPTIONS"].includes(request.method())) return route.fallback();
    const url = new URL(request.url());
    if (
      url.origin === origin &&
      request.method() === "POST" &&
      [admin + "presence/", admin + "presence/leave/"].includes(url.pathname)
    )
      return route.fallback();
    attempts++;
    return route.abort();
  });

  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByTestId("publish-setting-publish-at").getByRole("button").click();
  await page.getByRole("radio", { name: "Schedule for later", exact: true }).click();
  const pickerDate = page.getByTestId("publish-schedule-date");
  const pickerTime = page.getByTestId("publish-schedule-time");

  async function observe(scene: string) {
    await capture(page, label, scene);
    return {
      date: await pickerDate.inputValue(),
      time: await pickerTime.inputValue(),
      zone: (await pickerTime.locator("..").innerText()).trim(),
      dateInvalid: await pickerDate.getAttribute("aria-invalid"),
      timeInvalid: await pickerTime.getAttribute("aria-invalid"),
      warnings: await page.getByRole("dialog").getByRole("alert").allInnerTexts(),
    };
  }

  await pickerDate.fill(prior);
  await pickerDate.blur();
  await pickerTime.fill(time);
  await pickerTime.blur();
  const held = await observe("held");
  const valid = { dateInvalid: null, timeInvalid: null, warnings: [] };
  expect(held).toEqual({ date: prior, time, zone: gap ? "NZST" : "NZDT", ...valid });

  // Only change the day. Editing the time on the target day uses a different operation.
  await pickerDate.fill(date);
  await pickerDate.blur();
  const observed = await observe("transition");
  await pickerTime.fill("04:35");
  await pickerTime.blur();
  expect(await observe("recovery")).toEqual({
    date,
    time: "04:35",
    zone: gap ? "NZDT" : "NZST",
    ...valid,
  });
  await page.keyboard.press("Escape");
  await pickerDate.waitFor({ state: "hidden" });
  expect(draft).toMatchObject({
    id,
    title,
    html: `<p>${body}</p>`,
    published_at: null,
    email: null,
    newsletter: null,
  });
  assert(draft.slug && draft.updated_at && draft.lexical);
  expect(await read()).toEqual(draft);
  const denied = await guest.request.get("/" + draft.slug + "/", { maxRedirects: 0 });
  expect(denied.status()).toBe(404);
  const html = await denied.text();
  expect(html.includes(title) || html.includes(body)).toBe(false);
  await checkMail();
  expect(attempts).toBe(0);
  expect(observed.date).toBe(date);
  // Ordinary Worker runs pin the observed differences. --mode strict always uses Ghost.
  const knownDifference = worker && mode !== "strict";
  const refused = gap && knownDifference;
  const minute = gap && mode === "changed" ? observed.time.slice(0, 4) + "6" : observed.time;
  const abbreviation =
    !gap && mode === "changed-zone" ? (observed.zone === "NZDT" ? "NZST" : "NZDT") : observed.zone;
  expect.soft(minute, label + " wall minute").toBe(gap && !refused ? "03:35" : time);
  expect
    .soft(abbreviation, label + " abbreviation")
    .toBe(refused ? "" : !gap && knownDifference ? "NZST" : "NZDT");
  expect.soft(observed.dateInvalid, label + " invalid date").toBe(refused ? "true" : null);
  expect.soft(observed.timeInvalid, label + " invalid time").toBe(refused ? "true" : null);
  expect
    .soft(observed.warnings, label + " warnings")
    .toEqual(refused ? ['Use a valid date and a time in 24-hour format, such as "15:00".'] : []);
}

test.each(["gap", "fold"])("Hold 02:35 while changing the Auckland date (%s)", async (label) => {
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl }) => {
      const login = admin + "session/";
      const data = { username: fixture.email, password };
      expect((await page.request.post(login, { data })).status()).toBe(201);
      const settings = admin + "settings/";
      const save = await page.request.put(settings, {
        data: { settings: [{ key: "timezone", value: zone }] },
      });
      expect(save.status()).toBe(200);
      const editor = await openViewer({ timezoneId: "UTC" });
      expect((await editor.request.post(login, { data })).status()).toBe(403);
      const mailbox = async (): Promise<{ to: string; subject: string }[]> =>
        (await fetch(mailUrl)).json();
      const mail = await mailbox();
      const token = mail
        .find(
          (row) => row.to === fixture.email && row.subject.includes("sign in verification code"),
        )
        ?.subject.match(/^(\d{6}) /)?.[1];
      assert(token, "Missing local device verification");
      expect((await editor.request.put(login + "verify/", { data: { token } })).status()).toBe(200);
      const fresh = await editor.request.get(settings);
      expect(fresh.status()).toBe(200);
      const rows: { key: string; value: unknown }[] = (await fresh.json()).settings;
      expect(rows.filter((row) => row.key === "timezone").map((row) => row.value)).toEqual([zone]);
      const guest = await openViewer();
      await visit(editor, guest, label, async () => {
        expect(isDeepStrictEqual(await mailbox(), mail), "Unchanged local inbox").toBe(true);
      });
    },
    { port: 28586 },
  );
});
