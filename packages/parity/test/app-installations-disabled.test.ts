import { randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";
import { staffGhostPublication } from "../staff-ghost-target";
import { startMailCapture } from "../staff-mail";

const me = admin + "users/me/?include=roles";

async function identities(owner: APIRequestContext, guest: APIRequestContext) {
  const anonymous = await guest.get(me);
  expect(anonymous.status(), "Guest staff identity").toBe(403);
  const denied = await anonymous.json();
  expect(denied.errors?.[0]?.type).toBe("NoPermissionError");
  const active = await owner.get(me);
  expect(active.status(), "Signed-in staff identity").toBe(200);
  const { users } = await active.json();
  expect(users.length).toBe(1);
  const [user] = users;
  expect(user.status, "Active Owner account").toBe("active");
  expect(user.email === fixture.email && user.name === fixture.name, "Fixture Owner identity").toBe(
    true,
  );
  expect(user.roles.map(({ name }: { name: string }) => name)).toEqual(["Owner"]);
  return user.id as string;
}

async function installations(
  client: APIRequestContext,
  viewer: "Guest" | "Owner",
  password: string,
) {
  const response = await client.get(admin + "apps/installations/");
  const headers = response.headers();
  const raw = await response.text();
  const observation = {
    status: response.status(),
    cache: headers["cache-control"] ?? null,
    type: headers["content-type"] ?? null,
    redirect: !!headers.location,
    empty: raw.length === 0,
    html: /<!doctype|<html/i.test(raw),
    unsafe:
      raw.includes(password) ||
      raw.includes(fixture.email) ||
      /secret|password|api_key|access_token|authorization:|session=|\beyJ[\w-]+\.[\w-]+\.[\w-]+/i.test(
        raw,
      ),
  };
  const body = observation.type?.includes("application/json") ? JSON.parse(raw) : null;
  if (import.meta.env.MODE === "changed" && viewer === "Owner") observation.status = 200;
  if (import.meta.env.MODE === "changed-guest" && viewer === "Guest") observation.status = 200;
  expect.soft(observation.status, viewer + " list status").toBe(viewer === "Guest" ? 403 : 404);
  expect
    .soft(
      observation.redirect || observation.unsafe || observation.html,
      viewer + " unrelated response",
    )
    .toBe(false);
  // The Worker falls through after authentication. Strict mode requires the flag error.
  if (worker && viewer === "Owner" && import.meta.env.MODE !== "strict") {
    expect.soft(observation.cache, "Unhandled route cache").toBeNull();
    expect.soft(observation.type, "Unhandled route media").toBeNull();
    expect.soft(observation.empty, "Unhandled route body").toBe(true);
    return;
  }
  expect
    .soft(observation.cache ?? "", viewer + " private cache")
    .toMatch(/\bprivate\b.*\bno-store\b/);
  expect.soft(observation.type, viewer + " error media").toBe("application/json; charset=utf-8");
  expect.soft(observation.empty, viewer + " empty body").toBe(false);
  expect.soft(Object.keys(body ?? {}), viewer + " error envelope").toEqual(["errors"]);
  const error = body?.errors?.[0];
  expect
    .soft(Object.keys(error ?? {}).sort(), viewer + " error fields")
    .toEqual([
      "code",
      "context",
      "details",
      "ghostErrorCode",
      "help",
      "id",
      "message",
      "property",
      "type",
    ]);
  expect
    .soft(typeof error?.message === "string" && error.message.length > 0, viewer + " message")
    .toBe(true);
  expect
    .soft(error?.code === null && error.ghostErrorCode === null, viewer + " no error codes")
    .toBe(true);
  expect
    .soft(
      body?.errors?.map(({ type }: { type: string }) => type),
      viewer + " error type",
    )
    .toEqual([viewer === "Guest" ? "NoPermissionError" : "NotFoundError"]);
}

test("Admin installation list authenticates guests before checking the default apps flag", async () => {
  const mail = worker ? await startMailCapture() : undefined;
  try {
    const target = mail
      ? await (await import("../worker-target")).workerPublication({ STAFF_MAIL_URL: mail.url })
      : staffGhostPublication(28266);
    try {
      if ("start" in target) target.start();
      assert(new URL(target.origin).hostname === "127.0.0.1");
      const options = {
        baseURL: target.origin,
        extraHTTPHeaders: { Origin: target.origin },
        maxRedirects: 0,
      };
      const owner = await request.newContext(options);
      try {
        const guest = await request.newContext(options);
        try {
          const password = randomUUID();
          const { name, email, site } = fixture;
          expect(
            (
              await owner.post(admin + "authentication/setup/", {
                data: { setup: [{ name, email, blogTitle: site, password }] },
              })
            ).status(),
          ).toBe(201);
          expect(
            (
              await owner.post(admin + "session/", { data: { username: email, password } })
            ).status(),
          ).toBe(201);
          const id = await identities(owner, guest);
          expect(/^[a-f0-9]{24}$/.test(id)).toBe(true);
          await installations(guest, "Guest", password);
          await installations(owner, "Owner", password);
          expect((await identities(owner, guest)) === id, "Same Owner after the two reads").toBe(
            true,
          );
        } finally {
          await guest.dispose();
        }
      } finally {
        await owner.dispose();
      }
    } finally {
      await target.stop();
    }
  } finally {
    await mail?.stop();
  }
});
