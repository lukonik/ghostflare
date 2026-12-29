import { isDeepStrictEqual } from "node:util";
import { setTimeout } from "node:timers/promises";
import type { Page, Response } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const zone = "Pacific/Auckland";
const day = 86400000;
const time = "11:35";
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

// Select an unambiguous wall minute a week ahead, independently of both editors.
function appointment() {
  const start = Math.ceil(Date.now() / day) * day + 7 * day;
  const date = new Date(start).toISOString().slice(0, 10);
  const matches: number[] = [];
  for (let instant = start - day; instant <= start + day; instant += 60000) {
    if (clock.format(instant) === date + " " + time) matches.push(instant);
  }
  expect(matches).toHaveLength(1);
  const target = matches[0]!;
  const month = new Date(start).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return {
    date,
    target,
    stamp: new Date(target).toISOString(),
    review: `${Number(date.slice(8))} ${month} ${date.slice(0, 4)} at ${time}`,
  };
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
    path: `test-results/scheduling-lead/${worker ? "worker" : "ghost"}-${label}-${scene}.png`,
    animations: "disabled",
    mask: [page.getByText(/\/p\/[a-z0-9-]{10,}/i), page.locator('[data-testid="user-menu"]')],
  });
}

const visits = [
  { label: "valid", lead: 15000, expired: false },
  { label: "expired", lead: -1000, expired: true },
  { label: "5000", lead: 5000, expired: false },
  { label: "4999", lead: 4999, expired: false },
  { label: "4500", lead: 4500, expired: false },
  { label: "4001", lead: 4001, expired: false },
  { label: "4000", lead: 4000, expired: true },
];

async function visit(page: Page, guest: Page, { label, lead, expired }: (typeof visits)[number]) {
  const { date, target, stamp, review } = appointment();
  const title = "Ferry " + label;
  const body = "Departure " + label + ".";
  // Freeze only browser Date, keeping timers live and the server clock real.
  await page.clock.setFixedTime(new Date(target - 120000));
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
  // Block all writes including immediate publication and delivery. Only a single
  // web schedule can pass, and only in the valid branch. Revert via the Owner API.
  const origin = new URL(page.url()).origin;
  const owner = await page.request.get(admin + "users/me/");
  expect(owner.status()).toBe(200);
  const userPath = admin + "users/" + (await owner.json()).users[0].id + "/";
  let attempts = 0;
  let confirming = false;
  let permitted = false;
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
    // Ghost's success navigation also requests list counts and updates the Owner.
    // Abort these unrelated calls without counting them as post transitions.
    if (
      permitted &&
      url.origin === origin &&
      ((request.method() === "PUT" && url.pathname === userPath) ||
        (request.method() === "POST" &&
          [admin + "stats/posts-visitor-counts/", admin + "stats/posts-member-counts/"].includes(
            url.pathname,
          )))
    )
      return route.abort();
    attempts++;
    if (
      confirming &&
      !expired &&
      attempts === 1 &&
      request.method() === "PUT" &&
      url.origin === origin &&
      url.pathname === path &&
      [...url.searchParams.keys()].every((key) =>
        ["formats", "include", "save_revision", "source"].includes(key),
      )
    ) {
      const rows = request.postDataJSON()?.posts;
      const post = rows?.[0];
      if (
        rows?.length === 1 &&
        post?.status === "scheduled" &&
        post.updated_at === draft.updated_at &&
        post.published_at === stamp &&
        Object.keys(post).every(
          (key) =>
            ["status", "published_at", "updated_at"].includes(key) ||
            isDeepStrictEqual(post[key], draft[key]),
        )
      ) {
        permitted = true;
        return route.fallback();
      }
    }
    return route.abort();
  });

  // SQLite revisions have whole-second precision. Only the browser Date is synthetic.
  await setTimeout(Math.max(0, Date.parse(draft.updated_at) + 1000 - Date.now()));
  await page.mouse.move(890, 33);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByTestId("publish-setting-publish-at").getByRole("button").click();
  await page.getByRole("radio", { name: "Schedule for later", exact: true }).click();
  const pickerDate = page.getByTestId("publish-schedule-date");
  const pickerTime = page.getByTestId("publish-schedule-time");
  await pickerDate.fill(date);
  await pickerDate.blur();
  expect(await pickerTime.inputValue()).not.toBe(time);
  await pickerTime.fill(time);
  await pickerTime.blur();

  expect(await pickerDate.inputValue()).toBe(date);
  expect(await pickerTime.inputValue()).toBe(time);
  await page.getByTestId("publish-continue").click();
  const confirm = page.getByTestId("publish-confirm");
  const detail = page.getByTestId("publish-flow-confirm");
  expect(await confirm.innerText()).toMatch(/^Publish post, on /);
  expect(await detail.innerText()).toContain(
    `On ${review} your post will be published on your site.`,
  );
  const error = page.getByTestId("publish-confirm-error");
  expect(await error.isVisible()).toBe(false);
  const now = () => page.evaluate(() => Date.now());
  const opened = await now();
  expect(target - opened).toBe(120000);
  await capture(page, label, "review");
  await page.clock.setFixedTime(new Date(target - lead));
  const delayed = await now();
  expect(delayed - opened).toBeGreaterThan(90000);
  expect(target - delayed).toBe(lead);
  const iso = new Date(target - lead).toISOString();
  expect(await page.evaluate(() => new Date().toISOString())).toBe(iso);
  expect(await read()).toEqual(draft);
  expect(await error.isVisible()).toBe(false);
  expect(target - Date.now()).toBeGreaterThan(5 * day);

  const privateRead = async () => {
    const denied = await guest.request.get("/" + draft.slug + "/", { maxRedirects: 0 });
    expect(denied.status()).toBe(404);
    const html = await denied.text();
    expect(html.includes(title) || html.includes(body)).toBe(false);
  };
  const contents = {
    id,
    title,
    slug: draft.slug,
    lexical: draft.lexical,
    visibility: "public",
    email: null,
    newsletter: null,
  };
  expect(draft.html).toBe(`<p>${body}</p>`);
  expect(draft).toMatchObject({ ...contents, status: "draft", published_at: null });
  assert(draft.updated_at && draft.lexical);
  expect(attempts).toBe(0);
  confirming = true;
  const dialog = page.getByRole("dialog").filter({ hasText: "All set!" });
  const clicks = await confirm.evaluateHandle((button) => {
    const samples: { now: number; iso: string }[] = [];
    document.addEventListener(
      "click",
      (event) => {
        if (event.composedPath().includes(button))
          samples.push({ now: Date.now(), iso: new Date().toISOString() });
      },
      { capture: true, once: true },
    );
    return samples;
  });
  try {
    const writes: Response[] = [];
    page.on("response", (r) => {
      if (new URL(r.url()).pathname === path && r.request().method() === "PUT") writes.push(r);
    });
    await confirm.click();
    const measured = await clicks.jsonValue();
    expect(measured).toEqual([{ now: target - lead, iso }]);
    const observed = target - measured[0]!.now;
    const copied =
      import.meta.env.MODE === "changed-lead" && lead === 5000 ? observed - 1 : observed;
    expect.soft(copied, "Confirmation lead").toBe(lead);
    await dialog.or(error).waitFor();
    const refused = await error.isVisible();
    // Ordinary Worker visits track its observed refusals. --mode strict requires Ghost's outcome.
    const strict = import.meta.env.MODE === "strict";
    const expected = worker && !strict ? lead < 5000 : expired;
    expect.soft(refused, "Refusal at " + lead + " ms").toBe(expected);
    if (refused) {
      expect(await detail.innerText()).toContain(review);
      expect(await confirm.innerText()).toMatch(/^Publish post, on /);
      const warning = await error.innerText();
      expect
        .soft(changed ? warning.replace("passed", "changed") : warning, "Expired warning")
        .toBe("The scheduled time has passed. Go back and choose a future date and time.");
      expect(await confirm.isEnabled()).toBe(true);
      await capture(page, label, "warning");
      expect(await read()).toEqual(draft);
      await privateRead();
      await page.getByTestId("publish-back-to-settings").click();
      const timing = page.getByTestId("publish-setting-publish-at").getByRole("button");
      if (!(await pickerTime.isVisible())) await timing.click();
      expect(await pickerDate.inputValue()).toBe(date);
      expect(await pickerTime.inputValue()).toBe(time);
      await pickerTime.fill("12:05");
      await pickerTime.blur();
      expect(await pickerDate.inputValue()).toBe(date);
      expect(await pickerTime.inputValue()).toBe("12:05");
      await page.getByTestId("publish-continue").click();
      expect(await detail.innerText()).toContain(review.replace(time, "12:05"));
      expect(await error.isVisible()).toBe(false);
      await capture(page, label, "corrected");
      expect(await read()).toEqual(draft);
      expect(attempts).toBe(0);
      return;
    }
    expect(writes).toHaveLength(1);
    const [result] = writes;
    assert(result);
    expect(permitted).toBe(true);
    expect(result.status()).toBe(200);
    const sent = result.request().postDataJSON().posts[0];
    expect(sent).toMatchObject({
      status: "scheduled",
      updated_at: draft.updated_at,
      published_at: stamp,
    });
    const rows = (await result.json()).posts;
    expect(rows).toHaveLength(1);
    const saved = rows[0];
    expect(await dialog.innerText()).toContain(title);
    expect(await dialog.innerText()).toContain(body);
    await capture(page, label, "success");
    const fresh = await read();
    expect(fresh.html).toBe(draft.html);
    for (const post of [saved, fresh]) {
      expect(post).toMatchObject({ ...contents, status: "scheduled", published_at: stamp });
    }
    expect(fresh.updated_at).toBe(saved.updated_at);
    expect(Date.parse(fresh.updated_at)).toBeGreaterThan(Date.parse(draft.updated_at));
    expect
      .soft(
        changed
          ? new Date(Date.parse(fresh.published_at) + 60000).toISOString()
          : fresh.published_at,
        "Delayed UTC instant",
      )
      .toBe(stamp);
    await privateRead();
  } finally {
    const post = await read();
    if (permitted) expect.soft(post.status).toBe("scheduled");
    if (post.status === "scheduled") {
      const revert = await page.request.put(path, {
        data: { posts: [{ status: "draft", updated_at: post.updated_at, published_at: null }] },
      });
      expect(revert.status()).toBe(200);
      expect(await read()).toMatchObject({ ...contents, status: "draft", published_at: null });
    }
    await privateRead();
    expect(attempts).toBe(permitted ? 1 : 0);
  }
}

test.each(visits)("Delay a web schedule review ($label)", async (scenario) => {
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
      await visit(editor, guest, scenario);
      expect((await mailbox()).length).toBe(mail.length);
    },
    { port: 28582 },
  );
});
