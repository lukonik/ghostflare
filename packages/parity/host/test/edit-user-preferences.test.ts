import { expect, it } from "vitest";
import { currentUserResponse } from "../boot-fixture";
import { editUserPreferences, matchesEditUserPreferences } from "../edit-user-preferences";

// Direct checks of the editUserPreferences entry in clients/admin/test-utils/acceptance/boot.ts.
const path = "/users/2/?include=roles";

it.each([
  ["PUT", path, true],
  ["PUT", "/users/Ab_80/?include=roles&next=0", true],
  ["PUT", "/users/2/?include=rolesSuffix", true],
  ["PUT", "/users/me/?include=roles", true],
  ["POST", path, false],
  ["put", path, false],
  ["PUT", "/users/a-b/?include=roles", false],
  ["PUT", "/users/2/?next=0&include=roles", false],
  ["PUT", "/users/2/?include=profile", false],
  ["PUT", "/users/2?include=roles", false],
  ["PUT", "/ghost/api/admin" + path, false],
] as const)("checks the method and path prefix for %s %s", (method, apiPath, expected) => {
  let matched = matchesEditUserPreferences(method, apiPath);
  if (import.meta.env.MODE === "changed-preferences-prefix" && apiPath.endsWith("rolesSuffix")) {
    matched = false;
  }
  expect(matched).toBe(expected);
});

function requestFor(body: string) {
  return new Request("https://publication.example" + path, { method: "PUT", body });
}

const dark = {
  accessibility: JSON.stringify({ nightShift: "dark" }),
  tour: "[]",
  bio: null,
  comment_notifications: false,
  extra: { nested: ["café"] },
};
const light = {
  accessibility: JSON.stringify({ nightShift: "light" }),
  roles: [{ name: "Author" }],
};
const owner = currentUserResponse().users[0];

it.each([
  { name: "conflicting users", body: { users: [dark, light], ignored: true }, expected: dark },
  { name: "replacement roles", body: { users: [light] }, expected: light },
  { name: "missing users", body: {}, expected: {} },
  { name: "empty users", body: { users: [] }, expected: {} },
  { name: "null users", body: { users: null }, expected: {} },
  { name: "null first user", body: { users: [null, light] }, expected: {} },
  {
    name: "null preference",
    body: { users: [{ accessibility: null }] },
    expected: { accessibility: null },
  },
  { name: "empty roles", body: { users: [{ roles: [] }] }, expected: { roles: [] } },
])("overlays only the first user on a fresh owner for $name", async ({ body, expected }) => {
  const json = JSON.stringify(body, null, 2) + "\n";
  const request = requestFor(json);
  const response = { users: [{ ...owner, ...expected }] };
  const [first, sibling] = await Promise.all([
    editUserPreferences(request),
    editUserPreferences(request),
  ]);
  if (import.meta.env.MODE === "changed-preferences-accessibility" && expected === dark) {
    const copy = structuredClone(first);
    copy.users[0].accessibility = null;
    expect(copy).toStrictEqual(response);
  }
  expect(first).toStrictEqual(response);
  expect(first.users).not.toBe(sibling.users);
  const user = first.users[0];
  expect(user).not.toBe(sibling.users[0]);
  expect(user.roles).not.toBe(sibling.users[0].roles);
  if (user.roles.length) {
    user.roles[0].name = "Editor";
  }
  if ("extra" in user) {
    (user.extra as typeof dark.extra).nested.push("changed");
  }
  first.users.pop();
  expect(sibling).toStrictEqual(response);
  expect(await editUserPreferences(request)).toStrictEqual(response);
  expect(currentUserResponse()).toStrictEqual({ users: [owner] });

  expect(request.bodyUsed).toBe(false);
  expect(new Uint8Array(await request.arrayBuffer())).toStrictEqual(new TextEncoder().encode(json));
  await expect(editUserPreferences(request)).rejects.toBeInstanceOf(TypeError);
});

it("rejects malformed JSON while keeping the original body readable", async () => {
  const request = requestFor("{");
  await expect(editUserPreferences(request)).rejects.toBeInstanceOf(SyntaxError);
  expect(request.bodyUsed).toBe(false);
  expect(await request.text()).toBe("{");
});
