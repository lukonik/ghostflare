import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { request } from "playwright";
import { expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  checkedAdminJson,
  type AdminPost,
} from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const formats = "lexical,mobiledoc,html";
const changed = import.meta.env.MODE === "changed";

function sample(href: string) {
  const card = { version: 1, code: "await ferry()", caption: `<a href="${href}">see</a>` };
  return {
    lexical: JSON.stringify({
      root: {
        children: [{ type: "codeblock", ...card }],
        direction: null,
        format: "",
        indent: 0,
        type: "root",
        version: 1,
      },
    }),
    mobiledoc: JSON.stringify({
      version: "0.3.1",
      ghostVersion: "4.0",
      atoms: [],
      markups: [],
      cards: [["code", card]],
      sections: [[10, 0]],
    }),
  };
}

test("Repeating the saved draft body keeps the revision usable by a second writer", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2733);
  const { origin } = site;
  const staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const client = await adminIntegration({ request: staff }, origin, password, "Draft desk");
    const absolute = origin + "/abc/";
    async function create(
      resource: "posts" | "pages",
      format: "lexical" | "mobiledoc",
      href: string,
    ) {
      const collection = admin + resource + "/";
      const label = [resource, format, href].join(" ");
      const title = "Draft " + label;
      const input = { [format]: sample(href)[format] };
      const created = await checkedAdminJson<Record<typeof resource, AdminPost[]>>(
        label + " create",
        201,
        () =>
          staff.post(collection, {
            params: { formats },
            data: { [resource]: [{ title, ...input }] },
          }),
      );
      const draft = created[resource][0];
      // Ghost expands the root-relative caption on read. Sending the original
      // value again is a real edit even though the rendered link looks the same.
      const saved = href === "/abc/" ? absolute : href;
      const expected = {
        id: draft.id,
        title,
        status: "draft",
        lexical: sample(saved).lexical,
        mobiledoc: null,
        html:
          '<figure class="kg-card kg-code-card"><pre><code>await ferry()</code></pre>' +
          `<figcaption><a href="${saved}">see</a></figcaption></figure>`,
      };
      expect(draft, label).toMatchObject(expected);
      const path = collection + draft.id + "/?formats=" + formats;
      const read = async () => {
        const reply = await checkedAdminJson<Record<typeof resource, AdminPost[]>>(
          label + " reopen",
          200,
          () => staff.get(path),
        );
        return reply[resource][0];
      };
      const write = (updated_at: string, patch: object, options = "") =>
        staff.put(path + options, { data: { [resource]: [{ updated_at, ...patch }] } });
      const copy = await adminClientCall(label + " integration read", () =>
        client[resource].read({ id: draft.id }, { formats }),
      );
      expect(copy).toMatchObject({ ...expected, updated_at: draft.updated_at });
      return { resource, label, href, input, draft, expected, read, write, copy };
    }

    const drafts = [];
    for (const resource of ["posts", "pages"] as const) {
      for (const format of ["lexical", "mobiledoc"] as const) {
        for (const href of [absolute, "abc/", "/abc/"])
          drafts.push(await create(resource, format, href));
      }
    }

    // Ghost stores whole seconds. Cross the last creation second before
    // repeating any save so a spurious write cannot hide behind clock precision.
    await delay(1100);
    const repeats = [];
    for (const item of drafts) {
      const { resource, label, href, input, draft, expected, read, write } = item;
      const { uuid, updated_at } = draft;
      const preview = "/p/" + uuid + "/";
      const previews = [
        preview,
        ...["anonymous", "free", "paid"].map((status) => preview + "?member_status=" + status),
      ].join(", ");
      const repeat = await adminClientCall(label + " repeat", () => write(updated_at, input));
      expect(repeat.status(), label).toBe(200);
      expect(repeat.headers()["x-cache-invalidate"], label).toBe(previews);
      const saved: AdminPost = (await repeat.json())[resource][0];
      expect(saved, label).toMatchObject(expected);
      if (href === "/abc/") {
        expect(Date.parse(saved.updated_at), label).toBeGreaterThan(Date.parse(updated_at));
      } else {
        const observed = changed
          ? new Date(Date.parse(saved.updated_at) + 1000).toISOString()
          : saved.updated_at;
        expect.soft(observed, label + " preserves the revision").toBe(updated_at);
      }
      expect(await read(), label).toMatchObject({ ...expected, updated_at: saved.updated_at });
      repeats.push({ ...item, saved });
    }

    for (const {
      resource,
      label,
      href,
      input,
      draft,
      expected,
      read,
      write,
      copy,
      saved,
    } of repeats) {
      const { id, updated_at } = draft;
      const edit = async (version: string, patch: object, options = "") => {
        const result = await checkedAdminJson<Record<typeof resource, AdminPost[]>>(
          label + " edit",
          200,
          () => write(version, patch, options),
        );
        return result[resource][0];
      };
      let winner = saved;
      if (href !== "/abc/") {
        const again = await edit(updated_at, { ...input, title: draft.title, status: "draft" });
        const original = { ...expected, updated_at };
        expect.soft(again, label + " unchanged title and status").toMatchObject(original);
        for (const option of ["&save_revision=false", "&save_revision="]) {
          const ordinary = await edit(updated_at, input, option);
          expect.soft(ordinary, label + option).toMatchObject(original);
        }
        const retried = await adminClientCall(label + " integration retry", () =>
          client[resource].edit({ id, updated_at, ...input }, { formats }),
        );
        expect.soft(retried, label + " integration retry").toMatchObject(original);
        expect(await read(), label).toMatchObject(original);
        const rename = { ...input, title: "Revised " + copy.title };
        winner = await adminClientCall(label + " integration rename", () =>
          client[resource].edit({ id, updated_at: copy.updated_at, ...rename }, { formats }),
        );
        expect(winner).toMatchObject({ ...expected, title: rename.title });
        expect(Date.parse(winner.updated_at), label).toBeGreaterThan(Date.parse(updated_at));
      }
      const final = { ...expected, title: winner.title, updated_at: winner.updated_at };
      const stale = await checkedAdminJson<{ errors: object[] }>(label + " stale title", 409, () =>
        write(updated_at, { title: "Losing title" }),
      );
      expect(stale.errors).toMatchObject([
        {
          type: "UpdateCollisionError",
          code: "UPDATE_COLLISION",
          details: {
            changedFields: ["title"],
            clientUpdatedAt: updated_at,
            serverUpdatedAt: winner.updated_at,
          },
        },
      ]);
      expect(await read(), label).toMatchObject(final);
      const invalid = await checkedAdminJson<{ errors: object[] }>(
        label + " malformed edit",
        422,
        () => write(winner.updated_at, { title: "Invalid save", lexical: "{" }),
      );
      expect(invalid.errors).toMatchObject([{ type: "ValidationError", property: "lexical" }]);
      expect(await read(), label).toMatchObject(final);
    }
  } finally {
    try {
      await staff.dispose();
    } finally {
      await site.stop();
    }
  }
});
