import { randomUUID } from "node:crypto";
import {
  chromium,
  request,
  type APIRequestContext,
  type APIResponse,
  type Locator,
} from "playwright";
import { expect } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "./admin-client-helpers";
import { fixture } from "./fixture";
import { admin, worker } from "./member-helpers";
import { disposableGhost } from "./target";

const changed = import.meta.env.MODE === "changed";
export const formats = "mobiledoc,lexical,html,plaintext";
export const before = "Board at noon.";
export const after = "Meet on deck.";
const web = `<p>${before}</p><p>${after}</p>`;
const words = before + "\n\n" + after;

type Preview = (
  post: AdminPost,
  audience?: "free" | "paid" | "all",
) => Promise<{
  article: Locator;
  html: string;
  preheader: string | null;
  plaintext: string;
}>;

type EmailWrites = {
  type: "email" | "email-cta";
  initial: object;
  cards: object[];
  expectedCards: object[];
  markers: string[];
  checkInitial: (post: AdminPost) => Promise<void>;
  checkEdit: (post: AdminPost) => Promise<void>;
};

// Exercise identical authorization, revision and reader boundaries for both
// email-only card types. Each comparison owns its card and email expectations.
export async function withLegacyEmail(
  port: number,
  run: (context: {
    staff: APIRequestContext;
    origin: string;
    preview: Preview;
    checkWrites: (scenario: EmailWrites) => Promise<void>;
  }) => Promise<void>,
) {
  const site = worker
    ? await (await import("./worker-target")).workerPublication()
    : disposableGhost(port);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const reader = await request.newContext({ baseURL: origin });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const client = await adminIntegration({ request: staff }, origin, password, "Sailing notices");
    const view = await browser.newPage({ javaScriptEnabled: false });
    await view.route("**/*", (route) => route.abort());
    async function preview(post: AdminPost, audience: "free" | "paid" | "all" = "free") {
      const { email_previews } = await checkedAdminJson<{
        email_previews: { html: string; plaintext: string; subject: string }[];
      }>(audience + " newsletter", 200, () =>
        staff.get(
          admin +
            "email_previews/posts/" +
            post.id +
            "/" +
            (audience === "all" ? "" : "?member_status=" + audience),
        ),
      );
      const [mail] = email_previews;
      expect(mail.subject).toBe(post.title);
      await view.setContent(mail.html);
      return {
        article: view.getByTestId("email-preview-content"),
        html: mail.html,
        preheader: await view.locator(".preheader").textContent(),
        plaintext: mail.plaintext,
      };
    }

    async function checkWrites({
      type,
      initial,
      cards,
      expectedCards,
      markers,
      checkInitial,
      checkEdit,
    }: EmailWrites) {
      function body(version: string, cards: object[]) {
        return JSON.stringify({
          version,
          atoms: [],
          markups: [],
          cards: cards.map((payload) => [type, payload]),
          sections: [
            [1, "p", [[0, [], 0, before]]],
            ...cards.map((_, index) => [10, index]),
            [1, "p", [[0, [], 0, after]]],
          ],
        });
      }

      const first = body("0.3.1", [initial]);
      const replacement = body("0.3.2", cards);
      for (const resource of ["posts", "pages"] as const) {
        const collection = admin + resource + "/";
        async function one(label: string, status: number, action: () => Promise<APIResponse>) {
          const result = await checkedAdminJson<Record<typeof resource, AdminPost[]>>(
            resource + " " + label,
            status,
            action,
          );
          return result[resource][0];
        }
        const draft = await one("create", 201, () =>
          staff.post(collection, {
            params: { formats },
            data: { [resource]: [{ title: "Early crossing " + resource, mobiledoc: first }] },
          }),
        );
        const url = collection + draft.id + "/?formats=" + formats;
        const read = () => one("read", 200, () => staff.get(url));
        const put = (post: AdminPost, input: object) =>
          staff.put(url, { data: { [resource]: [{ updated_at: post.updated_at, ...input }] } });
        const title = "Noon crossing " + resource;
        const renamed = await one("rename", 200, () => put(draft, { title }));
        const rendered = { mobiledoc: null, html: web, plaintext: words, excerpt: words };
        for (const post of [draft, renamed, await read()]) {
          expect(post).toMatchObject({ ...rendered, status: "draft", lexical: draft.lexical });
          expect(JSON.parse(post.lexical ?? "").root.children[1]).toEqual({
            type,
            ...initial,
          });
        }
        if (resource === "posts") await checkInitial(renamed);
        const edit = await adminClientCall("Replace " + resource + " email", () =>
          client[resource].edit(
            { id: draft.id, updated_at: renamed.updated_at, mobiledoc: replacement },
            { formats },
          ),
        );
        const saved = await read();
        const winner = {
          ...rendered,
          title,
          status: "draft",
          updated_at: edit.updated_at,
          lexical: edit.lexical,
        };
        for (const post of [edit, saved]) {
          expect(post).toMatchObject(winner);
          expect
            .soft(
              JSON.parse(post.lexical ?? "").root.children.slice(1, -1),
              resource + " saved " + type + " cards",
            )
            .toEqual(expectedCards.map((card) => ({ type, ...card })));
        }
        const stale = await checkedAdminJson<{ errors: object[] }>("Stale revision", 409, () =>
          put(saved, { mobiledoc: first, updated_at: "2018-01-01T00:00:00.000Z" }),
        );
        expect(stale.errors).toMatchObject([
          {
            type: "UpdateCollisionError",
            details: { changedFields: ["lexical"], serverUpdatedAt: saved.updated_at },
          },
        ]);
        expect(await read()).toMatchObject(winner);
        const invalid = await checkedAdminJson<{ errors: object[] }>("Missing card", 422, () =>
          put(saved, {
            mobiledoc: JSON.stringify({ ...JSON.parse(replacement), sections: [[10, 99]] }),
          }),
        );
        expect(invalid.errors).toMatchObject([
          { type: "ValidationError", context: "Invalid mobiledoc structure." },
        ]);
        expect(await read()).toMatchObject(winner);

        async function checkReaders(post: AdminPost, live: boolean) {
          const uuid = await reader.get("/p/" + post.uuid + "/?member_status=free");
          const page = await reader.get("/" + post.slug + "/");
          const api = await reader.get(
            "/ghost/api/content/" + resource + "/slug/" + post.slug + "/",
            {
              params: { key: client.contentKey, formats: "html,plaintext" },
            },
          );
          expect(uuid.status()).toBe(200);
          expect((await uuid.text()).includes(web)).toBe(true);
          for (const response of [page, api]) expect(response.status()).toBe(live ? 200 : 404);
          for (const response of [uuid, page, api]) {
            const raw = await response.text();
            const observed = changed && live && response === api ? raw + markers[0] : raw;
            const leaked = markers.filter((marker) => observed.includes(marker));
            expect.soft(leaked, resource + " web privacy").toEqual([]);
          }
          if (!live) return;
          expect((await page.text()).includes(web)).toBe(true);
          const row = (await api.json())[resource][0];
          expect(row).toMatchObject({ id: post.id, html: web, plaintext: words, excerpt: words });
          expect(row).not.toHaveProperty("lexical");
          expect(row).not.toHaveProperty("mobiledoc");
        }
        await checkReaders(saved, false);
        if (resource === "posts") await checkEdit(saved);
        const published = await one("publish", 200, () => put(saved, { status: "published" }));
        expect(published).toMatchObject({
          ...rendered,
          title,
          status: "published",
          lexical: saved.lexical,
        });
        await checkReaders(published, true);
        if (resource === "posts") await checkEdit(published);
      }
    }
    await run({ staff, origin, preview, checkWrites });
  } finally {
    await browser.close();
    await reader.dispose();
    await staff.dispose();
    await site.stop();
  }
}
