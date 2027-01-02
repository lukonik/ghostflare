import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import type { AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const north = JSON.parse(content("North pier").lexical).root;
const south = JSON.parse(content("South pier").lexical).root;
const divider = { type: "horizontalrule", version: 1 };
const markdown = (text: string) => ({
  type: "markdown",
  version: 1,
  markdown: "## Ferry\n\n*" + text + "*",
});
const draft = (...middle: object[]) => ({
  root: { ...north, children: [...north.children, ...middle, ...south.children] },
});
const original = draft(divider);
const inserted = draft(divider, markdown("Dawn"));
const moved = draft(markdown("Dusk"), divider);
const recovery = draft();

function renderedMiddle(expected: typeof original) {
  const heading = '<h2 id="ferry">Ferry</h2>';
  if (expected === inserted) return ["<hr>", heading, "<p><em>Dawn</em></p>"];
  if (expected === moved) return [heading, "<p><em>Dusk</em></p>", "<hr>"];
  if (expected === original) return ["<hr>"];
  return [];
}

test("A Markdown heading and emphasis cross a divider in a private draft before removal", () =>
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
          const siblings = document.root.children;
          if (mode === "changed") {
            if (siblings.length === 4) siblings[2].markdown = "## Ferry\n\n*Noon*";
            else siblings.splice(2, 0, markdown("Dawn"));
          }
          if (mode === "changed-order") [siblings[0], siblings[1]] = [siblings[1], siblings[0]];
        }
        expect(document, stage + " ordered draft blocks").toEqual(expected);
        const blocks = await page.evaluate((html) => {
          const body = new DOMParser().parseFromString(html, "text/html").body;
          return Array.from(body.childNodes, (node) =>
            node instanceof Element ? node.outerHTML : node.textContent?.trim(),
          ).filter(Boolean);
        }, post.html!);
        expect(blocks, stage + " rendered siblings").toEqual([
          "<p>North pier</p>",
          ...renderedMiddle(expected),
          "<p>South pier</p>",
        ]);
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
            .soft(response.status(), "Markdown insertion")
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
        // The refused card cannot be moved or removed. Reuse the unchanged revision.
        await edit("recovery", recovery);
      }
    },
    { port: 28294 },
  ));
