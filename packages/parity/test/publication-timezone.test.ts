import type { APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const settings = admin + "settings/";
const zone = "Pacific/Auckland";

async function observe(response: APIResponse) {
  try {
    // Project only the two synthetic fields before reporting any differences.
    const body = await response.json();
    const rows: { key: string; value: unknown }[] = body?.settings ?? [];
    const values = (key: string) => rows.filter((row) => row.key === key).map((row) => row.value);
    return { status: response.status(), timezone: values("timezone"), title: values("title") };
  } finally {
    await response.dispose();
  }
}

// #264: run the strict Worker diagnostic with PARITY_WORKER=1 and --mode timezone.
test.skipIf(worker && import.meta.env.MODE !== "timezone")(
  "Owner saves a non-UTC publication timezone and reads it in a new session",
  async () => {
    await withMemberPublication(
      async ({ page, password, openViewer, mailUrl }) => {
        const login = admin + "session/";
        const data = { username: fixture.email, password };
        const owner = page.request;
        expect((await owner.post(login, { data })).status()).toBe(201);
        const initial = await observe(await owner.get(settings));
        const save = await owner.put(settings, {
          data: { settings: [{ key: "timezone", value: zone }] },
        });
        const invalidate = save.headers()["x-cache-invalidate"];
        const saved = await observe(save);
        // A clean browser context triggers staff device verification on both sites.
        const fresh = (await openViewer()).request;
        expect((await fresh.post(login, { data })).status()).toBe(403);
        const mail: { to: string; subject: string }[] = await (await fetch(mailUrl)).json();
        const token = mail
          .find(
            ({ to, subject }) =>
              to === fixture.email && subject.includes("sign in verification code"),
          )
          ?.subject.match(/^(\d{6}) /)?.[1];
        assert(token, "Missing verification code in the disposable Owner mailbox");
        expect((await fresh.put(login + "verify/", { data: { token } })).status()).toBe(200);
        const reopened = await observe(await fresh.get(settings));

        if (import.meta.env.MODE === "changed") saved.timezone = ["Etc/UTC"];
        const expected = { status: 200, timezone: [zone], title: [fixture.site] };
        expect.soft({ initial, saved, reopened }).toEqual({
          initial: { ...expected, timezone: ["Etc/UTC"] },
          saved: expected,
          reopened: expected,
        });
        expect(invalidate).toBe("/*");
      },
      { port: 28564 },
    );
  },
);
