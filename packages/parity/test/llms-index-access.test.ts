import { randomUUID } from "node:crypto";
import { request, type APIRequestContext, type APIResponse } from "playwright";
import { expect, test } from "vitest";
import { json, settings, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { buildLexicalParagraph } from "../host/lexical";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";

const mode = import.meta.env.MODE;
const missing = worker && mode !== "strict";
const paths = ["/llms.txt", "/.well-known/llms.txt"];
const article = "/" + fixture.slug + "/";
const manual = { maxRedirects: 0 } as const;
const discovery = {
  link: '</llms.txt>; rel="llms-txt", </llms-full.txt>; rel="llms-full-txt"',
  index: "/llms.txt",
};
const hidden = { link: null, index: null };
const privateCache =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";
const refusal = {
  status: 404,
  type: "text/html; charset=utf-8",
  cache: "private, no-store",
  location: null,
  ...hidden,
};

async function guest(origin: string) {
  const api = await request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  return { api, [Symbol.asyncDispose]: () => api.dispose() };
}

function metadata(response: APIResponse, origin: string) {
  const headers = response.headers();
  return {
    status: response.status(),
    type: headers["content-type"] ?? null,
    cache: headers["cache-control"] ?? null,
    location: headers.location?.replace(origin, "<origin>") ?? null,
    link: headers.link ?? null,
    index: headers["x-llms-txt"] ?? null,
  };
}

// Pinned llms/handler.js redirects disabled public sites but defers private ones
// to private-blogging. Keep a granted guest separate from the anonymous reader.
test("Index access follows discovery and site privacy changes on both paths", async () => {
  await withMemberPublication(
    async ({ page, origin, password }) => {
      const staff = page.request;
      await staffLogin(page, fixture.email, password);
      await singlePostFixture(staff, origin);
      const published = await staff.post(admin + "posts/", {
        data: {
          posts: [
            {
              title: fixture.title,
              slug: fixture.slug,
              status: "published",
              visibility: "public",
              lexical: buildLexicalParagraph(fixture.body),
            },
          ],
        },
      });
      expect((await json(published, 201, "Publish public article")).posts[0]).toMatchObject({
        slug: fixture.slug,
        status: "published",
        visibility: "public",
      });
      async function checkSettings(
        enabled: boolean,
        privateSite: boolean,
        patch?: Record<string, boolean | string>,
      ) {
        async function check(response: APIResponse, label: string) {
          const rows = (await json(response, 200, label)).settings;
          const values = Object.fromEntries(
            rows.map(({ key, value }: { key: string; value: unknown }) => [key, value]),
          );
          expect(values.is_private, label).toBe(privateSite);
          expect.soft(values.llms_enabled, label).toBe(missing ? undefined : enabled);
        }
        if (patch) {
          const data = { settings: Object.entries(patch).map(([key, value]) => ({ key, value })) };
          await check(await staff.put(settings, { data }), "Owner write " + Object.keys(patch)[0]);
        }
        await check(
          await staff.get(settings),
          "Read discovery and privacy " + [enabled, privateSite].join("/"),
        );
      }
      await using anonymous = await guest(origin);
      await using granted = await guest(origin);
      async function checkArticle(api: APIRequestContext) {
        const response = await api.get(article, manual);
        expect(response.status()).toBe(200);
        expect((await response.text()).includes(fixture.body)).toBe(true);
      }
      async function publicIndex(path: string) {
        const response = await anonymous.api.get(path, manual);
        const body = (await response.text()).replaceAll(origin, "<origin>");
        expect.soft(metadata(response, origin), "public " + path).toEqual(
          missing
            ? refusal
            : {
                status: 200,
                type: "text/plain; charset=utf-8",
                cache: "public, max-age=3600",
                location: null,
                ...discovery,
              },
        );
        if (missing) expect(body.includes(fixture.body) || body.includes(fixture.slug)).toBe(false);
        const entry = body.split("\n").filter((line) => line.includes(fixture.title));
        expect
          .soft(entry, "public entry " + path)
          .toEqual(
            missing ? [] : [`- [${fixture.title}](<origin>/${fixture.slug}.md) - ${fixture.body}`],
          );
        return body;
      }
      const originals = new Map<string, string>();
      async function warm() {
        await checkArticle(anonymous.api);
        for (const path of paths) {
          const body = await publicIndex(path);
          if (!originals.has(path)) originals.set(path, body);
          expect(body === originals.get(path), "same public index " + path).toBe(true);
        }
      }
      const code = randomUUID();
      async function restricted(
        api: APIRequestContext,
        phase: "disabled" | "anonymous" | "granted",
      ) {
        for (const path of paths) {
          for (let pass = 0; pass < 2; pass++) {
            const response = await api.get(path, manual);
            const body = await response.text();
            const label = phase + " " + path + " read " + (pass + 1);
            for (const token of [fixture.title, fixture.slug, fixture.body, "## Posts", code])
              expect(body.includes(token), label).toBe(false);
            const observed = metadata(response, origin);
            const changed =
              path === paths[0] &&
              pass === 0 &&
              ((phase === "disabled" && mode === "changed-disabled") ||
                (phase === "anonymous" && mode === "changed-private"));
            const compared = changed ? { ...observed, status: 200 } : observed;
            const redirect = {
              status: 302,
              type: "text/plain; charset=utf-8",
              cache: null,
              ...hidden,
            };
            if (phase === "disabled") {
              expect
                .soft(compared, label)
                .toEqual(missing ? refusal : { ...redirect, location: "/" });
            } else if (phase === "anonymous") {
              expect.soft(compared, label).toEqual({
                ...redirect,
                location: "/private/?r=" + encodeURIComponent(path),
                ...(missing && { type: null, cache: privateCache }),
              });
            } else {
              expect.soft(compared, label).toEqual({
                ...refusal,
                type: missing ? refusal.type : "text/plain; charset=utf-8",
                cache: privateCache,
              });
            }
          }
        }
      }
      await checkSettings(true, false);
      await warm();
      await checkSettings(false, false, { llms_enabled: false });
      await checkArticle(anonymous.api);
      await restricted(anonymous.api, "disabled");
      await checkSettings(true, false, { llms_enabled: true });
      await warm();
      await checkSettings(true, true, { is_private: true, password: code });
      expect((await anonymous.api.get(article, manual)).status()).toBe(302);
      await restricted(anonymous.api, "anonymous");
      const grant = await granted.api.post("/private/?r=" + encodeURIComponent(article), {
        ...manual,
        form: { password: code },
      });
      expect(grant.status()).toBe(302);
      expect(new URL(grant.headers().location, origin).href).toBe(origin + article);
      await checkArticle(granted.api);
      await restricted(granted.api, "granted");
      expect((await anonymous.api.get(article, manual)).status()).toBe(302);
      await checkSettings(true, false, { is_private: false });
      await warm();
    },
    { port: 28672 },
  );
});
