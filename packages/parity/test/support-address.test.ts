import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import {
  adminComments,
  authorName,
  json,
  loadLocalComments,
  readerEmail,
  readerName,
  setMode,
  settings,
  signInReader,
  staffLogin,
  thread,
} from "../comment-fixture";
import { initialRoutes, reportedAnswer, reportQueue } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, identity, withMemberPublication, worker } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { singlePostFixture } from "../publication";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const raw = "members_support_address";
const derived = "support_email_address";
const custom = "harbor+help@example.test";

function write(page: Page, value: string) {
  return page.request.put(settings, { data: { settings: [{ key: raw, value }] } });
}

async function addresses(response: APIResponse, group?: string) {
  const result = await json(response, 200, "Read support settings");
  expect(result.meta).toEqual(group ? { filters: { group } } : {});
  return Object.fromEntries(
    result.settings
      .filter(({ key }: { key: string }) => key === raw || key === derived)
      .map(({ key, value }: { key: string; value: string }) => [key, value]),
  );
}

test("A suspended subscriber can reach the publication’s saved support address", async () => {
  await withMemberPublication(
    async ({ page: staff, origin, password, openViewer, mailUrl }) => {
      await staffLogin(staff, fixture.email, password);
      await singlePostFixture(staff.request, origin);
      await setMode(staff, "all");
      await identity(staff, false);
      const author = await openViewer();
      const reader = await openViewer();
      const guest = await openViewer();
      const authorId = await signInReader(author, staff, mailUrl, fixture.email, authorName, 1);
      await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
      for (const page of [author, reader, guest]) {
        await page.setViewportSize(viewports[0]!);
        await loadLocalComments(page, bundle);
      }
      const { child, readerId, publicPath, before, visit, path } = await reportedAnswer(
        staff,
        author,
        reader,
        authorId,
        guest,
      );
      const key = (await (await guest.request.get("/")).text()).match(
        /data-key="([a-f0-9]+)"/,
      )?.[1];
      assert(key, "Missing public key");
      const params = { key };
      const readReport = async () =>
        json(
          await staff.request.get(adminComments + child + "/reports/"),
          200,
          "Read the answer report",
        );
      const original = await readReport();
      expect(original.comment_reports).toMatchObject([{ comment_id: child, member_id: authorId }]);
      const reason = "Hold for staff review";
      const restriction = { disabled: true, disabled_reason: reason, disabled_until: null };
      const suspended = await staff.request.post(
        admin + "members/" + readerId + "/commenting/disable/",
        { data: { reason, hide_comments: false } },
      );
      expect((await json(suspended, 200, "Suspend the answer author")).members).toMatchObject([
        { id: readerId, can_comment: false, commenting: restriction },
      ]);

      async function compare(value: string) {
        const stage = value === "noreply" ? "default" : "custom";
        const email = stage === "default" ? "noreply@" + new URL(origin).hostname : value;
        const expected = { [raw]: value, [derived]: email };
        const saved = await addresses(await staff.request.get(settings));
        expect
          .soft(
            changed ? { ...saved, [raw]: "other@example.test" } : saved,
            "Saved setting / " + stage,
          )
          .toEqual(expected);
        expect(
          await addresses(await staff.request.get(settings + "?group=members"), "members"),
        ).toEqual({ [raw]: value });
        expect(
          await addresses(await staff.request.get(settings + "?group=email"), "email"),
        ).toEqual({ [derived]: email });
        const content = await json(
          await guest.request.get("/ghost/api/content/settings/", { params }),
          200,
          "Public settings",
        );
        expect
          .soft(
            changed ? { ...content.settings, [derived]: null } : content.settings,
            "Public address / " + stage,
          )
          .toMatchObject({ ...expected, comments_enabled: "all" });
        for (const viewport of viewports) {
          const scene = stage + "-" + viewport.width;
          for (const [page, label] of [
            [reader, "suspended"],
            [author, "questioner"],
            [guest, "guest"],
          ] as const) {
            await page.setViewportSize(viewport);
            await page.bringToFront();
            const root = thread(page);
            if (page === guest) {
              await identity(guest, false);
              await page.goto(path);
              await expect
                .poll(() => root.getByTestId("comment-content").allInnerTexts())
                .toEqual(["Which pier?", initialRoutes.text, "Thank you."]);
              expect(await root.getByTestId("commenting-disabled-box").count()).toBe(0);
              await page
                .locator(".gh-comments")
                .evaluate((el) => el.scrollIntoView({ block: "center" }));
            } else {
              const member = await json(
                await page.request.get("/members/api/member/"),
                200,
                "Read subscriber permission",
              );
              expect(member).toMatchObject({
                name: page === reader ? readerName : authorName,
                status: "free",
                can_comment: page !== reader,
              });
              if (page === reader) expect(member.commenting).toEqual(restriction);
              await visit(page, page === reader);
            }
            expect(await root.getByTestId("count").innerText()).toBe("3 comments");
            const link = root.getByRole("link", { name: "Contact support", exact: true });
            if (page === reader) {
              const notice = root.getByTestId("commenting-disabled-box");
              expect(await notice.getByRole("heading").innerText()).toBe("Commenting disabled");
              expect(
                await notice.getByRole("link", { name: "Contact support", exact: true }).count(),
              ).toBe(1);
              const destination = await link.getAttribute("href");
              expect
                .soft(changed ? "mailto:other@example.test" : destination, "Destination / " + scene)
                .toBe("mailto:" + email);
              const focused = () =>
                link.evaluate(
                  (el) =>
                    document.hasFocus() &&
                    document.activeElement === el &&
                    el.matches(":focus-visible"),
                );
              // Cross the iframe boundary by keyboard. Never activate a mail client.
              for (let tabs = 0; tabs < 40 && !(await focused()); tabs++)
                await page.keyboard.press("Tab");
              expect(await focused(), "Tab to Contact support").toBe(true);
              await page.keyboard.press("Tab");
              expect(await focused()).toBe(false);
              await page.keyboard.press("Shift+Tab");
              const returned = await focused();
              expect.soft(changed ? !returned : returned, "Return focus / " + scene).toBe(true);
              const box = await link.boundingBox();
              assert(
                box &&
                  box.x >= 0 &&
                  box.y >= 0 &&
                  box.x + box.width <= viewport.width &&
                  box.y + box.height <= viewport.height,
                "Link in viewport",
              );
            } else expect(await link.count()).toBe(0);
            if (!changed)
              await page.screenshot({
                animations: "disabled",
                path: "test-results/support-address/" + [target, label, scene].join("-") + ".png",
              });
            const data = await json(
              await page.request.get(publicPath),
              200,
              "Read the public discussion",
            );
            expect(data.comments).toEqual(before);
            for (const field of [
              reason,
              original.comment_reports[0].id,
              fixture.email,
              readerEmail,
              '"reports"',
              '"can_comment"',
              '"commenting"',
            ])
              expect(JSON.stringify(data)).not.toContain(field);
          }
        }
        expect(await readReport()).toEqual(original);
        const queue = await reportQueue(staff);
        expect(queue).toMatchObject([
          {
            id: child,
            status: "published",
            member: { id: readerId, can_comment: false, commenting: restriction },
            count: { reports: 1, direct_replies: 1 },
          },
        ]);
      }

      await compare("noreply");
      expect((await write(reader, custom)).status()).toBe(403);
      expect(await addresses(await staff.request.get(settings))).toMatchObject({
        [raw]: "noreply",
      });
      const invalid = await write(staff, "invalid");
      expect((await json(invalid, 422, "Refuse a malformed address")).errors).toMatchObject([
        { type: "ValidationError", context: "Please enter a valid email address.", property: raw },
      ]);
      expect(await addresses(await staff.request.get(settings))).toMatchObject({
        [raw]: "noreply",
      });
      const update = await write(staff, custom);
      expect(update.headers()["x-cache-invalidate"]).toBe("/*");
      expect(await addresses(update)).toEqual({ [raw]: custom, [derived]: custom });
      await compare(custom);
      // The self-hosted sender policy saves immediately. Ignore unrelated local sign-in mail.
      const mailbox = await fetch(mailUrl);
      expect(mailbox.status).toBe(200);
      const messages: { to: string; subject: string }[] = await mailbox.json();
      expect(messages.some((message) => message.to === readerEmail)).toBe(true);
      expect(
        messages.some(
          (message) => message.to === custom || message.subject === "Verify email address",
        ),
      ).toBe(false);
    },
    { port: 2973 },
  );
});
