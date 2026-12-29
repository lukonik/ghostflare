import type { Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const zone = "Pacific/Auckland";
const day = 86400000;
const time = "00:35";
const posts = admin + "posts/";
const changed = import.meta.env.MODE === "changed";
const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: zone,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function offset(ms: number) {
  return Date.parse(clock.format(ms).replace(" ", "T") + "Z") - ms;
}

// Search the real future calendar. Enumerate possible instants independently of the editor.
function dates() {
  const start = Math.ceil(Date.now() / day) * day + 3 * day;
  let boundary = start + day;
  while (offset(boundary) === offset(start)) {
    boundary += day;
    assert(boundary <= start + 400 * day, "Expected an Auckland offset transition");
  }
  let transition = boundary - day;
  while (offset(transition) === offset(start)) transition += 60000;
  const localDay = Date.parse(clock.format(transition).slice(0, 10) + "T00:00Z");
  const cases = [-day, day].map((delta) => {
    const date = new Date(localDay + delta).toISOString().slice(0, 10);
    const wall = Date.parse(`${date}T${time}Z`);
    const matches: number[] = [];
    for (let instant = wall - day; instant <= wall + day; instant += 60000) {
      if (clock.format(instant) === `${date} ${time}`) matches.push(instant);
    }
    expect(matches).toHaveLength(1);
    const instant = matches[0]!;
    const hours = (wall - instant) / 3600000;
    expect([12, 13]).toContain(hours);
    const label = hours === 13 ? "NZDT" : "NZST";
    const calendar = new Date(wall);
    const month = calendar.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    const number = calendar.getUTCDate();
    const suffix = new Intl.PluralRules("en", { type: "ordinal" }).select(number);
    const endings: Record<string, string> = { one: "st", two: "nd", few: "rd" };
    const ordinal = number + (endings[suffix] ?? "th");
    return {
      date,
      label,
      minute: new Date(instant).toISOString().slice(0, 16),
      review: `${number} ${month.slice(0, 3)} ${date.slice(0, 4)} at ${time}`,
      completion: `on ${month} ${ordinal}`,
      list: `at ${time} (UTC+${hours}) on ${date.slice(8)} ${month.slice(0, 3)} ${date.slice(0, 4)}`,
    };
  });
  expect(new Set(cases.map((item) => item.label)).size).toBe(2);
  return cases;
}

async function capture(page: Page, label: string, scene: string) {
  if (changed) return;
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
  await page.screenshot({
    path: `test-results/scheduling-auckland/${worker ? "worker" : "ghost"}-${label}-${scene}.png`,
    animations: "disabled",
    mask: [page.getByText(/\/p\/[a-z0-9-]{10,}/i), page.locator('[data-testid="user-menu"]')],
  });
}

async function schedule(page: Page, guest: Page, slot: ReturnType<typeof dates>[number]) {
  const { date, label, minute, review, completion } = slot;
  const title = "Ferry " + label;
  const body = "Departure " + label + ".";
  // A real navigation clears the prior draft's editor and list state.
  await page.goto("about:blank");
  await page.goto("/ghost/#/editor/post/");
  expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("UTC");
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
    const response = await page.request.get(path + "?formats=html,lexical");
    expect(response.status()).toBe(200);
    const rows = (await response.json()).posts;
    expect(rows).toHaveLength(1);
    return rows[0];
  };
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(async () => (await read()).html).toBe(`<p>${body}</p>`);
  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const draft = await read();
  expect(draft.status).toBe("draft");
  await page.getByTestId("publish-setting-publish-at").getByRole("button").click();
  await page.getByRole("radio", { name: "Schedule for later", exact: true }).click();
  const pickerDate = page.getByTestId("publish-schedule-date");
  const pickerTime = page.getByTestId("publish-schedule-time");
  await pickerDate.fill(date);
  await pickerDate.blur();
  await pickerTime.fill(time);
  await pickerTime.blur();
  expect.soft(await pickerDate.inputValue()).toBe(date);
  expect.soft(await pickerTime.inputValue()).toBe(time);
  expect
    .soft(await page.getByText(label, { exact: true }).first().isVisible(), "Picker zone " + label)
    .toBe(true);
  await capture(page, label, "picker");
  await page.getByTestId("publish-continue").click();
  const confirm = page.getByTestId("publish-confirm");
  const action = await confirm.innerText();
  expect(action).toMatch(/^Publish post, on /);
  expect.soft(action).toBe("Publish post, " + completion);
  const detail = await page.getByTestId("publish-flow-confirm").innerText();
  expect(detail).toMatch(/\bOn [^\n]+ your post will be published on your site\./);
  expect.soft(detail).toContain(review);
  await capture(page, label, "review");
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === path &&
        r.request().method() === "PUT" &&
        r.request().postDataJSON().posts[0].status === "scheduled",
    ),
    confirm.click(),
  ]);
  expect(response.status()).toBe(200);
  const sent = response.request().postDataJSON().posts[0];
  const rows = (await response.json()).posts;
  expect(rows).toHaveLength(1);
  const saved = rows[0];
  const dialog = page.getByRole("dialog").filter({ hasText: "All set!" });
  await dialog.waitFor();
  expect.soft(await dialog.innerText()).toContain(title);
  expect.soft(await dialog.getByText("All set!", { exact: true }).isVisible()).toBe(true);
  expect.soft(await dialog.innerText()).toContain(body);
  // The posts-list celebration has no visible date. The Worker also describes it to screen readers.
  if (worker)
    await dialog
      .getByText(`Your post will be published on ${review} ${label}.`, { exact: true })
      .waitFor();
  await capture(page, label, "success");
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await dialog.waitFor({ state: "hidden" });
  const row = page
    .getByTestId("post-list-item-link")
    .filter({ hasText: title })
    .filter({ hasText: "Scheduled" });
  // Ghost mounts the desktop scheduling details only on hover.
  await row.hover();
  await expect.poll(() => row.innerText()).toContain(slot.list);
  await capture(page, label, "list");
  await row.click();
  await page.getByTestId("editor-status").filter({ hasText: "Scheduled" }).waitFor();
  await page.getByTestId("editor-body").getByText(body, { exact: true }).waitFor();
  expect(await page.getByTestId("editor-title-input").inputValue()).toBe(title);
  const settings = page.getByTestId("settings-menu-toggle");
  if ((await settings.getAttribute("aria-expanded")) !== "true") await settings.click();
  const reopenedDate = page.getByTestId("settings-publish-date");
  const reopenedTime = page.getByTestId("settings-publish-time");
  await reopenedTime.waitFor();
  expect.soft(await reopenedDate.isDisabled()).toBe(true);
  expect.soft(await reopenedTime.isDisabled()).toBe(true);
  expect.soft(await reopenedDate.inputValue()).toBe(date);
  expect.soft(await reopenedTime.inputValue()).toBe(time);
  expect
    .soft(
      await page.getByText(label, { exact: true }).first().isVisible(),
      "Reopened zone " + label,
    )
    .toBe(true);
  expect
    .soft(await page.getByTestId("settings-publish-date-note").innerText())
    .toContain("Use the publish menu to re-schedule");
  // Wait for the sliding sidebar to settle before retaining the private comparison.
  const note = page.getByTestId("settings-publish-date-note");
  await note.click({ trial: true });
  await reopenedDate.evaluate((field) =>
    field.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  for (const field of [reopenedDate, reopenedTime, note]) {
    await expect
      .poll(
        () =>
          field.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return (
              rect.left >= 0 &&
              rect.right <= innerWidth &&
              rect.top >= 0 &&
              rect.bottom <= innerHeight &&
              element.contains(
                document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
              )
            );
          }),
        { message: "Scheduled date, time and note are in view" },
      )
      .toBe(true);
  }
  await capture(page, label, "reopen");

  const reopened = await read();
  for (const post of [saved, reopened]) {
    expect.soft(post.id === id).toBe(true);
    expect.soft(post.status).toBe("scheduled");
    expect.soft(post.title).toBe(title);
    expect.soft(post.slug === draft.slug).toBe(true);
    expect.soft(post.email).toBeNull();
  }
  expect.soft(reopened.html).toBe(`<p>${body}</p>`);
  expect.soft(reopened.published_at).toBe(saved.published_at);
  const observed = changed
    ? new Date(Date.parse(reopened.published_at) + 60000).toISOString()
    : reopened.published_at;
  for (const [stage, stamp] of Object.entries({
    sent: sent.published_at,
    saved: saved.published_at,
    reopened: observed,
  })) {
    expect
      .soft(stamp, `${label} ${stage} UTC minute`)
      .toMatch(new RegExp("^" + minute + ":[0-5][0-9]\\.000Z$"));
  }
  const denied = await guest.request.get("/" + reopened.slug + "/", { maxRedirects: 0 });
  expect.soft(denied.status()).toBe(404);
  const html = await denied.text();
  expect.soft(html.includes(title) || html.includes(body)).toBe(false);
}

test("Schedule web posts across the next Auckland offset change in a UTC browser", async () => {
  const cases = dates();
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
      for (const slot of cases) await schedule(editor, guest, slot);
      expect((await mailbox()).length).toBe(mail.length);
    },
    { port: 28574 },
  );
});
