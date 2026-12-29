import { expect, it } from "vitest";
import { staffBuilders } from "../staff-fixture";
const now = "2026-01-02T03:04:05.000Z";
function controlled() {
  let id = 0;
  let index = 0;
  const values = {
    now: () => new Date(now),
    hex: () => String(++id).padStart(16, "0"),
    suffix: (length: number) => ["AbC123", "Def456", "Ghi789", "Jkl012"][index++].slice(0, length),
    fullName: () => "A. -- Reed",
    sentence: () => "A line.",
    productAdjective: () => "Blue",
    email: () => "A@Example.Test",
    productName: () => "Paper",
  };
  return staffBuilders(values);
}

// Admin settings/general/staff.test-helpers.ts:26,35,46.
it("builds separate author roles, a staff profile and a 24-hour invite", () => {
  expect(controlled().staffRole()).toStrictEqual({
    id: "695735a50000000000000001",
    name: "Author",
    description: "Authors",
    created_at: now,
    updated_at: now,
  });
  expect(controlled().staffUser()).toStrictEqual({
    id: "695735a50000000000000001",
    name: "A. -- Reed",
    slug: "a-reed",
    email: "a@example.test",
    profile_image: null,
    cover_image: null,
    bio: null,
    website: null,
    location: null,
    facebook: null,
    twitter: null,
    accessibility: null,
    status: "active",
    meta_title: null,
    meta_description: null,
    tour: null,
    last_seen: now,
    comment_notifications: true,
    free_member_signup_notification: true,
    paid_subscription_started_notification: true,
    paid_subscription_canceled_notification: false,
    mention_notifications: true,
    recommendation_notifications: true,
    milestone_notifications: true,
    donation_notifications: true,
    gift_subscription_notifications: true,
    created_at: now,
    updated_at: now,
    url: "http://localhost:2368/author/a-reed/",
    roles: [
      {
        id: "695735a50000000000000002",
        name: "Author",
        description: "Authors",
        created_at: now,
        updated_at: now,
      },
    ],
    threads: null,
    bluesky: null,
    linkedin: null,
    instagram: null,
    youtube: null,
    tiktok: null,
    mastodon: null,
  });
  const invite = controlled().staffInvite();
  const observed = { ...invite };
  if (import.meta.env.MODE === "changed-invite-expiry") observed.expires /= 1000;
  expect(invite.expires).toBe(1767409445000);
  expect(observed).toStrictEqual({
    id: "695735a50000000000000001",
    role_id: "695735a50000000000000002",
    status: "sent",
    email: "a@example.test",
    expires: 1767409445000,
    created_at: now,
    updated_at: now,
  });
});

it("generates roles before replacing them and preserves supplied references", () => {
  const { staffRole, staffUser, staffInvite } = controlled();
  const roles = [staffRole({ name: "Editor" })];
  const user = staffUser({ name: "Other", slug: "other", roles });
  expect(user.roles).toBe(roles);
  expect(user.url).toBe("http://localhost:2368/author/a-reed/");
  expect(staffInvite({ role_id: roles[0].id }).role_id).toBe(roles[0].id);
  expect(staffRole().id).toBe("695735a50000000000000006");
});

it("isolates default roles and preserves batch order", () => {
  const { staffUser, staffInvite, staffRole } = controlled();
  const [first, second] = staffUser.many(2, (i) => ({ name: String(i) }));
  expect([first.name, second.name]).toEqual(["0", "1"]);
  first.roles[0].name = "Editor";
  first.roles.push(staffRole());
  expect(second.roles).toStrictEqual([
    {
      id: "695735a50000000000000004",
      name: "Author",
      description: "Authors",
      created_at: now,
      updated_at: now,
    },
  ]);
  expect(staffUser().roles).toStrictEqual([
    {
      id: "695735a50000000000000007",
      name: "Author",
      description: "Authors",
      created_at: now,
      updated_at: now,
    },
  ]);
  expect(
    staffInvite
      .many([{ email: "b@example.test" }, { email: "a@example.test" }])
      .map((row) => row.email),
  ).toEqual(["b@example.test", "a@example.test"]);
  expect(staffRole.many(0)).toEqual([]);
  expect(staffInvite.many([])).toEqual([]);
});

// Admin whats-new/whats-new.acceptance.test.tsx:35,82.
it("returns raw changelog fields with a string flag", () => {
  const { changelogEntry } = controlled();
  expect(changelogEntry()).toStrictEqual({
    slug: "blue-paper-abc123",
    title: "Blue Paper",
    custom_excerpt: "A line.",
    url: "https://ghost.org/changelog/blue-paper-abc123/",
    published_at: now,
    featured: "false",
  });
  const [entry, next] = changelogEntry.many([
    { title: "Another", featured: "true", custom_excerpt: null },
    {},
  ]);
  expect(entry).toStrictEqual({
    title: "Another",
    slug: "blue-paper-def456",
    url: "https://ghost.org/changelog/blue-paper-def456/",
    published_at: now,
    custom_excerpt: null,
    featured: "true",
  });
  expect(next.slug).toBe("blue-paper-ghi789");
});
