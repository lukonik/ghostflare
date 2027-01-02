import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import { json, settings, signInReader, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, identity, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const missing = worker && mode !== "strict";
const content = "<p>The morning ferry is running.</p>";
const defaults = {
  announcement_content: null,
  announcement_visibility: "[]",
  announcement_background: "dark",
};
type Setting = { key: string; value: string | null };

async function configuration(response: APIResponse) {
  expect(response.status()).toBe(200);
  const rows: Setting[] = (await response.json()).settings;
  const selected = rows.filter(({ key }) => Object.hasOwn(defaults, key));
  expect(selected).toHaveLength(3);
  return Object.fromEntries(selected.map(({ key, value }) => [key, value]));
}

async function check(response: APIResponse, label: string, visible: boolean) {
  const shown = { announcement: [{ announcement: content, announcement_background: "light" }] };
  const hidden = { announcement: [{}] };
  const observed = {
    status: response.status(),
    body: response.status() === 200 ? await response.json() : await response.text(),
  };
  if (mode === "changed-response" && label === "paid_members granted guest 1") {
    observed.body = shown;
  }
  // The missing Worker route cannot demonstrate that a notice was hidden.
  expect
    .soft(observed, label + " announcement response")
    .toEqual(missing ? { status: 404, body: "" } : { status: 200, body: visible ? shown : hidden });
  if (response.status() === 200) {
    const cache = response
      .headers()
      ["cache-control"]?.split(",")
      .map((part) => part.trim());
    expect(cache, label).toEqual(expect.arrayContaining(["private", "no-store"]));
    expect(cache).not.toContain("public");
  }
}

test("Only the selected announcement audience sees the notice across a complimentary tier change", async () => {
  await withMemberPublication(
    async ({ page, password, openViewer, mailUrl }) => {
      await staffLogin(page, fixture.email, password);
      const owner = page.request;
      const read = async () => configuration(await owner.get(settings));
      const save = async (values: Record<keyof typeof defaults, string | null>) => {
        const data = { settings: Object.entries(values).map(([key, value]) => ({ key, value })) };
        expect(await configuration(await owner.put(settings, { data }))).toEqual(values);
      };
      expect(await read()).toEqual(defaults);
      const guest = await openViewer();
      const free = await openViewer();
      const reader = await openViewer();
      expect(new Set([guest, free, reader, page].map((viewer) => viewer.context())).size).toBe(4);
      const email = "ferry@example.test";
      const freeEmail = "harbor@example.test";
      const freeId = await signInReader(free, page, mailUrl, freeEmail, "Harbor", 1);
      const id = await signInReader(reader, page, mailUrl, email, "Ferry", 2);
      expect(id !== freeId).toBe(true);
      const freeUuid = await identity(free, true, freeEmail);
      const uuid = await identity(reader, true, email);
      expect(uuid !== freeUuid).toBe(true);
      const tier = { name: "Crossing", currency: "usd", monthly_price: 800, yearly_price: 8000 };
      const created = await owner.post(admin + "tiers/", { data: { tiers: [tier] } });
      const [pass] = (await json(created, 201, "Create a tier")).tiers;
      async function grant(active: boolean) {
        const saved = await owner.put(admin + "members/" + id + "/", {
          data: { members: [{ id, email, tiers: active ? [{ id: pass.id }] : [] }] },
        });
        expect((await json(saved, 200, "Change complimentary access")).members[0].comped).toBe(
          active,
        );
      }

      async function views(stage: string, comped: boolean, audience: string, body: string | null) {
        await identity(guest, false);
        expect((await identity(free, true, freeEmail)) === freeUuid).toBe(true);
        const account = await json(
          await reader.request.get("/members/api/member/"),
          200,
          "Tier recipient",
        );
        expect(account.uuid === uuid && account.email === email).toBe(true);
        expect(account).toMatchObject({ paid: comped, status: comped ? "comped" : "free" });
        const viewers = [
          ["guest", guest, "visitors"],
          ["reader", reader, comped ? "paid_members" : "free_members"],
          ["free", free, "free_members"],
        ] as const;
        let index = 0;
        for (const [name, viewer, group] of [...viewers, viewers[0], viewers[2], viewers[1]]) {
          const response = await viewer.request.get("/members/api/announcement/", {
            maxRedirects: 0,
          });
          await check(response, stage + " " + name + " " + ++index, !!body && audience === group);
        }
      }

      await grant(true);
      try {
        await views("default", true, "", null);
        for (const comped of [true, false]) {
          if (!comped) {
            await grant(false);
            await views("unchanged paid_members revoked", false, "paid_members", content);
          }
          const phase = comped ? "granted" : "revoked";
          for (const [label, audience, body] of [
            ["visitors", "visitors", content],
            ["free_members", "free_members", content],
            ["empty", "", content],
            ["cleared", "visitors", null],
            ["paid_members", "paid_members", content],
          ] as const) {
            const stage = label + " " + phase;
            const values = {
              announcement_content: body,
              announcement_background: "light",
              announcement_visibility: JSON.stringify(audience ? [audience] : []),
            };
            await save(values);
            const observed = await read();
            if (mode === "changed-audience" && stage === "paid_members granted") {
              observed.announcement_visibility = '["free_members"]';
            }
            expect.soft(observed, stage + " saved audience").toEqual(values);
            await views(stage, comped, audience, body);
          }
        }
      } finally {
        await save(defaults);
        expect(await read()).toEqual(defaults);
      }
    },
    { port: 28590, secondReader: true, complimentaryTiers: true },
  );
});
