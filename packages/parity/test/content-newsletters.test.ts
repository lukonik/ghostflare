import { randomUUID } from "node:crypto";
import { request } from "playwright";
import { assert, expect, test } from "vitest";
import { checkedAdminJson } from "../admin-client-helpers";
import { checkDirectoryFilters } from "../directory-filters";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { disposableGhost } from "../target";

const newslettersPath = "/ghost/api/content/newsletters/";
const dispatch = {
  name: "Aardvark dispatch",
  description: "Notes from the docks",
  subscribe_on_signup: false,
};
const senderEmail = "dispatch@example.test";
const privateReply = "private-reply@example.test";
const archiveName = "Archived tide notes";
const archiveSlug = "archived-tide-notes";
const archivedId = "000000000000000000000123";
const archivedUuid = "00000000-0000-4000-8000-000000000123";
const stamp = "2022-01-01T00:00:00.000Z";
const date = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/);
const publicId = expect.stringMatching(/^[a-f0-9]{24}$/);
const publicUuid = expect.stringMatching(/^[a-f0-9-]{36}$/);
const defaultRow = {
  id: publicId,
  uuid: publicUuid,
  name: fixture.site,
  description: null,
  slug: "default-newsletter",
  sender_email: null,
  subscribe_on_signup: true,
  visibility: "members",
  sort_order: 0,
  created_at: date,
  updated_at: date,
};

type Newsletter = { id: string; uuid: string; slug: string; name: string };
type Pagination = {
  page: number;
  limit: number;
  pages: number;
  total: number;
  next: number | null;
  prev: number | null;
};
type Browse = { newsletters: Newsletter[]; meta: { pagination: Pagination } };

function pagination(total: number, overrides: Partial<Pagination> = {}) {
  return { page: 1, limit: 15, pages: 1, total, next: null, prev: null, ...overrides };
}

test("Content API newsletter browse matches Portal reads, paging and public field restrictions", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2644);
  const { origin } = site;
  const staff = await request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { Origin: origin },
  });
  try {
    if ("start" in site) site.start();
    const password = randomUUID();
    const { email, name, site: blogTitle } = fixture;
    await checkedAdminJson("Owner setup", 201, () =>
      staff.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    expect(
      (await staff.post(admin + "session/", { data: { username: email, password } })).status(),
      "Owner sign-in",
    ).toBe(201);
    const key = (await (await fetch(origin + "/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");

    const read = (options: Record<string, string> = {}, etag?: string) =>
      fetch(origin + newslettersPath + "?" + new URLSearchParams({ key, ...options }), {
        headers: etag ? { "If-None-Match": etag, "Cache-Control": "max-age=0" } : {},
      });
    const browse = async (options: Record<string, string> = {}, etag?: string) => {
      const response = await read(options, etag);
      expect(response.status, "Keyed newsletter browse " + JSON.stringify(options)).toBe(200);
      const validator = response.headers.get("etag");
      assert(validator, "Newsletter listing has a validator");
      const raw = await response.text();
      return { body: JSON.parse(raw) as Browse, raw, validator };
    };

    const portalQuery = { limit: "100" };
    const initial = await browse(portalQuery);
    expect(initial.body).toEqual({
      newsletters: [defaultRow],
      meta: { pagination: pagination(1, { limit: 100 }) },
    });
    const current = await read(portalQuery, initial.validator);
    expect(current.status, "Current validator before the write").toBe(304);
    expect(await current.text()).toBe("");

    const {
      newsletters: [saved],
    } = await checkedAdminJson<{ newsletters: Newsletter[] }>("Add an active newsletter", 201, () =>
      staff.post(admin + "newsletters/", { data: { newsletters: [dispatch] } }),
    );
    const created = await browse(portalQuery, initial.validator);
    expect(created.validator, "Staff add changes the public representation").not.toBe(
      initial.validator,
    );
    const activeRow = {
      id: saved.id,
      uuid: saved.uuid,
      slug: "aardvark-dispatch",
      ...dispatch,
      sender_email: null,
      sort_order: 1,
      visibility: "members",
      created_at: date,
      updated_at: date,
    };
    expect(created.body).toEqual({
      newsletters: [defaultRow, activeRow],
      meta: { pagination: pagination(2, { limit: 100 }) },
    });

    // Seed an archived row and sender settings in the disposable databases.
    // Editing those settings in Worker Admin is tracked separately.
    const archive = `INSERT INTO newsletters
      (id, uuid, name, slug, status, subscribe_on_signup, sort_order, created_at, updated_at)
      VALUES ('${archivedId}', '${archivedUuid}', '${archiveName}', '${archiveSlug}',
        'archived', 0, 2, '2022-01-01 00:00:00', '2022-01-01 00:00:00')`;
    const setSender = `UPDATE newsletters SET
        visibility = 'paid', sender_email = '${senderEmail}', updated_at = '2022-01-01 00:00:00'`;
    const matchDispatch = " WHERE slug = 'aardvark-dispatch'";
    if ("db" in site) {
      await site.db.batch([site.db.prepare(archive), site.db.prepare(setSender + matchDispatch)]);
    } else {
      site.fixtureSql(
        archive + "; " + setSender + `, sender_reply_to = '${privateReply}'` + matchDispatch,
      );
    }
    const paid = { ...activeRow, visibility: "paid", sender_email: senderEmail, updated_at: stamp };
    const baseline = await browse(portalQuery, created.validator);
    const raw =
      import.meta.env.MODE === "changed"
        ? JSON.stringify({
            ...baseline.body,
            newsletters: [
              ...baseline.body.newsletters,
              { slug: archiveSlug, sender_reply_to: privateReply },
            ],
          })
        : baseline.raw;
    for (const hidden of [archiveSlug, privateReply, "sender_reply_to", "status"]) {
      expect(raw.includes(hidden), "Public JSON excludes " + hidden).toBe(false);
    }
    expect(baseline.body.newsletters).toEqual([defaultRow, paid]);
    expect(baseline.body.meta.pagination).toEqual(pagination(2, { limit: 100 }));

    await checkDirectoryFilters(origin + newslettersPath + "?key=" + key, "newsletters", saved.id);
    const defaults = await browse();
    expect(defaults.body.meta.pagination).toEqual(pagination(2));
    expect(defaults.body.newsletters).toEqual(baseline.body.newsletters);
    for (const limit of ["all", "101"]) {
      expect((await browse({ limit })).body).toEqual(baseline.body);
    }
    expect((await browse({ limit: "0", page: "0" })).body).toEqual(defaults.body);
    for (const [page, rows, next, prev] of [
      [1, [paid], 2, null],
      [2, [defaultRow], null, 1],
      [9, [], 10, 8],
    ] as const) {
      const { body } = await browse({ order: "name asc", page: String(page), limit: "1" });
      expect(body).toEqual({
        newsletters: rows,
        meta: { pagination: pagination(2, { page, limit: 1, pages: 2, next, prev }) },
      });
    }

    expect((await browse({ fields: " NAME , STATUS , sender_email " })).body.newsletters).toEqual([
      { name: blogTitle, sender_email: null },
      { name: dispatch.name, sender_email: senderEmail },
    ]);
    expect((await browse({ fields: "sender_reply_to" })).body.newsletters).toEqual([{}, {}]);
    expect((await browse({ "fields[]": "name,slug" })).body.newsletters).toEqual([{}, {}]);
    expect((await browse({ "fields[999]": "slug" })).body.newsletters).toEqual([
      { slug: defaultRow.slug },
      { slug: paid.slug },
    ]);
    // Ghost accepts the array encoding used by query string libraries.
    for (const options of [
      "fields[]=name&fields[]=slug&order[]=name+asc&limit[]=1&page[]=2",
      "fields[0]=name&fields[1]=slug&filter[]=slug:default-newsletter",
      "fields=name&fields=slug&filter=slug:default-newsletter",
    ]) {
      const response = await fetch(origin + newslettersPath + "?key=" + key + "&" + options);
      expect(response.status, options).toBe(200);
      expect((await response.json()).newsletters, options).toEqual([
        { name: blogTitle, slug: "default-newsletter" },
      ]);
    }
    for (const [options, context] of [
      ["fields=true", "Params must be a string or array"],
      ["fields=slug&fields=false", "Params must contain only strings"],
      ["fields[0]=slug&fields[0]=name", "Params must contain only strings"],
      ["fields[1000]=slug", "Params must be a string or array"],
    ]) {
      const response = await fetch(origin + newslettersPath + "?key=" + key + "&" + options);
      expect(response.status, options).toBe(400);
      expect((await response.json()).errors[0]).toMatchObject({
        type: "IncorrectUsageError",
        message: "Incorrect usage error, cannot list newsletters.",
        context,
      });
    }
    for (const filter of [
      "status:archived",
      "sender_reply_to:'missing@example.test'",
      "private.name:'unknown'",
    ]) {
      expect((await browse({ filter })).body).toEqual(defaults.body);
    }
    for (const order of ["sender_reply_to desc", "reply_to asc", "status desc", "false"]) {
      expect((await browse({ order })).body).toEqual(defaults.body);
    }
    const booleanOrder = await read({ order: "true" });
    expect(booleanOrder.status).toBe(500);
    expect((await booleanOrder.json()).errors[0]).toMatchObject({
      type: "InternalServerError",
      message: "Internal server error, cannot list newsletters.",
      context: "An unexpected error occurred, please try again.",
      code: "UNEXPECTED_ERROR",
    });
    for (const filter of [
      "visibility:paid+subscribe_on_signup:false",
      "newsletters.slug:aardvark-dispatch",
      "slug:aardvark-dispatch+sender_reply_to:'missing@example.test'",
    ]) {
      expect((await browse({ filter })).body).toEqual({
        newsletters: [paid],
        meta: { pagination: pagination(1) },
      });
    }
    const archived = await browse({ filter: "slug:" + archiveSlug });
    expect(archived.body.newsletters).toEqual([]);
    expect(archived.body.meta.pagination.total).toBe(0);

    for (const [name, value] of [
      ["limit", "1.2"],
      ["page", "-1"],
      ["order", "name!"],
    ]) {
      const response = await read({ [name]: value });
      expect(response.status, "Invalid " + name).toBe(422);
      expect((await response.json()).errors[0]).toMatchObject({
        type: "ValidationError",
        message: "Validation error, cannot list newsletters.",
        context: `Validation (matches) failed for ${name} undefined.${name}`,
      });
    }
    const invalidFilter = await read({ filter: "slug:" });
    expect(invalidFilter.status, "Malformed newsletter filter").toBe(400);
    expect((await invalidFilter.json()).errors[0]).toMatchObject({
      type: "BadRequestError",
      message: "Request not understood error, cannot list newsletters.",
      context: "Error parsing filter",
      code: "FILTER_SYNTAX",
    });
  } finally {
    try {
      await staff.dispose();
    } finally {
      await site.stop();
    }
  }
});
