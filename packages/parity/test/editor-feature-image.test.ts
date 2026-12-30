import type { APIResponse, Response } from "playwright";
import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { createResponsiveImage, responsiveImage } from "../responsive-fixture";

const mode = import.meta.env.MODE;
const uploadPath = admin + "images/upload/";

test("Owner draft feature selection and saved alt text in post and page editors", () =>
  checkDrafts(["pick", "seed"], 28479));

test("Choosing a feature preserves alt saved without an image on post and page drafts", () =>
  checkDrafts(["prefilled"], 28579));

async function checkDrafts(scenes: ("pick" | "seed" | "prefilled")[], port: number) {
  await withMemberPublication(
    async ({ page, password, origin, openViewer }) => {
      const staff = page.request;
      expect(
        (
          await staff.post(admin + "session/", { data: { username: fixture.email, password } })
        ).status(),
      ).toBe(201);
      const guest = await openViewer();
      const key =
        (await (await guest.request.get("/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1] ?? "";
      if (!key) throw new Error("Missing publication key");
      await page.setViewportSize({ width: 1280, height: 720 });
      const file = await createResponsiveImage(page, {
        ...responsiveImage,
        width: 720,
        height: 280,
      });
      const feature = page.getByTestId("editor-feature-image");
      const toggle = feature.getByRole("button", {
        name: "Toggle between editing alt text and caption",
        exact: true,
      });
      const altInput = feature.getByLabel("Alt text for feature image", { exact: true });
      const image = feature.locator('img[src*="/content/images/"]');
      const writes: string[] = [];
      page.on("request", (request) => {
        const path = new URL(request.url()).pathname;
        if (
          ["POST", "PUT", "PATCH", "DELETE"].includes(request.method()) &&
          (path === uploadPath || /^\/ghost\/api\/admin\/(posts|pages)\//.test(path))
        )
          writes.push(request.method() + " " + path);
      });

      async function uploaded(response: Response | APIResponse) {
        expect(response.status()).toBe(201);
        const src: string = (await response.json()).images[0].url;
        expect(new URL(src).origin).toBe(origin);
        expect(new URL(src).pathname).toMatch(/^\/content\/images\/\d{4}\/\d{2}\/[^/]+\.png$/);
        expect((await guest.request.get(src, { maxRedirects: 0 })).status()).toBe(200);
        return src;
      }

      for (const type of ["post", "page"] as const) {
        const kind = type + "s";
        const endpoint = admin + kind + "/";
        for (const scene of scenes) {
          const seeded = scene === "seed";
          const title = type + " " + scene;
          const body = "Harbor crossing for " + title + ".";
          const alt = title + ' "ferry" & shore';
          const initial: { feature_image: string | null; feature_image_alt: string | null } = seeded
            ? {
                feature_image: await uploaded(
                  await staff.post(uploadPath, { multipart: { file } }),
                ),
                feature_image_alt: alt,
              }
            : { feature_image: null, feature_image_alt: scene === "prefilled" ? alt : null };
          const fields = {
            title,
            lexical: content(body).lexical,
            ...(type === "page" && { show_title_and_feature_image: true }),
          };
          const created = await staff.post(endpoint, {
            data: { [kind]: [{ ...fields, ...initial }] },
          });
          expect(created.status()).toBe(201);
          const draft = (await created.json())[kind][0];
          // Ghost reorders Lexical keys on the first editor save.
          function draftFields<T extends { lexical: string }>(item: T) {
            return { ...item, lexical: JSON.parse(item.lexical) };
          }
          const stable = {
            ...draftFields(fields),
            id: draft.id,
            slug: type + "-" + scene,
            status: "draft",
          };
          expect(draftFields(draft)).toMatchObject({ ...stable, ...initial });
          const path = endpoint + draft.id + "/";
          const editor = "/ghost/#/editor/" + type + "/" + draft.id + "/";
          async function read(expected: typeof initial, revision: string) {
            const result = await staff.get(path);
            expect(result.status()).toBe(200);
            const record = (await result.json())[kind][0];
            const observed =
              seeded && mode === "changed-alt"
                ? { ...record, feature_image_alt: "Changed shore" }
                : record;
            expect(draftFields(observed), title + " Admin draft").toMatchObject({
              ...stable,
              ...expected,
              updated_at: revision,
            });
            const contentPath = "/ghost/api/content/" + kind + "/" + draft.id + "/";
            for (const url of ["/" + stable.slug + "/", contentPath]) {
              const denial = await guest.request.get(url, {
                params: url === contentPath ? { key } : {},
                maxRedirects: 0,
              });
              expect(denial.status(), url).toBe(404);
              const text = await denial.text();
              expect(text.includes(title)).toBe(false);
              expect(text.includes(body)).toBe(false);
            }
          }

          async function open() {
            if (page.url() === origin + editor) await page.reload();
            else await page.goto(editor);
            await page.getByTestId("editor-body").getByText(body, { exact: true }).waitFor();
            await page.waitForLoadState("networkidle");
            expect(page.url()).toBe(origin + editor);
            expect(await page.getByTestId("editor-title-input").inputValue()).toBe(title);
            expect(await page.getByTestId("editor-body").locator("img").count()).toBe(0);
            expect(writes).toEqual([]);
          }

          async function capture(step: string) {
            if (mode === "changed" || mode === "changed-alt") return;
            await page.evaluate(() => document.fonts.ready.then(() => true));
            await page.screenshot({
              path: `test-results/editor-feature-image/${worker ? "worker" : "ghost"}-${type}-${step}.png`,
              animations: "disabled",
            });
          }

          async function preview(src: string, value: string) {
            expect.soft(await toggle.isVisible(), title + " alt toggle").toBe(true);
            expect(await page.locator(`img[src="${src}"]`).count()).toBe(await image.count());
            if (await image.count()) {
              await image.evaluate((img: HTMLImageElement) => img.decode());
              expect(await image.getAttribute("src")).toBe(src);
              expect(await image.getAttribute("alt")).toBe(value);
            }
            expect.soft(await image.isVisible(), title + " image").toBe(true);
            if (await toggle.isVisible()) {
              await toggle.click();
              await altInput.waitFor();
              expect(await altInput.inputValue()).toBe(value);
            }
          }

          await read(initial, draft.updated_at);
          await open();
          if (seeded) {
            await preview(initial.feature_image!, alt);
            await capture(scene);
            expect(writes).toEqual([]);
            await read(initial, draft.updated_at);
            continue;
          }
          const action = feature.getByText("Add feature image", { exact: true });
          const input = feature
            .getByLabel("Add feature image", { exact: true })
            .and(feature.locator('input[type="file"]'));
          expect(await page.getByText("Add feature image", { exact: true }).count()).toBe(
            await action.count(),
          );
          expect(await page.getByLabel("Add feature image", { exact: true }).count()).toBe(
            await input.count(),
          );
          const visible = await action.isVisible();
          const available = (await input.count()) === 1 && (await input.isEnabled());
          await capture(scene === "prefilled" ? "prefilled-before" : scene);
          expect
            .soft(
              mode === "changed" && scene === "pick" ? !visible : visible,
              title + " visible feature action",
            )
            .toBe(true);
          expect.soft(available, title + " feature file input").toBe(true);
          expect(await image.count()).toBe(0);
          if (!visible || !available) {
            expect(writes).toEqual([]);
            await read(initial, draft.updated_at);
            continue;
          }

          function saving(value: string | null) {
            return page.waitForResponse(
              (response) =>
                new URL(response.url()).pathname === path &&
                response.request().method() === "PUT" &&
                (scene === "prefilled" ||
                  response.request().postDataJSON()[kind][0].feature_image_alt === value),
            );
          }
          async function saved(
            response: Response,
            expected: typeof initial,
            previous: string,
            step: "select" | "edit",
          ) {
            expect(response.status()).toBe(200);
            const item = (await response.json())[kind][0];
            expect(draftFields(item)).toMatchObject({
              ...stable,
              ...expected,
            });
            expect(response.request().postDataJSON()[kind][0]).toMatchObject({
              ...expected,
              updated_at: previous,
            });
            // Ghost can return the same revision second for two consecutive saves.
            expect(Date.parse(item.updated_at)).toBeGreaterThanOrEqual(Date.parse(previous));
            await read(expected, item.updated_at);
            const allowed = ["PUT " + path];
            if (step === "select") allowed.unshift("POST " + uploadPath);
            expect([...new Set(writes)]).toEqual(allowed);
            expect(writes.filter((write) => write === "POST " + uploadPath)).toHaveLength(
              step === "select" ? 1 : 0,
            );
            writes.length = 0;
            await open();
            await preview(expected.feature_image!, expected.feature_image_alt ?? "");
            expect(writes).toEqual([]);
            await read(expected, item.updated_at);
            return item.updated_at;
          }
          const [upload, first] = await Promise.all([
            page.waitForResponse(
              (r) => new URL(r.url()).pathname === uploadPath && r.request().method() === "POST",
            ),
            saving(initial.feature_image_alt),
            input.setInputFiles(file),
          ]);
          const src = await uploaded(upload);
          if (scene === "prefilled") await preview(src, alt);
          const revision = await saved(
            first,
            { feature_image: src, feature_image_alt: initial.feature_image_alt },
            draft.updated_at,
            "select",
          );
          if (scene === "prefilled") {
            await capture("prefilled-after");
            continue;
          }
          await capture("selected");
          const final = saving(alt);
          await altInput.fill(alt);
          await altInput.blur();
          await saved(
            await final,
            { feature_image: src, feature_image_alt: alt },
            revision,
            "edit",
          );
          await capture("edited");
        }
      }
    },
    { port },
  );
}
