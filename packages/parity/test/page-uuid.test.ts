import { randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { adminClientCall, checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const worker = process.env.PARITY_WORKER === "1";
const changed = import.meta.env.MODE === "changed";
const admin = "/ghost/api/admin/";
const api = "/ghost/api/content/";
const original = "The crossing departs from the south pier.";
const restricted = "The member crossing departs at seven.";
const revised = "The revised crossing departs at nine.";
type Resource = "pages" | "posts";

async function compareEntry(
  resource: Resource,
  owner: APIRequestContext,
  reader: APIRequestContext,
  origin: string,
  key: string,
) {
  const slug = "crossing-" + resource;
  const permalink = "/" + slug + "/";
  const record = async (
    status: number,
    label: string,
    send: () => ReturnType<APIRequestContext["post"]>,
  ) => {
    const result = await checkedAdminJson<Record<Resource, AdminPost[]>>(
      resource + " " + label,
      status,
      send,
    );
    expect(result[resource].length, resource + " " + label + " returns one entry").toBe(1);
    return result[resource][0];
  };
  let current = await record(201, "create the draft", () =>
    owner.post(admin + resource + "/", {
      data: { [resource]: [{ slug, title: "Crossing " + resource, ...content(original) }] },
    }),
  );
  expect(current.slug).toBe(slug);
  expect(current.status).toBe("draft");
  const { id, uuid } = current;
  expect(/^[a-f0-9-]{36}$/.test(uuid), resource + " Admin UUID exists").toBe(true);
  const preview = "/p/" + uuid + "/";
  expect(current.url === origin + preview, resource + " Admin draft URL").toBe(true);

  const edit = async (patch: object, status: "draft" | "published") => {
    current = await record(200, "save " + status, () =>
      owner.put(admin + resource + "/" + id + "/", {
        data: { [resource]: [{ ...patch, updated_at: current.updated_at }] },
      }),
    );
    expect(current.status).toBe(status);
    expect(current.uuid === uuid, resource + " UUID remains stable on save").toBe(true);
  };

  const get = (path: string, label: string, params?: Record<string, string>) =>
    adminClientCall(label, () => reader.get(path, { params, maxRedirects: 0 }));
  const surfaces: {
    path: string;
    kind: "browse" | "ID" | "slug";
    params: Record<string, string>;
  }[] = [
    { path: api + resource + "/", kind: "browse", params: { key, filter: "slug:" + slug } },
    { path: api + resource + "/" + id + "/", kind: "ID", params: { key } },
    { path: api + resource + "/slug/" + slug + "/", kind: "slug", params: { key } },
  ];
  const checkReader = async (
    label: string,
    published: boolean,
    visibleText?: string,
    repeated = false,
  ) => {
    const response = await get(permalink, label + " permalink");
    expect(response.status(), label + " permalink status").toBe(published ? 200 : 404);
    const html = await response.text();
    // Ordinary page markup omits the preview UUID used by the keyed API.
    if (resource === "pages")
      expect(html.includes(uuid), label + " permalink omits the preview UUID").toBe(false);
    for (const body of [original, restricted, revised]) {
      expect(html.includes(body), label + " permalink text " + body).toBe(body === visibleText);
    }

    for (const { path, kind, params } of surfaces) {
      const surface = label + " " + kind;
      const result = await get(path, surface, params);
      expect(result.status(), surface + " status").toBe(
        !published && kind !== "browse" ? 404 : 200,
      );
      if (worker && published && repeated) {
        expect(result.headers()["x-ghostflare-cache"], surface + " cache").toBe("HIT");
      }
      const raw = await result.text();
      if (!published) {
        if (kind === "browse")
          expect(JSON.parse(raw)[resource].length, surface + " draft omitted").toBe(0);
        expect(raw.includes(uuid), surface + " contains no draft UUID").toBe(false);
        expect(
          [original, restricted, revised].some((text) => raw.includes(text)),
          surface + " contains no draft text",
        ).toBe(false);
        continue;
      }
      const rows = JSON.parse(raw)[resource] as AdminPost[];
      expect(rows.length, surface + " matches a single entry").toBe(1);
      const row = rows[0];
      const observed =
        changed && kind === "browse" && resource === "pages" && visibleText && !repeated
          ? { ...row, uuid: undefined }
          : row;
      expect.soft(observed.uuid === uuid, surface + " returns the saved UUID").toBe(true);
      expect(row.slug, surface + " slug").toBe(slug);
      expect(Object.hasOwn(row, "lexical"), surface + " omits Lexical").toBe(false);
      expect(Object.hasOwn(row, "mobiledoc"), surface + " omits Mobiledoc").toBe(false);
      for (const body of [original, restricted, revised]) {
        expect(raw.includes(body), surface + " text " + body).toBe(body === visibleText);
      }
    }
  };

  const checkPreview = async (label: string, status: 301 | 302, destination: string) => {
    const redirect = await get(preview, label + " preview redirect");
    expect(redirect.status(), label + " preview redirect status").toBe(status);
    const cache = redirect.headers()["cache-control"];
    if (status === 301)
      expect.soft(cache, label + " public redirect lifetime").toBe("public, max-age=31536000");
    else expect(cache, label + " draft redirect").toContain("no-store");
    const location = redirect.headers().location;
    expect(
      !!location && new URL(location, origin).href === origin + destination,
      label + " preview redirect destination",
    ).toBe(true);
  };

  async function projections(state: "public" | "restricted") {
    for (const { path, kind, params } of surfaces) {
      const identifier = kind === "browse" ? [] : [kind === "ID" ? "id" : "slug"];
      const selections = [
        { query: "fields=title, UUID", includeUuid: true, keys: ["title", ...identifier] },
        { query: "fields=title", includeUuid: false, keys: ["title", ...identifier] },
        { query: "fields=uuid,lexical,mobiledoc", includeUuid: true, keys: identifier },
      ];
      if (resource === "pages") {
        selections.push(
          {
            query: "fields=uuid,lexical,mobiledoc,email_subject",
            includeUuid: true,
            keys: identifier,
          },
          { query: "fields=title&fields=uuid", includeUuid: true, keys: ["title", ...identifier] },
          {
            query: "fields=title,uuid&fields=slug",
            includeUuid: false,
            keys: kind === "ID" ? ["id", "slug"] : ["slug"],
          },
          { query: "fields[]=title", includeUuid: false, keys: ["title", ...identifier] },
          { query: "fields[0]=uuid", includeUuid: true, keys: identifier },
        );
        const empty = await get(path, state + " empty fields", { ...params, fields: "" });
        expect(empty.status()).toBe(200);
        const [row] = (await empty.json()).pages;
        expect
          .soft(
            row.uuid === uuid && row.title === current.title,
            state + " " + kind + " empty fields use defaults",
          )
          .toBe(true);
        expect.soft(row.html?.includes(original)).toBe(state === "public");
        expect.soft(row.html?.includes(restricted)).toBe(false);
      }
      for (const { query, includeUuid, keys } of selections) {
        const label = resource + " " + state + " " + kind + " projection " + query;
        const result = await get(path + "?" + new URLSearchParams(params) + "&" + query, label);
        expect(result.status(), label + " status").toBe(200);
        const raw = await result.text();
        const rows = JSON.parse(raw)[resource] as AdminPost[];
        expect(rows.length, label + " matches a single entry").toBe(1);
        const row = rows[0];
        expect
          .soft(
            includeUuid ? row.uuid === uuid : !Object.hasOwn(row, "uuid"),
            label + " UUID selection",
          )
          .toBe(true);
        expect
          .soft(
            Object.keys(row)
              .filter((name) => name !== "uuid")
              .sort(),
            label + " safe fields",
          )
          .toEqual(keys.sort());
        expect(raw.includes(restricted), label + " hides gated text").toBe(false);
      }
    }
  }

  await checkReader(resource + " never published", false);
  await checkPreview(resource + " initial draft", 302, preview + "?member_status=free");
  const initial = await get(preview + "?member_status=free", resource + " initial draft preview");
  expect(initial.status()).toBe(200);
  expect(initial.headers()["cache-control"]).toContain("no-store");
  expect((await initial.text()).includes(original), resource + " initial draft body").toBe(true);

  await edit({ status: "published" }, "published");
  await checkReader(resource + " published", true, original);
  await checkReader(resource + " published repeated", true, original, true);
  await checkPreview(resource + " published", 301, permalink);
  await projections("public");

  await edit({ visibility: "members", ...content(restricted) }, "published");
  await checkReader(resource + " restricted", true);
  await checkReader(resource + " restricted repeated", true, undefined, true);
  await projections("restricted");

  await edit({ status: "draft" }, "draft");
  await checkReader(resource + " withdrawn", false);
  await checkPreview(resource + " withdrawn", 302, preview + "?member_status=free");
  await edit(content(revised), "draft");
  await checkReader(resource + " revised draft", false);
  for (const audience of ["anonymous", "free"] as const) {
    const label = resource + " withdrawn preview for " + audience;
    const response = await get(preview + "?member_status=" + audience, label);
    expect(response.status(), label + " status").toBe(200);
    expect(response.headers()["cache-control"], label + " no-store").toContain("no-store");
    const body = await response.text();
    expect(body.includes(restricted), label + " omits superseded body").toBe(false);
    const observed = changed && resource === "pages" ? body.replaceAll(revised, "") : body;
    expect.soft(observed.includes(revised), label + " current body").toBe(audience === "free");
  }
}

test("Published page and post UUIDs retain the same preview link across withdrawal", async () => {
  const site = worker ? await workerPublication() : disposableGhost(2682);
  let staff: APIRequestContext | undefined;
  let reader: APIRequestContext | undefined;
  try {
    if ("start" in site) site.start();
    const { origin } = site;
    staff = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
    reader = await request.newContext({ baseURL: origin });
    const owner = staff;
    const anonymous = reader;
    const { name, email, site: blogTitle } = fixture;
    const password = randomUUID();
    await checkedAdminJson("Set up the UUID comparison", 201, () =>
      owner.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    const login = await adminClientCall("Sign in as the fixture owner", () =>
      owner.post(admin + "session/", { data: { username: email, password } }),
    );
    expect(login.status()).toBe(201);
    const home = await adminClientCall("Read the publication home", () => anonymous.get("/"));
    const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected the publication's Content key");
    for (const resource of ["pages", "posts"] as const) {
      await compareEntry(resource, owner, anonymous, origin, key);
    }
    const missing = await adminClientCall("Read a missing preview", () =>
      anonymous.get("/p/" + randomUUID() + "/", { maxRedirects: 0 }),
    );
    expect(missing.status(), "An unknown preview UUID returns 404").toBe(404);
  } finally {
    try {
      await Promise.all([staff?.dispose(), reader?.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
