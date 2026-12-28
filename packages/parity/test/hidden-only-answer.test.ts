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
import { moderateByKeyboard } from "../moderation-keyboard";
import { withReplyReaders } from "../reply-comparison";

const changed = import.meta.env.MODE === "changed";
const bundle = process.env.PARITY_COMMENTS_BUNDLE;
const target = worker ? "worker" : bundle ? "ghost" : "packaged";
const buttons = ["like-button", "dislike-button", "reply-button"];
const actions = [...buttons, "more-button"];

async function seed(staff: Page, author: Page, reader: Page) {
  const title = "Pier assignments " + author.viewportSize()!.width;
  const created = await staff.request.post(admin + "posts/", {
    data: { posts: [{ title, html: fixture.html, status: "published" }] },
    params: { source: "html" },
  });
  const [post] = (await json(created, 201, "Publish article")).posts;
  expect(post.visibility).toBe("public");
  async function write(page: Page, name: string, text: string, parent_id: string | null) {
    const html = "<p>" + text + "</p>";
    const added = await page.request.post(membersComments, {
      data: { comments: [{ post_id: post.id, html, ...(parent_id && { parent_id }) }] },
    });
    const [comment] = (await json(added, 201, "Publish message")).comments;
    expect(comment).toMatchObject({
      html,
      status: "published",
      parent_id,
      in_reply_to_id: null,
      member: { name },
    });
    return {
      id: comment.id as string,
      created_at: comment.created_at as string,
      name,
      text,
      parent_id,
    };
  }
  const question = await write(author, authorName, "Which pier?", null);
  const answer = await write(reader, readerName, "The east pier.", question.id);
  return {
    postId: post.id as string,
    url: new URL("/" + post.slug + "/", author.url()).href,
    question,
    answer,
  };
}

test("Show the only answer before its hidden question on the plain article", () =>
  compare("answer"));
test("Show the hidden question before its only answer on the plain article", () =>
  compare("question"));

test("Moderate the only answer by keyboard on the plain article", () => compare("keyboard"));

function compare(first: "question" | "answer" | "keyboard") {
  return withReplyReaders(2967, async (staff, author, reader, _authorId, openViewer) => {
    const viewport = author.viewportSize()!;
    const { width } = viewport;
    const guest = await openViewer();
    await guest.setViewportSize(viewport);
    await staff.setViewportSize(viewport);
    if (width === 1280) await loadLocalComments(staff.context(), bundle);
    await loadLocalComments(guest, bundle);
    const { postId, url, question, answer } = await seed(staff, author, reader);
    const messages = [question, answer];
    const discussion = "post/" + postId + "/";
    const order = new URLSearchParams({
      limit: "20",
      page: "1",
      order: "count__net_score desc, created_at desc",
    });
    const role = admin + "users/me/";
    const counts = membersComments + "counts/";
    const list = membersComments + discussion;
    const browse = adminComments + discussion;
    const payload = (id: string, status: string) => ({ comments: [{ id, status }] });

    const questionFirst = first === "question";
    const keyboard = first === "keyboard";
    const folder = keyboard
      ? "moderation-keyboard"
      : questionFirst
        ? "question-first"
        : "hidden-only-answer";
    const firstStage = keyboard ? "answer-hidden" : first + "-shown";

    function state(...hiddenMessages: (typeof question)[]) {
      const count = messages.length - hiddenMessages.length;
      const hidden = (item: typeof question) => hiddenMessages.includes(item);
      function record(item: typeof question, owner: boolean) {
        return {
          id: item.id,
          parent_id: item.parent_id,
          in_reply_to_id: null,
          created_at: item.created_at,
          status: hidden(item) ? "hidden" : "published",
          html: !owner && hidden(item) ? null : "<p>" + item.text + "</p>",
          member: { name: item.name, ...(owner && { can_comment: true }) },
        };
      }
      function tree(owner: boolean, includeHiddenReplies = owner) {
        const hasAnswer = includeHiddenReplies || !hidden(answer);
        return {
          ...record(question, owner),
          count: { replies: Number(hasAnswer), direct_replies: Number(hasAnswer) },
          replies: hasAnswer ? [{ ...record(answer, owner), count: { direct_replies: 0 } }] : [],
        };
      }
      function publicOnly(data: unknown) {
        const raw = JSON.stringify(data);
        for (const field of [fixture.email, readerEmail, '"reports"', '"can_comment"'])
          expect(raw).not.toContain(field);
        for (const item of messages.filter(hidden)) expect(raw).not.toContain(item.text);
      }
      return { count, hidden, record, tree, publicOnly };
    }
    type State = ReturnType<typeof state>;

    async function capture(page: Page, scene: string) {
      if (!changed)
        await page.screenshot({
          animations: "disabled",
          path: "test-results/" + folder + "/" + [target, scene, width].join("-") + ".png",
        });
    }

    async function view(page: Page, scene: string, { count, hidden }: State) {
      const owner = page.context() === staff.context();
      const subscriber = page === author || page === reader;
      const root = thread(page);
      const rows = root.getByTestId("animated-comment");
      // A visible answer needs a parent placeholder. A visible question needs no child.
      const present = owner || count > 0;
      const hasAnswer = owner || !hidden(answer);
      const visible = messages.filter((item) => owner || !hidden(item));
      const placeholder = !owner && hidden(question) && hasAnswer;
      const prompt = count ? "Join the discussion" : "Start the conversation";
      expect(page.url()).toBe(url);
      const label = count === 1 ? "1 comment" : count + " comments";
      await expect.poll(() => root.getByTestId("count").innerText()).toBe(label);
      const controls = present
        ? (hasAnswer ? messages : [question]).map((item) => {
            if (hidden(item)) return owner ? ["more-button"] : [];
            return page === guest ? buttons : actions;
          })
        : [];
      await expect
        .poll(() => rowActions(rows), { message: scene, timeout: 7000 })
        .toEqual(controls);
      const bodies = await root.getByTestId("comment-content").allInnerTexts();
      expect
        .soft(
          changed && scene === "owner-both-hidden" ? bodies.slice(0, 1) : bodies,
          "Message order / " + scene,
        )
        .toEqual(visible.map((item) => item.text));
      await expect
        .poll(() => bodyOpacities(page))
        .toEqual(visible.map((item) => (hidden(item) ? 0.3 : 1)));
      const nested = rows.first().getByTestId("animated-comment");
      expect(await nested.count()).toBe(Number(hasAnswer));
      if (hasAnswer) {
        expect(await nested.getByText(readerName, { exact: true }).isVisible()).toBe(true);
        expect(await nested.getByTestId("comment-content").innerText()).toBe(answer.text);
        expect(await nested.locator('a[href^="#ghost-comments-"]').getAttribute("href")).toBe(
          "#ghost-comments-" + answer.id,
        );
        expect(await nested.getByText("Hidden for members", { exact: true }).isVisible()).toBe(
          owner && hidden(answer),
        );
      }
      const missing = await root
        .getByText("This comment has been hidden.", { exact: true })
        .isVisible();
      expect
        .soft(
          changed && scene === "guest-" + firstStage ? !missing : missing,
          "Question placeholder / " + scene,
        )
        .toBe(placeholder);
      expect(await root.getByTestId("blank-avatar").count()).toBe(Number(placeholder));
      expect(await root.getByText("Hidden for members", { exact: true }).count()).toBe(
        owner ? 2 - count : 0,
      );
      // A subscriber's name can also appear in the composer outside the thread.
      const discussionRows = root.getByTestId("comment-elements");
      for (const item of messages) {
        const shown = visible.includes(item);
        const byline = discussionRows.getByText(item.name, { exact: true });
        expect(await byline.count()).toBe(Number(shown));
        if (shown) expect(await byline.isVisible()).toBe(true);
        const link = root.locator('a[href="#ghost-comments-' + item.id + '"]');
        expect(await link.count()).toBe(Number(shown));
        if (shown) expect(await link.isVisible()).toBe(true);
      }
      const sort = root.getByTestId("comments-sorting-form");
      expect(await sort.isVisible()).toBe(count > 1);
      if (count > 1) expect(await sort.getByRole("button").innerText()).toBe("Best");
      const form = root.getByTestId("main-form");
      expect(await form.isVisible()).toBe(subscriber);
      if (subscriber) {
        const editor = form.getByTestId("editor");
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
            changed && scene === "guest-both-hidden" ? "Join the discussion" : heading,
            "Invitation / " + scene,
          )
          .toBe(prompt);
        expect(await root.getByTestId("signup-button").innerText()).toBe("Sign up now");
      }
      const rendered = await discussionRows.innerHTML();
      for (const field of [fixture.email, readerEmail]) expect(rendered).not.toContain(field);
      if (!owner)
        for (const item of messages.filter(hidden)) expect(rendered).not.toContain(item.text);
      await page.locator(".gh-comments").evaluate((el) => el.scrollIntoView({ block: "center" }));
      await capture(page, scene);
    }

    function watch(page: Page) {
      const calls: Request[] = [];
      function observe(req: Request) {
        const path = new URL(req.url()).pathname;
        if (
          path.startsWith(membersComments) ||
          path.startsWith(adminComments) ||
          (page.context() === staff.context() && path.startsWith(admin))
        )
          calls.push(req);
      }
      page.on("request", observe);
      return { calls, stop: () => page.off("request", observe) };
    }

    async function visit(page: Page, scene: string, current: State) {
      const owner = page.context() === staff.context();
      const { count, hidden, record, tree, publicOnly } = current;
      const { calls, stop } = watch(page);
      await page.bringToFront();
      const doc = page.url() === url ? await page.reload() : await page.goto(url);
      expect(doc?.status()).toBe(200);
      const source = await doc!.text();
      for (const item of messages.filter(hidden)) expect(source).not.toContain(item.text);
      if (owner) await identity(page, false);
      await view(page, scene, current);
      stop();
      const paths = calls.map((req) => new URL(req.url()).pathname);
      expect(paths.filter((path) => path.startsWith(admin))).toEqual(owner ? [role, browse] : []);
      expect(paths.filter((path) => path.startsWith(membersComments)).sort()).toEqual([
        counts,
        list,
      ]);
      for (const req of calls) {
        expect(req.method()).toBe("GET");
        const address = new URL(req.url());
        expect(address.origin).toBe(new URL(url).origin);
        const data = await json((await req.response())!, 200, "Discussion read / " + scene);
        if (address.pathname === role) {
          expect(address.search).toBe("?include=roles");
          expect(data.users[0].roles).toContainEqual(expect.objectContaining({ name: "Owner" }));
        } else if (address.pathname === counts) {
          expect(address.search).toBe("?ids=" + postId);
          expect
            .soft(
              changed && scene === "owner-" + firstStage ? 0 : data[postId],
              "Public count / " + scene,
            )
            .toBe(count);
        } else {
          expect([...address.searchParams].sort()).toEqual([...order].sort());
          const staffList = address.pathname === browse;
          const shown = staffList || count > 0;
          expect(data.comments).toMatchObject(shown ? [tree(staffList)] : []);
          expect(data.meta.pagination).toMatchObject({
            page: 1,
            limit: 20,
            total: Number(shown),
            next: null,
            prev: null,
          });
          if (!staffList) publicOnly(data);
        }
      }
      if (owner) return;
      for (const item of messages) {
        const detail = await json(
          await page.request.get(membersComments + item.id + "/"),
          200,
          "Public detail / " + scene,
        );
        expect(detail.comments).toMatchObject([
          item === question ? tree(false) : record(item, false),
        ]);
        publicOnly(detail);
        if (scene === (keyboard ? "reader-answer-hidden" : "reader-both-hidden") && item === answer)
          expect
            .soft(changed ? item.text : detail.comments[0].html, "Hidden answer detail")
            .toBeNull();
      }
      if (page !== guest) {
        const member = await json(
          await page.request.get("/members/api/member/"),
          200,
          "Subscriber account",
        );
        expect(member).toMatchObject({
          name: page === author ? authorName : readerName,
          status: "free",
          can_comment: true,
          commenting: { disabled: false },
        });
      }
      if (!count) {
        const denied = await json(
          await page.request.get(browse + "?" + order),
          403,
          "Staff discussion",
        );
        expect(denied.errors).toMatchObject([{ type: "NoPermissionError" }]);
        for (const { id } of messages) {
          const refused = await json(
            await page.request.put(adminComments + id + "/", { data: payload(id, "published") }),
            403,
            "Readers cannot restore messages",
          );
          expect(refused.errors).toMatchObject([{ type: "NoPermissionError" }]);
        }
      }
    }

    async function selectAction(item: typeof question, stage: string, show: boolean) {
      const root = thread(staff);
      const label = show ? "Show comment" : "Hide comment";
      await root
        .getByTestId("more-button")
        .nth(item === question ? 0 : 1)
        .locator("button")
        .click();
      const menu = root.getByTestId("comment-context-menu-inner");
      expect(await menu.innerText()).toBe(
        (show || target === "packaged" ? "" : "Copy link\n") +
          "View in admin\n" +
          (item === question ? "Pin comment\n" : "") +
          label,
      );
      expect(await menu.getByRole("link").getAttribute("href")).toBe(
        new URL("/ghost/#/comments/?id=is:" + item.id, url).href,
      );
      const action = menu.getByRole("button", { name: label });
      expect(await action.isEnabled()).toBe(true);
      await capture(staff, "menu-" + stage);
      if (width === 390) await action.press("Enter");
      else await action.click();
      await menu.waitFor({ state: "hidden" });
    }

    async function moderate(item: typeof question, stage: string, current: State) {
      await staff.bringToFront();
      const { calls, stop } = watch(staff);
      const show = !current.hidden(item);
      if (keyboard) await moderateByKeyboard(staff, item.id, show, calls, capture);
      else await selectAction(item, stage, show);
      await view(staff, "live-" + stage, current);
      stop();
      const path = new URL(adminComments + item.id + "/", url).href;
      expect(calls.map((r) => [r.method(), r.url()])).toEqual(
        show
          ? [
              ["PUT", path],
              ["GET", path],
            ]
          : [["PUT", path]],
      );
      const [put] = calls;
      expect(put.headers()["content-type"]).toBe("application/json");
      expect(put.postDataJSON()).toEqual(payload(item.id, show ? "published" : "hidden"));
      const base = "/api/members/comments/";
      for (const req of calls) {
        const res = (await req.response())!;
        if (req === put) {
          expect(res.headers()["x-cache-invalidate"]).toBe(
            [
              base + discussion,
              ...(item === answer ? [base + question.id + "/replies/"] : []),
              base + item.id + "/",
            ].join(", "),
          );
        }
        const result = await json(res, 200, req.method() + " " + stage);
        const [saved] = result.comments;
        if (stage === "question-shown") {
          const replies = saved.replies.map((reply: { id: string }) => reply.id);
          expect
            .soft(
              changed ? (req === put ? [answer.id] : []) : replies,
              req.method() + " replies / " + stage,
            )
            .toEqual(req === put ? [] : [answer.id]);
        }
        // Moderation writes use public reply relations, even for the owner.
        const expected =
          item === question
            ? current.tree(true, req !== put)
            : {
                ...current.record(item, true),
                replies: [],
                count: { replies: 0, direct_replies: 0 },
              };
        expect(result.comments, req.method() + " / " + stage).toMatchObject([expected]);
        const reactions = { likes: 0, ...(req !== put && { dislikes: 0, reports: 0 }) };
        expect(saved.count).toEqual({ ...expected.count, ...reactions });
        for (const reply of saved.replies) {
          expect(reply.count).toEqual({ direct_replies: 0, ...reactions });
        }
        if (req !== put)
          expect
            .soft(changed ? "hidden" : result.comments[0].status, "Show detail / " + stage)
            .toBe("published");
      }
    }

    // Check fresh staff views between actions without resetting the tab doing the writes.
    const [other] = await Promise.all([
      staff.context().waitForEvent("page"),
      staff.evaluate(() => {
        window.open("about:blank", "_blank", "noopener");
      }),
    ]);
    await other.setViewportSize(viewport);
    async function revisit(stage: string, current: State) {
      await visit(current.count === 1 ? other : staff, "owner-" + stage, current);
      await visit(guest, "guest-" + stage, current);
      await visit(author, "author-" + stage, current);
      await visit(reader, "reader-" + stage, current);
    }
    try {
      await revisit("published", state());
      if (keyboard) {
        await moderate(answer, firstStage, state(answer));
        await revisit(firstStage, state(answer));
        await moderate(answer, "restored", state());
        await revisit("restored", state());
        return;
      }
      const [firstShown, lastShown] = questionFirst ? [question, answer] : [answer, question];
      for (const [item, stage, current] of [
        [question, "question-hidden", state(question)],
        [answer, "both-hidden", state(question, answer)],
        [firstShown, firstStage, state(lastShown)],
        [lastShown, "restored", state()],
      ] as const) {
        await moderate(item, stage, current);
        await revisit(stage, current);
      }
    } finally {
      await other.close();
      await guest.close();
    }
  });
}
