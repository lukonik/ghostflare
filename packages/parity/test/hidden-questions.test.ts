import { setTimeout as delay } from "node:timers/promises";
import type { Page, Request } from "playwright";
import { expect, test } from "vitest";
import {
  adminComments,
  authorName,
  json,
  loadLocalComments,
  membersComments,
  readerEmail,
  readerName,
  thread,
} from "../comment-fixture";
import { bodyOpacities, rowActions } from "../comment-links";
import { fixture } from "../fixture";
import { admin, identity, worker } from "../member-helpers";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const buttons = ["like-button", "dislike-button", "reply-button"];
const actions = [...buttons, "more-button"];
const hiddenActions = ["more-button"];

async function seed(staff: Page, author: Page, reader: Page, pair: boolean) {
  const title = "Crossing times " + author.viewportSize()!.width;
  const response = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  const [post] = (await json(response, 201, "Publish article")).posts;
  expect(post.visibility).toBe("public");
  async function ask(page: Page, text: string, name: string) {
    const html = "<p>" + text + "</p>";
    const added = await page.request.post(membersComments, {
      data: { comments: [{ post_id: post.id, html }] },
    });
    const [question] = (await json(added, 201, "Ask a question")).comments;
    expect(question).toMatchObject({ html, parent_id: null, member: { name } });
    return { id: question.id as string, text, name, created_at: question.created_at as string };
  }
  const questions = [await ask(author, "Which pier?", authorName)];
  if (pair) {
    // A distinct second makes Best order unambiguous at equal scores.
    await delay(1100);
    const other = await ask(reader, "Which day?", readerName);
    expect(Date.parse(other.created_at)).toBeGreaterThan(Date.parse(questions[0].created_at));
    questions.unshift(other);
  }
  return {
    questions,
    postId: post.id as string,
    url: new URL("/" + post.slug + "/", author.url()).href,
  };
}

test.each(["only", "pair"])("Revisit a hidden question without replies (%s)", (scenario) =>
  compare(scenario, false),
);
test.each(["only", "pair"])("Reload a hidden question link without replies (%s)", (scenario) =>
  compare(scenario, true),
);

async function compare(scenario: string, linked: boolean) {
  const pair = scenario === "pair";
  await withReplyReaders(
    linked ? (pair ? 2965 : 2963) : pair ? 2947 : 2945,
    async (staff, author, reader, _authorId, openViewer) => {
      const viewport = author.viewportSize()!;
      const { width } = viewport;
      const guest = await openViewer();
      await guest.setViewportSize(viewport);
      await staff.setViewportSize(viewport);
      if (width === 1280) await loadLocalComments(staff.context(), bundle);
      await loadLocalComments(guest, bundle);
      const { questions, postId, url } = await seed(staff, author, reader, pair);
      const selected = questions[questions.length - 1];
      const link = url + "#ghost-comments-" + selected.id;
      const path = adminComments + selected.id + "/";
      const discussion = "post/" + postId + "/";
      const browse =
        adminComments +
        discussion +
        "?" +
        new URLSearchParams({
          limit: "20",
          page: "1",
          order: "count__net_score desc, created_at desc",
        });
      const payload = (status: string) => ({ comments: [{ id: selected.id, status }] });
      const calls: Request[] = [];
      const publicReads: Request[] = [];
      function observePublic(req: Request) {
        if (!new URL(req.url()).pathname.startsWith(membersComments)) return;
        publicReads.push(req);
      }
      function observe(req: Request) {
        const { pathname } = new URL(req.url());
        if (linked) observePublic(req);
        if (
          pathname.startsWith(admin) ||
          (pathname.startsWith(membersComments) && req.method() !== "GET")
        )
          calls.push(req);
      }
      function checkCalls(expected: string[][]) {
        expect(calls.map((req) => [req.method(), req.url()])).toEqual(
          expected.map(([method, path]) => [method, new URL(path, url).href]),
        );
      }
      const record = (q: typeof selected, hidden: boolean) => ({
        id: q.id,
        created_at: q.created_at,
        status: hidden && q === selected ? "hidden" : "published",
        html: "<p>" + q.text + "</p>",
        parent_id: null,
        replies: [],
        member: { name: q.name },
      });
      async function checkPublicReads(page: Page, hidden: boolean, direct: boolean) {
        const count = membersComments + "counts/";
        const list = membersComments + discussion;
        const detail = membersComments + selected.id + "/";
        const published = questions.filter((q) => !hidden || q !== selected);
        const reads = publicReads.splice(0);
        expect(reads.map((r) => new URL(r.url()).pathname).sort()).toEqual(
          [count, list, ...(direct ? [detail] : [])].sort(),
        );
        for (const req of reads) {
          expect(req.method()).toBe("GET");
          expect(req.frame().page() === page).toBe(true);
          const address = new URL(req.url());
          const data = await json((await req.response())!, 200, "Public discussion read");
          if (hidden) expect(JSON.stringify(data)).not.toContain(selected.text);
          if (address.pathname === count) {
            expect(address.search).toBe("?ids=" + postId);
            expect(data[postId]).toBe(published.length);
          } else if (address.pathname === list) {
            expect([...address.searchParams].sort()).toEqual(
              [...new URL(browse, url).searchParams].sort(),
            );
            expect(data.comments).toMatchObject(published.map((q) => record(q, false)));
            expect(data.meta.pagination.total).toBe(published.length);
          } else {
            expect(address.search).toBe("");
            expect(data.comments).toMatchObject([
              {
                id: selected.id,
                parent_id: null,
                status: hidden ? "hidden" : "published",
                html: hidden ? null : record(selected, false).html,
              },
            ]);
          }
        }
      }
      async function checkLanding(page: Page, hidden: boolean) {
        const root = thread(page);
        const destination = hidden
          ? root.getByText("The linked comment is no longer available.", { exact: true })
          : root.getByTestId("comment-content").locator("mark");
        // Inspect the initial landing before centering the whole discussion for the row comparison.
        let previous: number | undefined;
        await expect
          .poll(
            async () => {
              const box = await destination.boundingBox();
              if (!box) return false;
              const settled = previous === box.y;
              previous = box.y;
              return (
                settled &&
                box.x >= 0 &&
                box.y >= 0 &&
                box.x + box.width <= width &&
                box.y + box.height <= viewport.height
              );
            },
            { message: "Linked notice or highlight settles inside the article viewport" },
          )
          .toBe(true);
      }
      async function capture(page: Page, scene: string) {
        if (!changed)
          await page.screenshot({
            animations: scene.endsWith("-highlight") ? "allow" : "disabled",
            path:
              (linked ? "test-results/hidden-question-links/" : "test-results/hidden-questions/") +
              [target, scenario, scene, width].join("-") +
              ".png",
          });
      }
      async function view(page: Page, stage: string, hidden: boolean, direct = false) {
        const owner = page.context() === staff.context();
        const subscriber = !owner && page !== guest;
        const root = thread(page);
        const rows = root.getByTestId("animated-comment");
        const published = questions.filter((q) => !hidden || q !== selected);
        // A direct load keeps the public rows even when the owner also read the staff list.
        const shown = owner && !direct ? questions : published;
        const count = published.length;
        // The invitation uses the public count even when staff can see a hidden row.
        const prompt = count ? "Join the discussion" : "Start the conversation";
        expect(page.url()).toBe(direct || (linked && page === staff) ? link : url);
        const notice = root.getByText("The linked comment is no longer available.", {
          exact: true,
        });
        const mark = root.getByTestId("comment-content").locator("mark");
        if (direct) await (hidden ? notice : mark).waitFor({ timeout: 5000 });
        await expect
          .poll(() => root.getByTestId("count").innerText())
          .toBe(count === 1 ? "1 comment" : count + " comments");
        const controls = shown.map((q) =>
          owner && hidden && q === selected ? hiddenActions : page === guest ? buttons : actions,
        );
        await expect
          .poll(() => rowActions(rows), { timeout: 7000, message: "Question controls / " + stage })
          .toEqual(controls);
        const observed = await root.getByTestId("comment-content").allInnerTexts();
        expect
          .soft(
            changed && stage === "owner-revisit" ? published.map((q) => q.text) : observed,
            "Question order / " + stage,
          )
          .toEqual(shown.map((q) => q.text));
        await expect
          .poll(() => bodyOpacities(page))
          .toEqual(shown.map((q) => (owner && hidden && q === selected ? 0.3 : 1)));
        if (linked) {
          const visible = await notice.isVisible();
          expect
            .soft(
              changed && stage === "owner-fragment" ? !visible : visible,
              "Unavailable notice / " + stage,
            )
            .toBe(direct && hidden);
          const marks = await mark.allInnerTexts();
          expect
            .soft(changed && stage === "owner-reload" ? [] : marks, "Highlight / " + stage)
            .toEqual(direct && !hidden ? [selected.text] : []);
          if (direct) await checkLanding(page, hidden);
          if (direct && hidden) {
            expect(
              await root.locator('a[href="#ghost-comments-' + selected.id + '"]').count(),
            ).toBe(0);
            expect(await root.getByText("Hidden for members", { exact: true }).count()).toBe(0);
            await capture(page, stage + "-notice");
          } else if (direct) {
            await capture(page, stage + "-highlight");
            if (owner) await mark.waitFor({ state: "hidden", timeout: 5000 });
          }
        }
        for (const [i, q] of shown.entries()) {
          const row = rows.nth(i);
          expect(await row.getByText(q.name, { exact: true }).isVisible()).toBe(true);
          expect(await row.locator('a[href="#ghost-comments-' + q.id + '"]').isVisible()).toBe(
            true,
          );
          expect(await row.getByText("Hidden for members", { exact: true }).isVisible()).toBe(
            owner && hidden && q === selected,
          );
        }
        if (stage === "owner-revisit" || stage === "owner-reload") {
          const current = await root.getByTestId("count").innerText();
          const stale = hidden ? questions.length : questions.length - 1;
          expect
            .soft(
              changed ? (stale === 1 ? "1 comment" : stale + " comments") : current,
              "Staff count / " + stage,
            )
            .toBe(count === 1 ? "1 comment" : count + " comments");
        }
        expect(await root.getByTestId("blank-avatar").count()).toBe(0);
        expect(await root.getByText("This comment has been hidden.", { exact: true }).count()).toBe(
          0,
        );
        expect(await root.getByTestId("comments-sorting-form").isVisible()).toBe(count > 1);
        if (count > 1)
          expect(
            await root.getByTestId("comments-sorting-form").getByRole("button").innerText(),
          ).toBe("Best");
        expect(await root.getByTestId("main-form").isVisible()).toBe(subscriber);
        if (subscriber) {
          const editor = root.getByTestId("main-form").getByTestId("editor");
          await expect
            .poll(() =>
              worker
                ? editor.getAttribute("placeholder")
                : editor.locator("[data-placeholder]").first().getAttribute("data-placeholder"),
            )
            .toBe(prompt);
        } else {
          const heading = await root.getByTestId("cta-box").getByRole("heading").innerText();
          expect
            .soft(
              changed && stage === "guest-revisit"
                ? count
                  ? "Start the conversation"
                  : "Join the discussion"
                : heading,
              "Discussion prompt / " + stage,
            )
            .toBe(prompt);
          expect(await root.getByTestId("signup-button").innerText()).toBe("Sign up now");
        }
        const content = await root.getByTestId("comment-elements").innerHTML();
        for (const field of [
          fixture.email,
          readerEmail,
          ...((!owner || direct) && hidden ? [selected.text] : []),
        ])
          expect(content).not.toContain(field);
        await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView({ block: "center" }));
        await capture(page, stage);
      }
      async function readers(stage: string, hidden: boolean) {
        for (const [label, page] of [
          ["guest", guest],
          ["author", author],
          ["reader", reader],
        ] as const) {
          await page.bringToFront();
          const direct = linked && (stage === "revisit" || stage === "restored");
          // Force an initial link load rather than an in-page fragment change.
          if (direct) await page.goto("about:blank");
          if (linked) page.on("request", observePublic);
          const doc = await page.goto(direct ? link : url);
          expect(doc?.status()).toBe(200);
          const listing = await json(
            await page.request.get(membersComments + discussion),
            200,
            "Public questions",
          );
          const published = questions.filter((q) => !hidden || q !== selected);
          expect(listing.comments).toMatchObject(published.map((q) => record(q, false)));
          expect(listing.meta.pagination.total).toBe(published.length);
          const detail = await json(
            await page.request.get(membersComments + selected.id + "/"),
            200,
            "Public question detail",
          );
          expect(detail.comments).toMatchObject([
            {
              id: selected.id,
              status: hidden ? "hidden" : "published",
              html: hidden ? null : record(selected, false).html,
            },
          ]);
          if (stage === "revisit" && label === "author")
            expect
              .soft(
                changed ? record(selected, false).html : detail.comments[0].html,
                "Author public detail",
              )
              .toBeNull();
          const raw = JSON.stringify([listing, detail]);
          for (const field of [fixture.email, readerEmail, '"can_comment"', '"reports"'])
            expect(raw).not.toContain(field);
          if (hidden) {
            expect(raw).not.toContain(selected.text);
            expect(await doc!.text()).not.toContain(selected.text);
          }
          if (page !== guest) {
            const member = await json(
              await page.request.get("/members/api/member/"),
              200,
              "Subscriber posting permission",
            );
            expect(member).toMatchObject({
              name: page === author ? authorName : readerName,
              status: "free",
              can_comment: true,
              commenting: { disabled: false },
            });
          }
          if (stage === "revisit") {
            const denied = await json(
              await page.request.get(browse),
              403,
              "Staff discussion requires a staff session",
            );
            expect(denied.errors).toMatchObject([{ type: "NoPermissionError" }]);
            const refused = await json(
              await page.request.put(path, { data: payload("published") }),
              403,
              "Reader cannot restore question",
            );
            expect(refused.errors).toMatchObject([{ type: "NoPermissionError" }]);
          }
          await view(page, label + "-" + stage, hidden, direct);
          if (linked) {
            page.off("request", observePublic);
            await checkPublicReads(page, hidden, direct);
          }
        }
      }
      async function visit(page: Page, stage: string, hidden: boolean) {
        const direct = linked && page === staff;
        await page.bringToFront();
        expect(publicReads).toHaveLength(0);
        const doc =
          stage === "reload" || stage === "fragment"
            ? await page.reload()
            : await page.goto(direct ? link : url);
        expect(doc?.status()).toBe(200);
        if (hidden) expect(await doc!.text()).not.toContain(selected.text);
        await identity(page, false);
        await view(page, "owner-" + stage, hidden, direct);
        if (linked) await checkPublicReads(page, hidden, direct);
        checkCalls([
          ["GET", admin + "users/me/?include=roles"],
          ["GET", browse],
        ]);
        const [role, list] = calls.splice(0);
        for (const req of [role, list]) expect(req.frame().page() === page).toBe(true);
        expect((await role.response())?.status()).toBe(200);
        const data = await json((await list.response())!, 200, "Browse staff questions");
        expect(data.comments).toMatchObject(
          questions.map((q) => ({
            ...record(q, hidden),
            member: { name: q.name, can_comment: true },
          })),
        );
        expect(data.meta.pagination).toEqual({
          page: 1,
          limit: 20,
          pages: 1,
          total: questions.length,
          next: null,
          prev: null,
        });
      }
      async function openMenu(page: Page, stage: string, hidden: boolean) {
        await page.bringToFront();
        const menu = thread(page).getByTestId("comment-context-menu-inner");
        await thread(page)
          .getByTestId("animated-comment")
          .last()
          .getByTestId("more-button")
          .locator("button")
          .click();
        const label = hidden ? "Show comment" : "Hide comment";
        expect(await menu.innerText()).toBe(
          (hidden || target === "packaged" ? "" : "Copy link\n") +
            "View in admin\nPin comment\n" +
            label,
        );
        expect(await menu.getByRole("link").getAttribute("href")).toBe(
          new URL("/ghost/#/comments/?id=is:" + selected.id, url).href,
        );
        const action = menu.getByRole("button", { name: label });
        expect(await action.isEnabled()).toBe(true);
        await capture(page, "menu-" + stage);
        return { action, menu };
      }
      async function moderate(page: Page, hide: boolean) {
        const { action, menu } = await openMenu(page, hide ? "before" : "revisit", !hide);
        if (width === 390) await action.press("Enter");
        else await action.click();
        await menu.waitFor({ state: "hidden" });
        const stage = hide ? "hidden" : "restored";
        await view(page, "owner-" + stage, hide);
        checkCalls(
          hide
            ? [["PUT", path]]
            : [
                ["PUT", path],
                ["GET", path],
              ],
        );
        const [put, read] = calls.splice(0);
        expect(put.frame().page() === page).toBe(true);
        expect(put.postDataJSON()).toEqual(payload(hide ? "hidden" : "published"));
        const response = (await put.response())!;
        expect(response.headers()["x-cache-invalidate"]).toBe(
          "/api/members/comments/" + discussion + ", /api/members/comments/" + selected.id + "/",
        );
        const result = await json(response, 200, "Change question visibility");
        expect(result.comments).toMatchObject([record(selected, hide)]);
        if (!hide) {
          expect(read.frame().page() === page).toBe(true);
          const detail = await json((await read.response())!, 200, "Read restored question");
          expect
            .soft(changed ? "hidden" : detail.comments[0].status, "Show detail status")
            .toBe("published");
          expect(detail.comments).toMatchObject([record(selected, false)]);
        }
      }
      let plain = staff;
      staff.on("request", observe);
      try {
        await visit(staff, "before", false);
        await readers("before", false);
        await moderate(staff, true);
        await readers("hidden", true);
        if (linked) {
          await visit(staff, "fragment", true);
          // Keep the original link in its tab for a second reload after Show.
          [plain] = await Promise.all([
            staff.context().waitForEvent("page"),
            staff.evaluate(() => {
              window.open("about:blank", "_blank", "noopener");
            }),
          ]);
          await plain.setViewportSize(viewport);
          plain.on("request", observe);
        }
        await visit(plain, "revisit", true);
        await readers("revisit", true);
        await moderate(plain, false);
        await readers("restored", false);
        await visit(staff, "reload", false);
        await openMenu(staff, "reload", false);
        checkCalls([]);
        expect(publicReads).toHaveLength(0);
      } finally {
        staff.off("request", observe);
        if (plain !== staff) await plain.close();
        await guest.close();
      }
    },
  );
}
