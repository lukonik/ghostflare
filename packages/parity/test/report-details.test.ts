import type { Locator, Request } from "playwright";
import { expect, test } from "vitest";
import { adminComments, authorName, json, readerName } from "../comment-fixture";
import { initialRoutes, reportedAnswer, reportQueue } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const target = worker ? "worker" : process.env.PARITY_COMMENTS_BUNDLE ? "ghost" : "packaged";
const timestamp = expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
const uuid = expect.stringMatching(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
const meta = (total: number) => ({
  pagination: { page: 1, limit: 15, pages: 1, total, next: null, prev: null },
});

test("Only staff can open the report on the linked direct answer", async () => {
  let reporterToken: string | undefined;
  await withReplyReaders(2915, async (staff, author, reader, authorId, openViewer) => {
    const guest = await openViewer();
    const reads: Request[] = [];
    const writes: Request[] = [];
    function observe(req: Request) {
      const { pathname } = new URL(req.url());
      if (pathname.startsWith(adminComments) && pathname.endsWith("/reports/")) reads.push(req);
      // Ghost also writes staff preferences when Admin loads.
      if (
        req.method() !== "GET" &&
        (pathname.startsWith(adminComments) || pathname.startsWith(admin + "members/"))
      )
        writes.push(req);
    }
    staff.on("request", observe);
    const { id, child, width, before, visit, queue, readerId, publicPath, rows, row } =
      await reportedAnswer(staff, author, reader, authorId, guest);
    const phone = width === 390;
    const question = rows.filter({ hasText: authorName }).filter({ hasText: "Which pier?" });
    const zero = question.getByText("0", { exact: true }).last();
    const reports = row.getByRole("button", { name: "1", exact: true });
    const menu = row.getByRole("button", { name: "Comment actions" });
    const dialog = staff.getByRole("dialog", { name: "1 report", exact: true });
    const ok = dialog.getByRole("button", { name: "OK", exact: true });
    const links = dialog.getByRole("link");
    const press = (key: string) => staff.keyboard.press(key);
    const checkFocus = (item: Locator) =>
      expect.poll(() => item.evaluate((el) => el === document.activeElement)).toBe(true);
    async function capture(scene: string) {
      if (!changed)
        await staff.screenshot({
          animations: "disabled",
          path: "test-results/report-details/" + [target, scene, width].join("-") + ".png",
        });
    }
    const reportPath = (comment: string) => adminComments + comment + "/reports/";
    const staffRead = async (comment: string) =>
      json(await staff.request.get(reportPath(comment)), 200, "Read staff report details");
    const empty = { comment_reports: [], meta: meta(0) };
    expect(await staffRead(id)).toEqual(empty);
    const details = await staffRead(child);
    expect(details).toEqual({
      comment_reports: [
        {
          id: expect.stringMatching(/^[a-f0-9]{24}$/),
          comment_id: child,
          member_id: authorId,
          created_at: timestamp,
          updated_at: timestamp,
          member: {
            id: authorId,
            uuid: before[0].member.uuid,
            transient_id: uuid,
            email: fixture.email,
            status: "free",
            name: authorName,
            expertise: null,
            note: null,
            geolocation: "{}",
            enable_comment_notifications: true,
            enable_updates_and_announcements: null,
            email_count: 0,
            email_opened_count: 0,
            email_open_rate: null,
            email_disabled: false,
            last_seen_at: timestamp,
            last_commented_at: timestamp,
            created_at: timestamp,
            updated_at: timestamp,
            commenting: { disabled: false, disabled_reason: null, disabled_until: null },
            can_comment: true,
            avatar_image: null,
          },
        },
      ],
      meta: meta(1),
    });
    const [entry] = details.comment_reports;
    expect(entry.created_at).toBe(entry.updated_at);
    expect(Date.parse(entry.created_at)).toBeGreaterThanOrEqual(
      Date.parse(before[0].replies[0].created_at),
    );
    expect(Date.parse(entry.created_at)).toBeLessThanOrEqual(Date.now() + 1000);
    expect(entry.member.transient_id).not.toBe(entry.member.uuid);
    if (reporterToken) expect(entry.member.transient_id).toBe(reporterToken);
    reporterToken = entry.member.transient_id;
    for (const page of [guest, author, reader]) {
      for (const comment of [id, child]) {
        const denied = await page.request.get(reportPath(comment));
        expect(await json(denied, 403, "Report details require staff access")).toEqual({
          errors: [
            {
              type: "NoPermissionError",
              message: "Authorization failed",
              context:
                "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
              id: uuid,
              code: null,
              property: null,
              details: null,
              help: null,
              ghostErrorCode: null,
            },
          ],
        });
      }
    }
    async function checkDialog() {
      await checkFocus(ok);
      await dialog.getByText(authorName, { exact: true }).waitFor();
      await expect
        .poll(() => dialog.boundingBox())
        .toEqual(
          phone
            ? { x: 0, y: 31.1875, width: 390, height: 275 }
            : { x: 384, y: 64, width: 512, height: 275 },
        );
      expect(await ok.boundingBox()).toMatchObject({ y: phone ? 250.1875 : 283, height: 32 });
      expect(await dialog.getByRole("heading").innerText()).toBe("1 report");
      for (const text of [readerName, "Sunday crossing " + width, "FP", "HR"]) {
        expect(await dialog.getByText(text, { exact: true }).isVisible(), text).toBe(true);
      }
      expect(await dialog.getByText("Just now", { exact: true }).count()).toBe(2);
      expect(await dialog.getByRole("paragraph").innerText()).toBe(initialRoutes.text);
      expect(await links.allInnerTexts()).toEqual(["the route", "the route"]);
      for (const [index, path] of ["/maps/", "/updates/"].entries()) {
        const link = links.nth(index);
        expect(await link.getAttribute("href")).toBe(path);
        expect(await link.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe("none");
        expect(await link.getAttribute("target")).toBe("_blank");
        expect(await link.getAttribute("rel")).toBe("ugc noopener noreferrer nofollow");
      }
      expect(await dialog.innerText()).not.toMatch(/Which pier|Thank you|@example/);
    }
    async function closed() {
      await dialog.waitFor({ state: "hidden" });
      await expect
        .poll(() => staff.evaluate(() => document.activeElement === document.body))
        .toBe(true);
      expect(await reports.innerText()).toBe("1");
      expect(await zero.innerText()).toBe("0");
      expect(writes).toHaveLength(0);
    }
    expect(await question.count()).toBe(1);
    expect(await question.getByRole("button", { name: "0", exact: true }).count()).toBe(0);
    await zero.hover();
    await staff.getByRole("tooltip", { name: "Reports", exact: true }).waitFor({ timeout: 4000 });
    await capture("zero");
    await zero.click();
    expect(await staff.getByRole("dialog").count()).toBe(0);
    await question.getByRole("button", { name: "Comment actions" }).focus();
    await press("Shift+Tab");
    await checkFocus(
      worker
        ? question.getByRole("button", { name: "Hide", exact: true })
        : question.getByTestId("replies-metric"),
    );
    await reports.hover();
    await staff
      .getByRole("tooltip", { name: "View reports", exact: true })
      .waitFor({ timeout: 4000 });
    await capture("hover");
    expect(reads).toHaveLength(0);
    await reports.click();
    await checkDialog();
    await capture("open");
    expect(reads).toHaveLength(1);
    expect(reads[0].method()).toBe("GET");
    expect(reads[0].url()).toBe(new URL(reportPath(child), staff.url()).href);
    const response = await reads[0].response();
    const loaded = await json(response!, 200, "Open the report from Admin");
    expect(loaded).toEqual(details);
    const reporter = loaded.comment_reports[0].member.id;
    expect.soft(changed ? readerId : reporter, "Reporter identity at " + width).toBe(authorId);
    await ok.click();
    await closed();
    await staff.mouse.move(1, 1);
    await menu.focus();
    await press("Shift+Tab");
    await checkFocus(reports);
    await staff
      .getByRole("tooltip", { name: "View reports", exact: true })
      .waitFor({ timeout: 4000 });
    await capture("keyboard");
    await press("Enter");
    await checkDialog();
    await capture("reopen");
    for (const item of [links.first(), links.last(), ok]) {
      await press("Tab");
      await checkFocus(item);
    }
    await press("Escape");
    await closed();
    await capture("closed");
    await reports.click();
    await checkDialog();
    await staff.mouse.click(6, 6);
    await closed();
    expect(reads).toHaveLength(1);
    expect(await staffRead(child)).toEqual(details);
    expect(await staffRead(id)).toEqual(empty);
    expect(await reportQueue(staff)).toEqual(queue);
    for (const page of [guest, author, reader]) {
      const discussion = await page.request.get(publicPath);
      const body = await json(discussion, 200, "Revisit the discussion");
      for (const privateValue of [
        entry.id,
        entry.member.transient_id,
        fixture.email,
        '"reports"',
      ]) {
        expect(await discussion.text()).not.toContain(privateValue);
      }
      if (page === guest) expect(body.comments).toEqual(before);
      else await visit(page, false);
    }
    expect(writes).toHaveLength(0);
    staff.off("request", observe);
  });
});
