import { randomUUID } from "node:crypto";
import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { singlePostFixture } from "../publication";
import {
  admin,
  followLink,
  identity,
  requestLink,
  withMemberPublication,
  worker,
  type MemberFixture,
} from "../member-helpers";

const settings = admin + "settings/";
const initial = {
  title: fixture.site,
  timezone: "Etc/UTC",
  description: "Thoughts, stories and ideas.",
  navigation: [
    { label: "Home", url: "/" },
    { label: "About", url: "/about/" },
  ],
  secondary_navigation: [{ label: "Sign up", url: "#/portal/" }],
};

function write(api: APIRequestContext, patch: Record<string, unknown>) {
  return api.put(settings, {
    data: { settings: Object.entries(patch).map(([key, value]) => ({ key, value })) },
  });
}

async function read(response: APIResponse, group?: string) {
  expect(response.status()).toBe(200);
  const { settings: rows, meta } = await response.json();
  expect(meta).toEqual(group ? { filters: { group } } : {});
  const selected = rows.filter((row: { key: string }) => Object.hasOwn(initial, row.key));
  const zones = selected.filter((row: { key: string }) => row.key === "timezone");
  expect(zones).toHaveLength(group === "general" ? 0 : 1);
  return Object.fromEntries(
    selected.map(({ key, value }: { key: string; value: string | null }) => {
      if (!key.endsWith("navigation")) return [key, value];
      assert(typeof value === "string", "Admin menus are JSON strings");
      return [key, JSON.parse(value)];
    }),
  );
}

async function invalid(response: APIResponse, context: string, property: string | null = null) {
  expect(response.status()).toBe(422);
  expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
  const { errors } = await response.json();
  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatchObject({
    code: null,
    type: "ValidationError",
    message: "Validation error, cannot edit setting.",
    context,
    property,
  });
}

test("Settings check current staff privileges, validate each menu and refresh warm public reads", async () => {
  async function compare({ origin, page, openViewer, mailUrl, password }: MemberFixture) {
    const owner = page.request;
    const staff = await openViewer();
    const other = staff.request;
    const reader = await openViewer();
    const login = admin + "session/";
    expect(
      (await owner.post(login, { data: { username: fixture.email, password } })).status(),
    ).toBe(201);
    expect(await read(await owner.get(settings + "?group=site"), "site")).toEqual(initial);
    expect(await read(await owner.get(settings + "?group=general"), "general")).toEqual({});
    const groups = "private,site";
    expect(await read(await owner.get(settings + "?group=" + groups), groups)).toEqual(initial);
    const refused = {
      title: "Rejected",
      navigation: [],
      secondary_navigation: [],
      timezone: "UTC",
    };
    expect((await reader.request.get(settings)).status()).toBe(403);
    const guestDenial = await write(reader.request, refused);
    expect(guestDenial.status()).toBe(403);
    expect(guestDenial.headers()["x-cache-invalidate"]).toBeUndefined();
    const member = await openViewer();
    await member.goto("/");
    await requestLink(member, "signup");
    await followLink(member, mailUrl, "signup", 1);
    await identity(member, true);
    const memberDenial = await write(member.request, refused);
    expect(memberDenial.status()).toBe(403);
    expect(memberDenial.headers()["x-cache-invalidate"]).toBeUndefined();

    expect(await read(await owner.get(settings))).toEqual(initial);

    // The same staff cookie must lose write access after a role change.
    const { roles }: { roles: { name: string; id: string }[] } = await (
      await owner.get(admin + "roles/")
    ).json();
    function role(name: string) {
      const entry = roles.find((r) => r.name === name);
      assert(entry, "Missing role " + name);
      return entry.id;
    }
    const email = "manager@example.test";
    const invite = await owner.post(admin + "invites/", {
      data: { invites: [{ email, role_id: role("Administrator") }] },
    });
    expect(invite.status()).toBe(201);
    const mail: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
    const href = mail.find((message) => message.to === email)?.invitationLink;
    assert(href && new URL(href).origin === origin, "Local invitation required");
    const token = decodeURIComponent(new URL(href).pathname.split("/")[3]);
    const secret = randomUUID();
    const accept = await other.post(admin + "authentication/invitation/", {
      data: { invitation: [{ token, email, password: secret, name: "Harbor Manager" }] },
    });
    expect(accept.status()).toBe(200);
    expect(
      (await other.post(login, { data: { username: email, password: secret } })).status(),
    ).toBe(201);
    const { id } = (await (await other.get(admin + "users/me/")).json()).users[0];

    // The seeded "Coming soon" article quotes the original site title in
    // its own text, including in related cards. Compare one identical article.
    await singlePostFixture(owner, origin);
    const article = await owner.post(admin + "posts/", {
      data: { posts: [{ title: fixture.title, status: "published" }] },
    });
    expect(article.status()).toBe(201);
    const path = "/" + fixture.slug + "/";
    const home = await reader.request.get("/");
    const key = (await home.text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Missing public key");
    const apiPath = "/ghost/api/content/settings/?key=" + key;
    const missing = await reader.request.get("/ghost/api/content/settings/");
    expect(missing.status()).toBe(403);
    expect((await missing.json()).errors[0].type).toBe("NoPermissionError");
    const unknown = await reader.request.get("/ghost/api/content/settings/?key=wrong");
    expect(unknown.status()).toBe(401);
    expect((await unknown.json()).errors[0].code).toBe("UNKNOWN_CONTENT_API_KEY");

    const changed = {
      title: "Harbor Dispatch",
      timezone: "US/Eastern",
      description: "Boats & bridges",
      navigation: [
        { label: "This week's <ferry>", url: path },
        { label: "Maps", url: "https://example.test/map?a=1&b=2" },
      ],
      secondary_navigation: [
        { label: "Contact", url: "mailto:hello@example.test" },
        { label: "Café", url: "/café/" },
        { label: "Join", url: "#/portal/" },
      ],
    };
    async function publicReads(expected: typeof changed) {
      const { title, description, navigation, secondary_navigation } = expected;
      for (const surface of ["/", path, apiPath]) {
        for (const warm of [false, true]) {
          const response = await reader.request.get(surface);
          expect(response.status()).toBe(200);
          if (worker && warm) expect(response.headers()["x-ghostflare-cache"]).toBe("HIT");
          if (surface === apiPath) {
            expect((await response.json()).settings).toMatchObject({
              title,
              description,
              navigation,
              secondary_navigation,
              url: origin + "/",
            });
          } else {
            const html = await response.text();
            expect(html.includes(expected.title), "Publication title in Source").toBe(true);
            if (expected === changed) {
              expect(html.includes(fixture.site), "Old title absent after edit").toBe(false);
              expect(html.includes("<ferry>"), "Label is plain text").toBe(false);
            }
          }
        }
      }
    }
    await publicReads(initial);
    const update = await write(other, {
      ...changed,
      secondary_navigation: JSON.stringify(changed.secondary_navigation),
    });
    expect(update.headers()["x-cache-invalidate"]).toBe("/*");
    expect(await read(update)).toEqual(changed);
    expect(await read(await owner.get(settings))).toEqual(changed);
    expect((await (await owner.get(admin + "site/")).json()).site).toMatchObject({
      title: changed.title,
      description: changed.description,
      url: origin + "/",
    });
    await publicReads(changed);
    await reader.goto(path);
    expect(await reader.locator(".gh-navigation-menu .nav-current a").innerText()).toBe(
      changed.navigation[0].label,
    );
    expect(await reader.locator(".gh-navigation-menu a").last().getAttribute("href")).toBe(
      changed.navigation[1].url,
    );
    expect(
      await reader
        .locator(".gh-footer-menu a")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    ).toEqual(["mailto:hello@example.test", origin + "/caf%C3%A9/", "#/portal/"]);

    for (const name of ["Editor", "Super Editor", "Author", "Contributor"]) {
      const assign = await owner.put(admin + "users/" + id + "/", {
        data: { users: [{ roles: [{ id: role(name) }] }] },
      });
      expect(assign.status(), "Assign " + name).toBe(200);
      expect(await read(await other.get(settings))).toEqual(changed);
      for (const patch of [refused, { timezone: "Pacific/NoSuch" }]) {
        const denial = await write(other, patch);
        expect(
          import.meta.env.MODE === "changed" ? 200 : denial.status(),
          name + " cannot edit settings",
        ).toBe(403);
        const { errors } = await denial.json();
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({
          type: "NoPermissionError",
          message: "Permission error, cannot edit setting.",
          context: "You do not have permission to edit settings",
        });
        expect(denial.headers()["x-cache-invalidate"]).toBeUndefined();
      }
      expect(await read(await owner.get(settings))).toEqual(changed);
    }
    if (worker) {
      await staff.goto("/ghost/#/settings/navigation/edit");
      await staff.getByText("Access denied", { exact: true }).waitFor();
      expect(await staff.getByTestId("navigation-modal").count()).toBe(0);
    }
    // Input errors reject the entire request. Later per-model errors do not.
    await invalid(
      await write(owner, { title: "Discarded", navigation: "{}" }),
      "Value in navigation should be an array.",
      "value",
    );
    for (const item of [
      { label: " ", url: "/" },
      { label: "Blank", url: "not a URL" },
      { label: "A", url: "/", visibility: "unknown" },
      { label: "A", url: "/", icon: "http://intranet/icon.svg" },
    ]) {
      await invalid(
        await write(owner, { title: "Discarded", secondary_navigation: [item] }),
        "Please enter a valid navigation item",
        "secondary_navigation",
      );
    }
    await invalid(
      await write(owner, { title: "T".repeat(151) }),
      "ValidationError: Value in [settings.title] exceeds maximum length of 150 characters.",
    );
    expect(await read(await owner.get(settings))).toEqual(changed);
    await publicReads(changed);
    const badZone = "ValidationError: Validation (isTimezone) failed for timezone";
    const empty = "\nValidationError: Validation (isEmpty) failed for timezone";
    for (const timezone of [
      "Pacific/NoSuch",
      "Factory",
      " UTC ",
      "+05:00",
      "",
      null,
      42,
      false,
      {},
      [],
    ]) {
      await invalid(
        await write(owner, { timezone }),
        badZone + (timezone === "" || timezone === null ? empty : ""),
      );
      expect(await read(await owner.get(settings))).toEqual(changed);
    }
    for (const timezone of ["america/new_york", "America_New_York", "UTC", undefined]) {
      const saved = await write(owner, { timezone });
      expect(saved.headers()["x-cache-invalidate"]).toBe("/*");
      const expected = { ...changed, timezone: timezone ?? "UTC" };
      expect(await read(saved)).toEqual(expected);
      expect(await read(await owner.get(settings + "?group=site"), "site")).toEqual(expected);
    }
    const partial = { ...changed, title: "Coastal notes", timezone: "UTC" };
    await invalid(
      await write(owner, { title: partial.title, timezone: "Pacific/NoSuch" }),
      badZone,
    );
    await expect.poll(async () => read(await owner.get(settings))).toEqual(partial);
    const title = "Another title";
    await invalid(
      await write(owner, { title, description: "D".repeat(201) }),
      "ValidationError: Value in [settings.description] exceeds maximum length of 200 characters.",
    );
    await expect.poll(async () => read(await owner.get(settings))).toEqual({ ...partial, title });
    await publicReads({ ...partial, title });
    const cleared = { description: "", navigation: [], secondary_navigation: [] };
    expect(await read(await write(owner, cleared))).toEqual({
      ...cleared,
      timezone: "UTC",
      title,
      description: null,
    });
    await reader.goto("/");
    expect(
      await reader
        .locator(".gh-navigation-menu a, .gh-footer-menu a, meta[name=description]")
        .count(),
    ).toBe(0);
  }
  await withMemberPublication(compare, { port: 28566 });
});
