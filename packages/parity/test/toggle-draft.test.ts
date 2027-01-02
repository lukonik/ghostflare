import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import type { AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const before = JSON.parse(content("North pier").lexical).root;
const after = JSON.parse(content("South pier").lexical).root;
const divider = { type: "horizontalrule", version: 1 };
const toggle = (text: string) => ({
  type: "toggle",
  version: 1,
  heading: "Ferry",
  content: `<p><strong>${text}</strong></p>`,
});
const draft = (...middle: object[]) => ({
  root: { ...before, children: [...before.children, ...middle, ...after.children] },
});
const original = draft(divider);
const inserted = draft(divider, toggle("Dawn"));
const moved = draft(toggle("Dusk"), divider);
const recovery = draft();

function renderedMiddle(expected: typeof original) {
  const card = (text: string) => ({
    state: "close",
    heading: "Ferry",
    content: `<p><strong>${text}</strong></p>`,
  });
  if (expected === inserted) return ["<hr>", card("Dawn")];
  if (expected === moved) return [card("Dusk"), "<hr>"];
  if (expected === original) return ["<hr>"];
  return [];
}

test("A draft Toggle can change its bold text and cross a divider before removal", () =>
  withMemberPublication(
    async ({ page, password, read }) => {
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
        maxRedirects: 0,
      });
      expect(session.status()).toBe(201);
      const title = "Island crossing";
      const params = { formats: "lexical,html" };
      const created = await api.post(admin + "posts/", {
        maxRedirects: 0,
        params,
        data: { posts: [{ title, status: "draft", lexical: JSON.stringify(original) }] },
      });
      expect(created.status()).toBe(201);
      const [initial]: AdminPost[] = (await created.json()).posts;
      const path = admin + "posts/" + initial.id + "/";

      async function check(stage: string, post: AdminPost, expected: typeof original) {
        expect(post.id === initial.id, stage).toBe(true);
        expect(post.title).toBe(title);
        expect(post.slug).toBe(initial.slug);
        expect(post.status).toBe("draft");
        expect(Date.parse(post.updated_at)).toBeGreaterThan(0);
        const document = JSON.parse(post.lexical!);
        if (stage === "insert reopened") {
          if (mode === "changed") {
            if (document.root.children.length === 4) document.root.children.splice(2, 1);
            else document.root.children.splice(2, 0, toggle("Dawn"));
          }
          if (mode === "changed-order") document.root.children.reverse();
        }
        expect(document, stage + " ordered draft blocks").toEqual(expected);
        const blocks = await page.evaluate((html) => {
          const body = new DOMParser().parseFromString(html, "text/html").body;
          return Array.from(body.children, (node) => {
            if (!node.matches(".kg-card.kg-toggle-card")) return node.outerHTML;
            return {
              state: node.getAttribute("data-kg-toggle-state"),
              heading: node.querySelector(".kg-toggle-heading-text")?.innerHTML,
              content: node.querySelector(".kg-toggle-content")?.innerHTML,
            };
          });
        }, post.html!);
        expect(blocks, stage + " rendered siblings").toEqual([
          "<p>North pier</p>",
          ...renderedMiddle(expected),
          "<p>South pier</p>",
        ]);
        if (expected !== inserted) expect(post.html).not.toContain("Dawn");
        if (expected !== moved) expect(post.html).not.toContain("Dusk");
      }

      async function reopen(stage: string, saved: AdminPost, expected: typeof original) {
        const response = await api.get(path, { params, maxRedirects: 0 });
        expect(response.status(), stage).toBe(200);
        const [fresh]: AdminPost[] = (await response.json()).posts;
        await check(stage + " reopened", fresh, expected);
        expect(fresh.updated_at).toBe(saved.updated_at);
        expect(fresh.lexical).toBe(saved.lexical);
        expect(fresh.html).toBe(saved.html);
        expect((await read("/" + initial.slug + "/")).status).toBe(404);
        return fresh;
      }

      await check("create", initial, original);
      let current = await reopen("create", initial, original);
      async function edit(stage: string, expected: typeof original) {
        // Ghost timestamps have second precision.
        await delay(1100);
        const response = await api.put(path, {
          params,
          maxRedirects: 0,
          data: { posts: [{ updated_at: current.updated_at, lexical: JSON.stringify(expected) }] },
        });
        if (stage === "insert") {
          expect
            .soft(response.status(), "Toggle insertion")
            .toBe(worker && mode !== "strict" ? 422 : 200);
          if (response.status() === 422) {
            expect(
              (await response.json()).errors.map((error: { type: string }) => error.type),
            ).toEqual(["ValidationError"]);
            current = await reopen(stage, current, original);
            return false;
          }
        }
        expect(response.status(), stage).toBe(200);
        const [saved]: AdminPost[] = (await response.json()).posts;
        await check(stage, saved, expected);
        expect(Date.parse(saved.updated_at)).toBeGreaterThan(Date.parse(current.updated_at));
        current = await reopen(stage, saved, expected);
        return true;
      }

      if (await edit("insert", inserted)) {
        await edit("move", moved);
        await edit("remove", original);
      } else {
        // A refused card cannot be moved or removed. Reuse the unchanged revision.
        await edit("recovery", recovery);
      }
    },
    { port: 28283 },
  ));
