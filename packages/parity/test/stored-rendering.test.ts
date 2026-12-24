import { randomUUID } from "node:crypto";
import { request, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const formats = "lexical,html,plaintext";
const changed = import.meta.env.MODE === "changed";
const earlier = "Earlier web edition";
const current = "Editable edition";
const replacement = "Replacement edition";
const block = { direction: "ltr", format: "", indent: 0, version: 1 };
type Entry = AdminPost & { plaintext?: string; excerpt?: string };
test("Metadata saves preserve earlier web output until a body change or forced render", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2711);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  const reader = await request.newContext({ baseURL: origin });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const { posts, contentKey: key } = await adminIntegration(
      { request: staff },
      origin,
      password,
      "Stored rendering",
    );

    for (const resource of ["posts", "pages"] as const) {
      const collection = admin + resource + "/";
      async function one(label: string, status: number, action: () => Promise<APIResponse>) {
        const result = await checkedAdminJson<Record<typeof resource, Entry[]>>(
          resource + " " + label,
          status,
          action,
        );
        return result[resource][0];
      }
      const draft = await one("create", 201, () =>
        staff.post(collection, {
          params: { formats },
          data: {
            [resource]: [{ title: "Stored " + resource, lexical: content(current).lexical }],
          },
        }),
      );
      expect(draft.html).toBe(content(current).html);
      expect(draft.lexical).toContain(current);
      const path = collection + draft.id + "/?formats=" + formats;
      const read = () => one("reopen", 200, () => staff.get(path));
      const write = (saved: AdminPost, input: object, query = "") =>
        staff.put(path + query, {
          data: { [resource]: [{ updated_at: saved.updated_at, ...input }] },
        });
      const edit = (saved: AdminPost, input: object, query = "") =>
        one("save " + Object.keys(input).join(",") + query, 200, () => write(saved, input, query));

      // Simulate output from an older renderer without changing the editable document.
      expect(draft.id).toMatch(/^[a-f0-9]{24}$/);
      const textColumn = "db" in site ? "" : ", plaintext='" + earlier + "'";
      const sql = `UPDATE posts SET html='${content(earlier).html}'${textColumn} WHERE id='${draft.id}'`;
      if ("db" in site) await site.db.prepare(sql).run();
      else site.fixtureSql(sql);

      function verify(label: string, entry: Entry, web = earlier, body = current) {
        expect
          .soft(entry.lexical, resource + " " + label + " Lexical")
          .toBe(draft.lexical?.replace(current, body));
        expect.soft(entry.plaintext, resource + " " + label + " plaintext").toBe(web);
        expect.soft(entry.excerpt, resource + " " + label + " excerpt").toBe(web);
        expect.soft(entry.html, resource + " " + label + " HTML").toBe(content(web).html);
      }
      async function publicRead(saved: AdminPost, state: "draft" | "members" | "public") {
        const response = await reader.get(
          "/ghost/api/content/" + resource + "/slug/" + saved.slug + "/",
          { params: { key } },
        );
        const source = await reader.get("/" + saved.slug + "/");
        const html = await source.text();
        expect.soft(response.status(), "Content " + state).toBe(state === "draft" ? 404 : 200);
        expect.soft(source.status(), "Source " + state).toBe(state === "draft" ? 404 : 200);
        if (state === "public") {
          const entry = (await response.json())[resource][0];
          expect.soft(entry.html, "Content " + resource).toBe(content(earlier).html);
          expect.soft(html, "Source " + resource).toContain(content(earlier).html);
        } else {
          const raw = await response.text();
          for (const marker of [earlier, current, replacement]) {
            expect.soft(raw, "Content " + state).not.toContain(marker);
            expect.soft(html, "Source " + state).not.toContain(marker);
          }
        }
      }
      const original = await read();
      verify("fixture", original);
      expect(original.updated_at).toBe(draft.updated_at);
      const renamed = await edit(original, { title: "Revised " + resource });
      verify("title", renamed);
      const reopened = await read();
      verify("reopen", reopened);
      expect(reopened.title).toBe("Revised " + resource);
      expect(reopened.updated_at).toBe(renamed.updated_at);
      const observed = changed ? reopened.html?.replace(earlier, current) : reopened.html;
      expect
        .soft(observed, resource + " title-only save retains earlier rendering")
        .toBe("<p>" + earlier + "</p>");
      const repeated =
        resource === "posts"
          ? await adminClientCall("Integration resubmits saved Lexical", () =>
              posts.edit(
                { id: draft.id, updated_at: reopened.updated_at, lexical: reopened.lexical },
                { formats },
              ),
            )
          : await edit(reopened, { lexical: reopened.lexical });
      verify("same document", repeated);
      const preview = await reader.get("/p/" + draft.uuid + "/?member_status=free");
      expect(preview.status()).toBe(200);
      expect.soft(await preview.text(), "Draft preview").toContain("<p>" + earlier + "</p>");
      await publicRead(repeated, "draft");
      // The email article follows the editable document. Only a filtered
      // preview regenerates the preheader from that same article.
      if (resource === "posts") {
        for (const audience of ["free", "paid"] as const) {
          const {
            email_previews: [{ html, plaintext }],
          } = await checkedAdminJson<{ email_previews: { html: string; plaintext: string }[] }>(
            audience + " email",
            200,
            () =>
              staff.get(admin + "email_previews/posts/" + draft.id + "/", {
                params: { member_status: audience },
              }),
          );
          const preheader = html.match(/<span\b[^>]*class="preheader"[^>]*>([^<]*)<\/span>/)?.[1];
          const observed = changed && audience === "paid" ? current : preheader;
          expect
            .soft(observed, audience + " email preheader")
            .toBe(audience === "free" ? current : earlier);
          expect.soft(html.replace(/\sstyle="[^"]*"/g, "")).toContain("<p>" + current + "</p>");
          expect.soft(plaintext).toContain(current);
          expect.soft(plaintext).not.toContain(earlier);
        }
      }
      const live = await edit(repeated, { status: "published" });
      verify("publication", live);
      await publicRead(live, "public");
      const restricted = await edit(live, { visibility: "members" });
      verify("restriction", restricted);
      await publicRead(restricted, "members");
      const withdrawn = await edit(restricted, { status: "draft" });
      verify("withdrawal", withdrawn);
      await publicRead(withdrawn, "draft");
      const stale = { ...original, updated_at: "2018-01-01T00:00:00.000Z" };
      await checkedAdminJson("Stale edit", 409, () =>
        write(stale, { lexical: content(replacement).lexical }, "&force_rerender=true"),
      );
      await checkedAdminJson("Malformed body", 422, () =>
        write(withdrawn, {
          lexical: JSON.stringify({ root: { ...block, type: "root", children: [] } }),
        }),
      );
      const unchanged = await read();
      expect(unchanged.updated_at).toBe(withdrawn.updated_at);
      verify("rejected writes", unchanged);
      const retained = await edit(
        unchanged,
        { title: "Keep " + resource },
        "&source=html&force_rerender=false",
      );
      verify("false flag", retained);
      const forced = await edit(stale, {}, "&force_rerender=true");
      verify("forced render", forced, current);
      verify("reopened forced render", await read(), current);
      const resubmitted = await edit(
        stale,
        { title: forced.title, lexical: forced.lexical },
        "&force_rerender=true",
      );
      verify("unchanged forced document", resubmitted, current);
      expect(resubmitted.title).toBe(retained.title);
      const replaced = await edit(resubmitted, { lexical: content(replacement).lexical });
      verify("replacement", replaced, replacement, replacement);
      verify("final read", await read(), replacement, replacement);
      const cleared = await edit(replaced, { lexical: null });
      expect.soft(cleared.html, resource + " cleared body").toBeNull();
      expect(JSON.parse(cleared.lexical ?? "null").root.children).toMatchObject([
        { type: "paragraph", children: [] },
      ]);
      const blank = await read();
      expect.soft(blank.html, resource + " reopened blank").toBeNull();
      expect.soft(blank.lexical).toBe(cleared.lexical);
    }
  } finally {
    try {
      await Promise.all([staff.dispose(), reader.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
