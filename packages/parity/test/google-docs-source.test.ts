import type { APIRequestContext, APIResponse } from "playwright";
import { expect, test } from "vitest";
import type { AdminPost } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
// koenig/kg-html-to-lexical/test/sources/google-docs.test.ts: googleHtml + "can convert bold".
const encoded = "Harbor &amp; ferry";
const text = "Harbor & ferry";
const docs = `<b style="font-weight: normal" id="docs-internal-guid-7898193f-7fff-3086-7f10-dc328c4061a8"><p dir="ltr" style="line-height: 1.38; margin-top: 0pt; margin-bottom: 0pt"><span style="font-size: 11pt; font-family: Arial, sans-serif; color: #000000; background-color: transparent; font-weight: 700; font-style: normal; font-variant: normal; text-decoration: none; vertical-align: baseline; white-space: pre; white-space: pre-wrap;">${encoded}</span></p></b>`;
const plain = "Original ferry schedule.";
const paragraph = "<p>" + plain + "</p>";
const formats = "lexical,html";

function documentBody(record: AdminPost, rich: boolean) {
  const block = { direction: null, format: "", indent: 0, version: 1 };
  const leaf = {
    type: "extended-text",
    detail: 0,
    format: rich ? 1 : 0,
    mode: "normal",
    style: "",
    text: rich ? text : plain,
    version: 1,
  };
  const root = JSON.parse(record.lexical ?? "null").root;
  // Alter only copied observations, never the HTML sent to the publication.
  if (rich && mode === "changed-entity") root.children[0].children[0].text = encoded;
  if (rich && mode === "changed-bold") root.children[0].children[0].format = 0;
  expect(root, "Imported text and format").toEqual({
    ...block,
    type: "root",
    children: [{ ...block, type: "paragraph", children: [leaf] }],
  });
  expect(record.html).toBe(rich ? "<p><strong>" + encoded + "</strong></p>" : paragraph);
}

test("Admin HTML imports preserve the bold phrase and decode an entity once in drafts", async () => {
  await withMemberPublication(
    async ({ page, openViewer, password }) => {
      const owner = page.request;
      expect(
        (
          await owner.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const guest = await openViewer();
      const key =
        (await (await guest.request.get("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1] ?? "";
      if (!key) throw new Error("Missing publication key");
      for (const type of ["post", "page"] as const) {
        const kind = type + "s";
        const collection = admin + kind + "/";
        async function list() {
          const response = await owner.get(collection, { params: { limit: "all" } });
          expect(response.status()).toBe(200);
          const data = await response.json();
          const ids: string[] = data[kind].map((item: AdminPost) => item.id);
          expect(ids.length).toBe(data.meta.pagination.total);
          return ids.sort();
        }
        async function read(id: string): Promise<AdminPost> {
          const response = await owner.get(collection + id + "/", { params: { formats } });
          expect(response.status()).toBe(200);
          return (await response.json())[kind][0];
        }
        async function reopen(record: AdminPost, rich: boolean) {
          const { id, slug, title, updated_at, lexical, html } = record;
          expect(record.status).toBe("draft");
          documentBody(record, rich);
          // Hash-only transitions can retain the previous editor. Reopen from a new document.
          await page.goto("about:blank");
          await page.goto("/ghost/#/editor/" + type + "/" + id + "/");
          const body = page.getByTestId("editor-body");
          await body.getByText(rich ? text : plain, { exact: true }).waitFor();
          expect(await page.getByTestId("editor-title-input").inputValue()).toBe(title);
          expect(await body.locator("p strong").allTextContents()).toEqual(rich ? [text] : []);
          if (mode === "test") {
            await page.evaluate(() => document.fonts.ready.then(() => true));
            await page.screenshot({
              path: `test-results/google-docs-source/${worker ? "worker" : "ghost"}-${record.slug}-${rich ? "imported" : "plain"}.png`,
              animations: "disabled",
            });
          }
          const fresh = await read(id);
          expect(fresh).toMatchObject({
            id,
            slug,
            title,
            status: "draft",
            updated_at,
            lexical,
            html,
          });
          documentBody(fresh, rich);
          const content = "/ghost/api/content/" + kind + "/" + id + "/";
          for (const url of ["/" + slug + "/", content]) {
            const denied = await guest.request.get(url, {
              params: url === content ? { key } : {},
              maxRedirects: 0,
            });
            expect(denied.status(), url).toBe(404);
            const raw = await denied.text();
            expect(
              raw.includes(title) ||
                raw.includes(plain) ||
                raw.includes(encoded) ||
                raw.includes(text),
            ).toBe(false);
          }
        }
        function write(client: APIRequestContext, title: string, html: string, prior?: AdminPost) {
          const params = { source: "html", formats };
          if (prior)
            return client.put(collection + prior.id + "/", {
              params,
              data: { [kind]: [{ updated_at: prior.updated_at, html }] },
            });
          return client.post(collection, {
            params,
            data: { [kind]: [{ title, status: "draft", html }] },
          });
        }
        async function accepted(
          response: APIResponse,
          title: string,
          prior?: AdminPost,
        ): Promise<AdminPost> {
          expect(response.status()).toBe(prior ? 200 : 201);
          const result = await response.json();
          expect(result.errors).toBeUndefined();
          expect(result[kind]).toHaveLength(1);
          const [record] = result[kind];
          expect(record).toMatchObject({
            title,
            status: "draft",
            ...(prior && { id: prior.id, slug: prior.slug }),
          });
          return record;
        }

        const title = "Ferry notice " + type;
        const before = await list();
        const initial = await accepted(await write(owner, title, paragraph), title);
        await reopen(initial, false);
        const ids = [...before, initial.id].sort();
        expect(await list()).toEqual(ids);

        for (const prior of [undefined, await read(initial.id)]) {
          const label = type + (prior ? " PUT" : " POST");
          const name = prior ? title : "Imported " + type;
          const denied = await write(guest.request, name, docs, prior);
          expect(denied.status(), label + " guest").toBe(403);
          expect((await denied.json()).errors[0].type).toBe("NoPermissionError");
          expect(await list()).toEqual(ids);
          if (prior) expect(await read(prior.id)).toEqual(prior);

          const response = await write(owner, name, docs, prior);
          const status = response.status();
          const success = prior ? 200 : 201;
          // Worker only accepts plain paragraphs today. --mode strict requires the Ghost response.
          expect.soft(status, label + " import").toBe(worker && mode !== "strict" ? 422 : success);
          if (status === 422) {
            const result = await response.json();
            const error = result.errors[0];
            expect(result[kind]).toBeUndefined();
            expect(
              mode === "changed-refusal" ? "ChangedError" : error.type,
              label + " refusal",
            ).toBe("ValidationError");
            expect(await list()).toEqual(ids);
            if (prior) {
              const preserved = await read(prior.id);
              const observed =
                mode === "changed-preservation"
                  ? { ...preserved, html: "<p>Changed crossing.</p>" }
                  : preserved;
              expect(observed, label + " preserved draft").toEqual(prior);
              await reopen(preserved, false);
            }
            continue;
          }
          const record = await accepted(response, name, prior);
          if (!prior) ids.push(record.id);
          expect(await list()).toEqual(ids.sort());
          await reopen(record, true);
        }
      }
    },
    { port: 28481 },
  );
});
