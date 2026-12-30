import { isDeepStrictEqual } from "node:util";
import type { APIRequestContext, APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import {
  admin,
  followLink,
  identity,
  requestLink,
  signOut,
  withMemberPublication,
} from "../member-helpers";

const accountPath = "/members/api/member/";
const preferencesPath = accountPath + "newsletters/";
const membersPath = admin + "members/";
const newslettersPath = admin + "newsletters/";
const readerEmail = "reader@example.test";
const readerName = "Ferry Reader";
const dispatch = {
  name: "Dockside dispatches",
  description: "Notes from the docks",
  subscribe_on_signup: false,
};

interface Newsletter {
  id: string;
  uuid: string;
  name: string;
  description: string | null;
  sort_order: number;
  status: string;
}

interface Preferences {
  newsletters: Newsletter[];
  enable_comment_notifications: boolean;
  enable_updates_and_announcements: boolean | null;
}

type PreferenceUpdate = Omit<Preferences, "newsletters"> & { newsletters: { id: string }[] };

interface Profile extends Preferences {
  uuid: string;
  email: string;
  name: string;
  firstname: string;
  status: string;
  subscribed: boolean;
  paid: boolean;
  unsubscribe_url: string;
}

const defaults = {
  enable_comment_notifications: true,
  enable_updates_and_announcements: null,
};
const noEmail = {
  enable_comment_notifications: false,
  enable_updates_and_announcements: false,
  newsletters: [],
};

function accountNewsletter({ id, uuid, name, description, sort_order }: Newsletter) {
  return { id, uuid, name, description, sort_order };
}

function adminNewsletter({ id, name, description, status }: Newsletter) {
  return { id, name, description, status };
}

function notificationFlags({
  enable_comment_notifications,
  enable_updates_and_announcements,
}: Omit<Preferences, "newsletters">) {
  return { enable_comment_notifications, enable_updates_and_announcements };
}

function profileState({
  uuid,
  email,
  name,
  firstname,
  status,
  subscribed,
  paid,
  newsletters,
  ...profile
}: Profile) {
  return {
    uuid,
    email,
    name,
    firstname,
    status,
    subscribed,
    paid,
    newsletters,
    ...notificationFlags(profile),
  };
}

async function profile(response: APIResponse): Promise<Profile> {
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toMatch(/private|no-store/);
  return response.json();
}

async function denied(response: APIResponse, status: number, type: string, message?: string) {
  expect(response.status()).toBe(status);
  const { errors } = await response.json();
  expect(
    errors.map((error: { type: string; message: string }) => ({
      type: error.type,
      ...(message ? { message: error.message } : {}),
    })),
  ).toEqual([{ type, ...(message ? { message } : {}) }]);
}

async function join(page: Page, mailUrl: string, email: string, name: string, mailCount: number) {
  const integrity = await page.request.get("/members/api/integrity-token/");
  expect(integrity.status()).toBe(200);
  const response = await page.request.post("/members/api/send-magic-link/", {
    data: { email, name, emailType: "signup", integrityToken: await integrity.text() },
  });
  expect(response.status()).toBe(201);
  expect(await response.text()).toBe("{}");
  expect((await page.request.get(accountPath)).status()).toBe(204);
  await followLink(page, mailUrl, "signup", mailCount, email);
}

async function signInOwner(staff: APIRequestContext, password: string, ownerId: string) {
  const session = await staff.post(admin + "session/", {
    data: { username: fixture.email, password },
  });
  expect(session.status()).toBe(201);
  return async () => {
    const response = await staff.get(admin + "users/me/");
    expect(response.status()).toBe(200);
    const [user] = (await response.json()).users;
    assert(user.id === ownerId, "Owner identity changed");
    expect({ email: user.email, name: user.name }).toEqual({
      email: fixture.email,
      name: fixture.name,
    });
  };
}

async function addDispatch(staff: APIRequestContext) {
  const browse = await staff.get(newslettersPath);
  expect(browse.status()).toBe(200);
  const initialNewsletters: Newsletter[] = (await browse.json()).newsletters;
  expect(initialNewsletters).toHaveLength(1);
  const [defaultNewsletter] = initialNewsletters;
  const add = await staff.post(newslettersPath, { data: { newsletters: [dispatch] } });
  expect(add.status()).toBe(201);
  const [optionalNewsletter]: Newsletter[] = (await add.json()).newsletters;
  expect(optionalNewsletter).toMatchObject(dispatch);
  return [defaultNewsletter, optionalNewsletter];
}

async function assertAdminMember(
  staff: APIRequestContext,
  member: Profile,
  expected: Preferences,
  previousId?: string,
) {
  const listing = await staff.get(membersPath, { params: { filter: `email:'${member.email}'` } });
  expect(listing.status()).toBe(200);
  const { members, meta } = await listing.json();
  expect(meta.pagination.total).toBe(1);
  expect(members).toHaveLength(1);
  const [listed] = members;
  expect(typeof listed.id).toBe("string");
  if (previousId) assert(listed.id === previousId, "Admin member changed");
  const fetched = await staff.get(membersPath + listed.id + "/");
  expect(fetched.status()).toBe(200);
  const { members: detail } = await fetched.json();
  expect(detail).toHaveLength(1);
  for (const record of [listed, detail[0]]) {
    const { id, uuid, name, email, status, subscribed, newsletters } = record;
    assert(id === listed.id && uuid === member.uuid, "Admin reader identity changed");
    assert(
      isDeepStrictEqual(newsletters, expected.newsletters.map(adminNewsletter)),
      "Admin newsletter selection changed",
    );
    expect({
      name,
      email,
      status,
      subscribed,
      ...notificationFlags(record),
    }).toEqual({
      name: member.name,
      email: member.email,
      status: "free",
      subscribed: expected.newsletters.length > 0,
      ...notificationFlags(expected),
    });
  }
  return listed.id as string;
}

function unsubscribeParams(member: Profile, origin: string) {
  assert(typeof member.unsubscribe_url === "string", "Member unsubscribe URL is missing");
  assert(URL.canParse(member.unsubscribe_url), "Invalid member unsubscribe URL");
  const url = new URL(member.unsubscribe_url);
  assert(url.origin === origin && url.pathname === "/unsubscribe/", "Unexpected unsubscribe route");
  const key = url.searchParams.get("key");
  assert(key && url.searchParams.get("uuid") === member.uuid, "Unsubscribe parameters are missing");
  return { uuid: member.uuid, key };
}

async function signedPreferences(
  anonymous: APIRequestContext,
  params: Record<string, string>,
  data?: PreferenceUpdate | { newsletters: [null] },
) {
  try {
    return data
      ? await anonymous.put(preferencesPath, { params, data })
      : await anonymous.get(preferencesPath, { params });
  } catch {
    throw new Error("Signed newsletter preferences request failed");
  }
}

async function unsubscribe(
  anonymous: APIRequestContext,
  params: Record<string, string>,
  method: "GET" | "POST",
) {
  try {
    return await anonymous.fetch("/unsubscribe/", { method, params, maxRedirects: 0 });
  } catch {
    throw new Error("Newsletter unsubscribe link request failed");
  }
}

test("Reader profile, newsletter preferences and unsubscribe agree with Admin and preserve staff identity", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, password, owner }) => {
      const reader = await openViewer();
      const anonymous = await openViewer();
      await Promise.all([reader.goto("/"), page.goto("/")]);
      const staff = page.request;
      const member = reader.request;
      const staffIdentity = await signInOwner(staff, password, owner.id);

      // Upstream members/middleware.test.js checks both anonymous reads and profile writes.
      for (const client of [staff, anonymous.request]) {
        const read = await client.get(accountPath);
        expect(read.status()).toBe(204);
        expect(await read.text()).toBe("");
        await denied(
          await client.put(accountPath, { data: { name: "Denied" } }),
          401,
          "UnauthorizedError",
          "You must be signed in to do this.",
        );
      }
      const [defaultNewsletter, optionalNewsletter] = await addDispatch(staff);

      await join(reader, mailUrl, readerEmail, readerName, 1);
      const first = await profile(await member.get(accountPath));
      expect(profileState(first)).toEqual({
        uuid: expect.any(String),
        email: readerEmail,
        name: readerName,
        firstname: "Ferry",
        status: "free",
        // Ghost's account projection currently reports false even with a newsletter.
        subscribed: false,
        paid: false,
        newsletters: [accountNewsletter(defaultNewsletter)],
        ...defaults,
      });
      const initialPrefs = { newsletters: [defaultNewsletter], ...defaults };
      const readerId = await assertAdminMember(staff, first, initialPrefs);
      await denied(await member.get(membersPath + readerId + "/"), 403, "NoPermissionError");
      await denied(await member.get(membersPath), 403, "NoPermissionError");

      const name = "Harbor Reader";
      const rename = await profile(await member.put(accountPath, { data: { name } }));
      expect(profileState(rename)).toEqual({ ...profileState(first), name, firstname: "Harbor" });
      await assertAdminMember(staff, rename, initialPrefs, readerId);

      const invalid = await member.put(accountPath, {
        data: { name: "Rejected name", newsletters: [{ id: "000000000000000000000000" }] },
      });
      await denied(invalid, 422, "ValidationError", "Value in [newsletters.name] cannot be blank.");
      const malformed = await member.put(accountPath, {
        data: { name: "Invalid selection", newsletters: [null] },
      });
      expect(malformed.status(), "Malformed choices cannot unsubscribe the reader").toBe(500);
      expect(profileState(await profile(await member.get(accountPath)))).toEqual(
        profileState(rename),
      );
      await assertAdminMember(staff, rename, initialPrefs, readerId);

      const choice = { ...noEmail, newsletters: [optionalNewsletter] };
      const updated = await profile(
        await member.put(accountPath, {
          data: { ...notificationFlags(choice), newsletters: [{ id: optionalNewsletter.id }] },
        }),
      );
      const observed = profileState(updated);
      if (import.meta.env.MODE === "changed") observed.newsletters = rename.newsletters;
      expect(observed, "Selected newsletter replaces the default").toEqual({
        ...profileState(rename),
        ...notificationFlags(choice),
        newsletters: [accountNewsletter(optionalNewsletter)],
      });
      await assertAdminMember(staff, updated, choice, readerId);

      await signOut(reader);
      await denied(
        await member.put(accountPath, { data: { newsletters: [] } }),
        401,
        "UnauthorizedError",
      );
      await requestLink(reader, "signin", readerEmail);
      await followLink(reader, mailUrl, "signin", 2, readerEmail);
      expect(profileState(await profile(await member.get(accountPath)))).toEqual(
        profileState(updated),
      );

      const unsubscribed = await profile(await member.put(accountPath, { data: noEmail }));
      expect(profileState(unsubscribed)).toEqual({ ...profileState(updated), ...noEmail });
      await assertAdminMember(staff, unsubscribed, noEmail, readerId);
      await signOut(reader);
      await requestLink(reader, "signin", readerEmail);
      await followLink(reader, mailUrl, "signin", 3, readerEmail);
      expect(profileState(await profile(await member.get(accountPath)))).toEqual(
        profileState(unsubscribed),
      );

      // An email link can manage preferences without any reader or staff cookies.
      await profile(
        await member.put(accountPath, { data: { newsletters: [{ id: optionalNewsletter.id }] } }),
      );
      await signOut(reader);
      const params = unsubscribeParams(unsubscribed, origin);
      const signedRead = await profile(await signedPreferences(anonymous.request, params));
      const { email, newsletters, uuid, name: linkName, status } = signedRead;
      expect({
        email,
        newsletters,
        uuid,
        name: linkName,
        status,
        ...notificationFlags(signedRead),
      }).toEqual({
        email: readerEmail,
        newsletters: [accountNewsletter(optionalNewsletter)],
        uuid: first.uuid,
        name,
        status: "free",
        ...notificationFlags(choice),
      });
      const wrongKey = { ...params, key: "0".repeat(64) };
      const malformedLink = await signedPreferences(anonymous.request, params, {
        newsletters: [null],
      });
      expect(malformedLink.status(), "Malformed signed choices leave opt-ins unchanged").toBe(400);
      for (const preferences of [undefined, noEmail]) {
        await denied(
          await signedPreferences(anonymous.request, wrongKey, preferences),
          401,
          "UnauthorizedError",
          "Invalid key.",
        );
      }
      await assertAdminMember(staff, updated, choice, readerId);
      const both = {
        newsletters: [defaultNewsletter, optionalNewsletter],
        enable_comment_notifications: true,
        enable_updates_and_announcements: true,
      };
      const signedUpdate = await profile(
        await signedPreferences(anonymous.request, params, {
          ...notificationFlags(both),
          newsletters: both.newsletters.map(({ id }) => ({ id })),
        }),
      );
      expect({ newsletters: signedUpdate.newsletters, ...notificationFlags(signedUpdate) }).toEqual(
        {
          ...notificationFlags(both),
          newsletters: both.newsletters.map(accountNewsletter),
        },
      );
      await assertAdminMember(staff, unsubscribed, both, readerId);

      // Reuse the redirect and one-click assertions from upstream e2e-frontend/members.test.js.
      const redirect = await unsubscribe(anonymous.request, params, "GET");
      expect(redirect.status()).toBe(302);
      const location = new URL(redirect.headers().location, origin);
      expect([location.origin, location.pathname, location.searchParams.get("action")]).toEqual([
        origin,
        "/",
        "unsubscribe",
      ]);
      assert(
        location.searchParams.get("key") === params.key &&
          location.searchParams.get("uuid") === params.uuid,
        "Unsubscribe redirect lost its signed parameters",
      );
      for (const invalidParams of [{ uuid: params.uuid }, wrongKey]) {
        const refused = await unsubscribe(anonymous.request, invalidParams, "POST");
        expect(refused.status()).toBe(400);
        expect(await refused.text()).toBe("");
      }
      await assertAdminMember(staff, unsubscribed, both, readerId);

      const partial = await unsubscribe(
        anonymous.request,
        { ...params, newsletter: optionalNewsletter.uuid },
        "POST",
      );
      expect(partial.status()).toBe(201);
      expect(await partial.text()).toBe("");
      await assertAdminMember(
        staff,
        unsubscribed,
        { ...both, newsletters: [defaultNewsletter] },
        readerId,
      );
      const full = await unsubscribe(anonymous.request, params, "POST");
      expect(full.status()).toBe(201);
      expect(await full.text()).toBe("");
      const afterOneClick = { ...both, newsletters: [] };
      const signedResult = await profile(await signedPreferences(anonymous.request, params));
      expect({ newsletters: signedResult.newsletters, ...notificationFlags(signedResult) }).toEqual(
        afterOneClick,
      );
      await assertAdminMember(staff, unsubscribed, afterOneClick, readerId);
      expect((await anonymous.request.get(accountPath)).status()).toBe(204);

      const ownerMemberName = "Editor as reader";
      await join(page, mailUrl, fixture.email, ownerMemberName, 4);
      const staffMember = await profile(await staff.get(accountPath));
      expect(staffMember.uuid).not.toBe(owner.id);
      expect(staffMember.uuid).not.toBe(first.uuid);
      expect(staffMember.name).toBe(ownerMemberName);
      const staffMemberId = await assertAdminMember(staff, staffMember, initialPrefs);
      const staffChange = await profile(
        await staff.put(accountPath, {
          data: {
            ...noEmail,
            newsletters: [{ id: optionalNewsletter.id }],
            email: readerEmail,
            uuid: first.uuid,
          },
        }),
      );
      expect(profileState(staffChange)).toEqual({
        ...profileState(staffMember),
        newsletters: [accountNewsletter(optionalNewsletter)],
        ...notificationFlags(noEmail),
      });
      await staffIdentity();
      await signOut(page);
      await staffIdentity();
      await denied(
        await staff.put(accountPath, { data: { newsletters: [] } }),
        401,
        "UnauthorizedError",
      );
      await assertAdminMember(staff, staffChange, choice, staffMemberId);
      await assertAdminMember(staff, unsubscribed, afterOneClick, readerId);
    },
    { port: 2418 },
  );
});

// ghost/test/e2e-frontend/members.test.js checks the two notification POSTs.
// Read back both subscriptions and both flags through each public projection.
test("Signed one-click notification opt-outs keep both newsletters and the other category", async () => {
  await withMemberPublication(
    async ({ page, openViewer, origin, mailUrl, password, owner }) => {
      const reader = await openViewer();
      const guest = await openViewer();
      await Promise.all([page.goto("/"), reader.goto("/")]);
      const staff = page.request;
      const staffIdentity = await signInOwner(staff, password, owner.id);
      const newsletters = await addDispatch(staff);
      expect(newsletters.map(({ status }) => status)).toEqual(["active", "active"]);
      assert(newsletters[0].id !== newsletters[1].id, "Expected two distinct newsletters");
      await join(reader, mailUrl, readerEmail, readerName, 1);
      const member = await profile(await reader.request.get(accountPath));
      const params = unsubscribeParams(member, origin);
      const readerId = await assertAdminMember(staff, member, {
        ...defaults,
        newsletters: [newsletters[0]],
      });
      const enabled = {
        enable_comment_notifications: true,
        enable_updates_and_announcements: true,
      };
      const selected = newsletters.map(accountNewsletter);

      for (const [category, flag] of [
        ["comments", "enable_comment_notifications"],
        ["updatesandannouncements", "enable_updates_and_announcements"],
      ] as const) {
        const link = { ...params, [category]: "1" };
        const optedOut = { ...enabled, [flag]: false };
        async function observe(stage: string, expected: typeof enabled) {
          const signed = await profile(await signedPreferences(guest.request, params));
          const account = await profile(await reader.request.get(accountPath));
          for (const [viewer, result] of [
            ["signed", signed],
            ["reader", account],
          ] as const) {
            const label = `${category} ${stage} ${viewer}`;
            assert(result.uuid === member.uuid, label + " reader identity");
            expect([result.email, result.name, result.status], label).toEqual([
              readerEmail,
              readerName,
              "free",
            ]);
            const flags = notificationFlags(result);
            const lists = result.newsletters.slice();
            if (viewer === "signed" && stage === "first POST") {
              if (import.meta.env.MODE === "changed-notification") flags[flag] = true;
              if (import.meta.env.MODE === "changed-newsletter") lists.pop();
            }
            expect.soft(flags, label + " notification flags").toEqual(expected);
            expect
              .soft(isDeepStrictEqual(lists, selected), label + " retained newsletters")
              .toBe(true);
          }
          await assertAdminMember(staff, member, { ...expected, newsletters }, readerId);
          await staffIdentity();
          await identity(page, false);
          await identity(guest, false);
          for (const viewer of [reader, guest]) {
            expect((await viewer.request.get(admin + "users/me/")).status()).toBe(403);
          }
        }

        await profile(
          await signedPreferences(guest.request, params, {
            ...enabled,
            newsletters: newsletters.map(({ id }) => ({ id })),
          }),
        );
        await observe("restored", enabled);

        const redirect = await unsubscribe(guest.request, link, "GET");
        expect(redirect.status()).toBe(302);
        const location = redirect.headers().location;
        assert(URL.canParse(location), "Invalid unsubscribe redirect");
        const actual = new URL(location);
        const home = new URL("/", origin);
        home.search = new URLSearchParams({ ...link, action: "unsubscribe" }).toString();
        // Ignore query order and keep signed URLs out of assertion diagnostics.
        actual.searchParams.sort();
        home.searchParams.sort();
        assert(actual.href === home.href, category + " redirect must preserve the signed category");
        await observe("GET", enabled);

        const { key, ...unsigned } = link;
        const wrongKey = (key[0] === "0" ? "1" : "0") + key.slice(1);
        for (const invalid of [unsigned, { ...unsigned, key: wrongKey }]) {
          const refused = await unsubscribe(guest.request, invalid, "POST");
          expect(refused.status()).toBe(400);
          expect((await refused.body()).length).toBe(0);
          await observe("key" in invalid ? "incorrect key" : "missing key", enabled);
        }
        for (const stage of ["first POST", "repeat POST"]) {
          const response = await unsubscribe(guest.request, link, "POST");
          expect(response.status()).toBe(201);
          expect((await response.body()).length).toBe(0);
          await observe(stage, optedOut);
        }
      }
    },
    { port: 28372 },
  );
});
