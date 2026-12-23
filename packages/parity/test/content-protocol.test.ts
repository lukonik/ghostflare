import { randomUUID } from "node:crypto";
import { request } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { activeOffer, seedActiveOffer } from "../offer-fixture";
import { disposableGhost } from "../target";

const api = "/ghost/api/content/";
const readerOrigin = "https://reader.example.test";
const publicCache = "public, max-age=0";
const redirectCache = "public, max-age=31536000";
const privateCache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const missingCache =
  "no-cache, max-age=0, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const missingId = "000000000000000000000001";

type Reader = (
  path: string,
  method?: string,
  headers?: Record<string, string>,
) => Promise<Response>;
type Entry = { id: string; slug: string };
type PublicationEntry = Entry & { authors: Entry[]; tags: Entry[] };
type Records = Record<string, Entry[]>;

function commonHeaders(response: Response, label: string) {
  expect(response.headers.get("access-control-allow-origin"), label).toBe("*");
  expect(response.headers.get("access-control-allow-credentials"), label).toBeNull();
  expect(response.headers.get("content-version"), label).toBe("v6.85");
}

function jsonHeaders(response: Response, label: string) {
  expect(response.headers.get("content-type"), label).toMatch(/^application\/json\b/);
  expect(response.headers.get("vary")?.toLowerCase().split(/,\s*/), label).toContain(
    "accept-encoding",
  );
}

async function preflight(read: Reader, path: string, requested = "accept-version, x-client") {
  const response = await read(path, "OPTIONS", {
    "Access-Control-Request-Method": "GET",
    "Access-Control-Request-Headers": requested,
  });
  expect(response.status, path).toBe(204);
  commonHeaders(response, path);
  expect(response.headers.get("access-control-allow-methods"), path).toBe(
    "GET,HEAD,PUT,PATCH,POST,DELETE",
  );
  const allowedHeaders = response.headers.get("access-control-allow-headers");
  const changed = import.meta.env.MODE === "changed" && path === "pages/";
  expect(changed ? "accept-version" : allowedHeaders, path + " requested headers").toBe(requested);
  expect(response.headers.get("access-control-max-age"), path).toBe("86400");
  const vary = response.headers.get("vary")?.toLowerCase().split(/,\s*/);
  expect(vary, path).toContain("access-control-request-headers");
  expect(response.headers.get("cache-control"), path).toBe(publicCache);
  expect(await response.text(), path).toBe("");
}

async function redirect(read: Reader, path: string, query: string, method: "GET" | "HEAD") {
  const label = method + " " + path + " without trailing slash";
  const response = await read(path + query, method);
  expect(response.status, label).toBe(301);
  commonHeaders(response, label);
  expect(response.headers.get("cache-control"), label).toBe(redirectCache);
  expect(
    response.headers.get("location") === api + path + "/" + query,
    label + " preserves the query",
  ).toBe(true);
  expect(await response.text(), label).toBe("");
}

async function rejected(
  read: Reader,
  path: string,
  query: string,
  method: "GET" | "HEAD" | "POST",
  status: number,
  error: { type: string; message: string; code: string | null; context?: string },
  options: { label?: string; headers?: Record<string, string> } = {},
) {
  const label = options.label ?? method + " " + path;
  const response = await read(path + query, method, options.headers);
  expect(response.status, label).toBe(status);
  commonHeaders(response, label);
  expect(response.headers.get("location"), label).toBeNull();
  expect(response.headers.get("cache-control"), label).toBe(
    status === 404 && method === "GET" && !options.headers?.Cookie ? missingCache : privateCache,
  );
  jsonHeaders(response, label);
  const body = await response.text();
  if (method === "HEAD") {
    expect(body, label).toBe("");
    return;
  }
  expect(JSON.parse(body), label).toEqual({
    errors: [
      {
        ...error,
        context: error.context ?? null,
        details: null,
        help: null,
        property: null,
        ghostErrorCode: null,
        id: expect.stringMatching(/^[\da-f-]+$/i),
      },
    ],
  });
}

const noKey = {
  type: "NoPermissionError",
  message: "Authorization failed",
  code: null,
  context:
    "Unable to determine the authenticated member or integration. Check the supplied Content API Key and ensure cookies are being passed through if member auth is failing.",
};
const invalidKey = {
  type: "UnauthorizedError",
  message: "Unknown Content API Key",
  code: "UNKNOWN_CONTENT_API_KEY",
};
const repeatedKey = {
  type: "BadRequestError",
  message: "Invalid Request",
  code: "INVALID_REQUEST",
};
const missingRoute = { type: "NotFoundError", message: "Resource not found", code: null };

function missingRecord(singular: string) {
  return {
    type: "NotFoundError",
    message: "Resource not found error, cannot read " + singular + ".",
    context: singular[0].toUpperCase() + singular.slice(1) + " not found.",
    code: null,
  };
}

function identifierError(singular: string, field: "id" | "slug") {
  const rule = field === "id" ? "matches" : "isSlug";
  return {
    type: "ValidationError",
    message: "Validation error, cannot read " + singular + ".",
    context: "Validation (" + rule + ") failed for " + field + " undefined." + field,
    code: null,
  };
}

async function conditionalRead(read: Reader, path: string, query: string) {
  const get = await read(path + query);
  expect(get.status, "Unconditional GET").toBe(200);
  const etag = get.headers.get("etag");
  assert(etag && /^(?:W\/)?"[^"]+"$/.test(etag), "JSON GET returns an ETag");
  const bodyLength = (await get.arrayBuffer()).byteLength;

  const head = await read(path + query, "HEAD");
  expect(head.status, "Unconditional HEAD").toBe(200);
  commonHeaders(head, "Unconditional HEAD");
  jsonHeaders(head, "Unconditional HEAD");
  expect(head.headers.get("cache-control")).toBe(publicCache);
  expect(head.headers.get("etag"), "HEAD returns the GET validator").toBe(etag);
  expect(head.headers.get("content-length"), "HEAD returns the GET representation size").toBe(
    String(bodyLength),
  );
  expect(await head.text()).toBe("");

  for (const method of ["GET", "HEAD"] as const) {
    // Setting Cache-Control explicitly prevents fetch from adding no-cache
    // when it sees If-None-Match.
    const response = await read(path + query, method, {
      "If-None-Match": etag,
      "Cache-Control": "max-age=0",
    });
    const label = method + " with a current validator";
    expect(response.status, label).toBe(304);
    commonHeaders(response, label);
    expect(response.headers.get("cache-control"), label).toBe(publicCache);
    expect(response.headers.get("etag"), label).toBe(etag);
    expect(response.headers.get("content-type"), label).toBeNull();
    expect(await response.text(), label).toBe("");
  }
  const revalidate = await read(path + query, "GET", {
    "If-None-Match": etag,
    "Cache-Control": "no-cache",
  });
  expect(revalidate.status, "GET with no-cache and a current validator").toBe(200);
  expect(revalidate.headers.get("etag")).toBe(etag);
  expect((await revalidate.arrayBuffer()).byteLength).toBe(bodyLength);
}

test("Content API supports cross-origin reads, preflights, redirects and typed errors", async () => {
  const site = worker
    ? await (await import("../worker-target")).workerPublication()
    : disposableGhost(2638);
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
    expect(
      (await staff.post(admin + "session/", { data: { username: email, password } })).status(),
      "Staff sign-in",
    ).toBe(201);

    const create = async (resource: "posts" | "pages", title: string, slug: string) => {
      const result = await checkedAdminJson<Record<typeof resource, PublicationEntry[]>>(
        "Publish fixture " + resource,
        201,
        () =>
          staff.post(admin + resource + "/?include=authors,tags", {
            data: {
              [resource]: [
                {
                  title,
                  slug,
                  status: "published",
                  tags: ["Ferry service"],
                  lexical: content(fixture.body).lexical,
                },
              ],
            },
          }),
      );
      return result[resource][0];
    };
    const post = await create("posts", fixture.title, fixture.slug);
    const page = await create("pages", "Harbor map", "harbor-map");
    assert(post.authors[0]?.id && post.tags[0]?.id, "Published fixture includes an author and tag");
    const key = (await (await fetch(origin + "/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");
    const query = "?" + new URLSearchParams({ key });
    const redirectQuery = "?" + new URLSearchParams({ key, fields: "id,slug" });
    const read: Reader = (path, method = "GET", headers = {}) =>
      fetch(origin + api + path, {
        method,
        redirect: "manual",
        headers: { Origin: readerOrigin, "Accept-Version": "v6.0", ...headers },
      }).catch(() => {
        throw new Error("Content API " + method + " failed");
      });

    const records: Partial<Record<string, Entry>> = {
      posts: post,
      pages: page,
      authors: post.authors[0],
      tags: post.tags[0],
    };
    for (const resource of [
      "pages",
      "authors",
      "tags",
      "settings",
      "tiers",
      "posts",
      "newsletters",
      "recommendations",
    ] as const) {
      const saved = records[resource];
      const paths = saved
        ? [resource, resource + "/" + saved.id, resource + "/slug/" + saved.slug]
        : [resource];
      if (["posts", "authors", "tags"].includes(resource)) paths.push("search-index/" + resource);
      for (const path of paths) {
        await preflight(read, path + "/");
        for (const method of ["GET", "HEAD"] as const) {
          const label = method + " " + path;
          const response = await read(path + "/" + query, method);
          expect(response.status, label).toBe(200);
          commonHeaders(response, label);
          jsonHeaders(response, label);
          expect(response.headers.get("cache-control"), label).toBe(publicCache);
          if (method === "HEAD") {
            expect(await response.text(), label).toBe("");
          } else if (saved) {
            const rows = ((await response.json()) as Records)[resource];
            expect(rows, label).toContainEqual(
              expect.objectContaining({ id: saved.id, slug: saved.slug }),
            );
            if (path.startsWith(resource + "/")) expect(rows, label).toHaveLength(1);
          } else {
            expect(await response.json(), label).toHaveProperty(resource);
          }
          await redirect(read, path, redirectQuery, method);
        }
        if (
          path.startsWith("search-index/") ||
          path === "newsletters" ||
          path === "recommendations"
        ) {
          await conditionalRead(read, path + "/", query);
          await rejected(read, path + "/", "", "GET", 403, noKey);
          await rejected(read, path + "/", "?key=" + missingId, "HEAD", 401, invalidKey);
        }
      }
    }

    for (const [path, resource, saved] of [
      ["Pages/", "pages", page],
      ["POSTS/SLUG/" + post.slug + "/", "posts", post],
    ] as const) {
      const response = await read(path + query);
      expect(response.status, path).toBe(200);
      commonHeaders(response, path);
      expect(((await response.json()) as Records)[resource], path).toContainEqual(
        expect.objectContaining({ id: saved.id, slug: saved.slug }),
      );
    }

    await conditionalRead(read, "pages/slug/" + page.slug + "/", query);

    const unknownKey = "?key=" + missingId;
    await rejected(read, "pages", "", "GET", 403, noKey, { label: "Slashless page without a key" });
    await rejected(read, "authors/", "?key=", "GET", 403, noKey, { label: "Empty author key" });
    await rejected(read, "tags/", unknownKey, "GET", 401, invalidKey, { label: "Unknown tag key" });
    await rejected(read, "settings/", query + "&key=" + key, "GET", 400, repeatedKey, {
      label: "Repeated settings key",
    });
    await rejected(read, "pages/", "?key=false", "GET", 403, noKey, {
      label: "A false key is treated as absent",
    });
    for (const [suffix, label] of [
      ["?key%5B%5D=unknown", "Unindexed array key"],
      ["?key%5B0%5D=unknown", "Indexed array key"],
      [query + "&key%5B%5D=unknown", "Mixed scalar and array key"],
    ]) {
      await rejected(read, "pages/", suffix, "GET", 400, repeatedKey, { label });
    }
    await rejected(read, "tiers", unknownKey, "HEAD", 401, invalidKey, {
      label: "Slashless HEAD with unknown key",
    });
    await rejected(read, "pages/", unknownKey, "GET", 401, invalidKey, {
      label: "Check the Content API key before rejecting a malformed member token",
      headers: { Authorization: "GhostMembers invalid" },
    });
    await rejected(
      read,
      "pages/",
      query,
      "GET",
      401,
      {
        type: "UnauthorizedError",
        message: "You are not authorised to make this request.",
        code: "invalid_token",
      },
      {
        label: "An integration key cannot make a malformed member token valid",
        headers: { Authorization: "GhostMembers invalid" },
      },
    );

    for (const [resource, singular] of [
      ["posts", "post"],
      ["pages", "page"],
    ] as const) {
      await rejected(read, resource + "/bad/", query + "&formats=bad", "GET", 422, {
        type: "ValidationError",
        message: "Validation error, cannot read " + singular + ".",
        context: "Validation (AllowedValues) failed for formats",
        code: null,
      });
    }

    for (const [resource, singular] of [
      ["posts", "post"],
      ["pages", "page"],
      ["authors", "author"],
      ["tags", "tag"],
    ] as const) {
      for (const match of [missingId, "slug/absent-record"]) {
        for (const method of ["GET", "HEAD"] as const) {
          await rejected(
            read,
            resource + "/" + match + "/",
            query,
            method,
            404,
            missingRecord(singular),
          );
        }
      }
      for (const [match, field] of [
        ["bad", "id"],
        ["slug/Bad", "slug"],
      ] as const) {
        for (const method of ["GET", "HEAD"] as const) {
          await rejected(
            read,
            resource + "/" + match + "/",
            query,
            method,
            422,
            identifierError(singular, field),
          );
        }
      }
    }
    await rejected(read, "pages/" + missingId + "/", query, "GET", 404, missingRecord("page"), {
      label: "Cookie-bearing 404 uses private cache policy",
      headers: { Cookie: "fixture=reader" },
    });

    for (const method of ["GET", "HEAD"] as const) {
      await rejected(read, "offers/" + missingId + "/", query, method, 404, missingRecord("offer"));
      await rejected(read, "offers/bad/", query, method, 422, identifierError("offer", "id"));
    }

    const unknown = "not-a-content-resource/";
    await preflight(read, unknown);
    await rejected(read, unknown, "", "GET", 404, missingRoute);
    await rejected(read, "pages/", query, "POST", 404, missingRoute);

    const offer = "offers/" + missingId;
    await preflight(read, offer + "/");
    await rejected(read, offer + "/", "", "GET", 403, noKey);
    await redirect(read, offer, query, "GET");

    await seedActiveOffer(site);
    const active = "offers/" + activeOffer.id;
    await preflight(read, active + "/", "content-type, accept-version");
    for (const method of ["GET", "HEAD"] as const) {
      await redirect(read, active, redirectQuery, method);
      await rejected(read, active, "", method, 403, noKey);
      await rejected(read, active + "/", unknownKey, method, 401, invalidKey);
      await rejected(read, active + "/", query + "&key=" + key, method, 400, repeatedKey);
    }
    await conditionalRead(read, active + "/", query);
  } finally {
    try {
      await staff.dispose();
    } finally {
      await site.stop();
    }
  }
});
