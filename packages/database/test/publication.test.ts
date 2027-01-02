import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, test } from "vitest";
import { publicRevision } from "../src";
import {
  adminPublicationSettings,
  defaultPostAccess,
  privateSiteSettings,
  publication,
  publicationSettings,
  siteTitle,
  updatePublicationSettings,
} from "../src/staff";
import { databaseRuntime, migrate, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;

const initial = {
  default_content_visibility: "public",
  default_content_visibility_tiers: "[]",
  members_signup_access: "all",
  members_support_address: "noreply",
  portal_name: true,
  editor_default_email_recipients: "visibility",
  comments_enabled: "all",
  web_analytics: true,
  title: "Harbor notes",
  description: "Thoughts, stories and ideas.",
  navigation: [
    { label: "Home", url: "/" },
    { label: "About", url: "/about/" },
  ],
  secondary_navigation: [{ label: "Sign up", url: "#/portal/" }],
};
const adminInitial = {
  ...initial,
  announcement_content: null,
  announcement_visibility: "[]",
  announcement_background: "dark",
  timezone: "Etc/UTC",
  locale: "en",
  editor_default_email_recipients_filter: "all",
};

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migrate(db, "0001_posts.sql");
  await migrate(db, "0002_staff.sql");
  await migrate(db, "0003_members.sql");
  await migrate(db, "0005_public_cache.sql");
  await migrate(db, "0006_staff_invites.sql");
  await db
    .prepare(`INSERT INTO staff_user
    (id, name, email, created_at, updated_at, status, role) VALUES
    ('owner', 'Owner', 'owner@example.test', 1, 1, 'active', 'Owner'),
    ('admin', 'Admin', 'admin@example.test', 1, 1, 'active', 'Administrator')`)
    .run();
  await db.prepare("INSERT INTO publication (id, title) VALUES (1, ?)").bind(initial.title).run();
  await migrate(db, "0007_publication_settings.sql");
  await migrate(db, "0008_pages.sql");
  await migrate(db, "0015_member_preferences.sql");
  await migrate(db, "0020_comments.sql");
  const before = await publicRevision(db);
  await migrate(db, "0021_analytics.sql");
  expect(await publicRevision(db)).not.toBe(before);
  await migrate(db, "0025_private_site.sql");
  const beforePolicy = await publicRevision(db);
  await migrate(db, "0029_members_signup_access.sql");
  expect(await publicRevision(db)).not.toBe(beforePolicy);
  await migrate(db, "0030_default_content_visibility.sql");
  const beforePortal = await publicRevision(db);
  await migrate(db, "0031_portal_and_email_settings.sql");
  expect(await publicRevision(db)).not.toBe(beforePortal);
  const beforeSupport = await publicRevision(db);
  await migrate(db, "0034_members_support_address.sql");
  expect(await publicRevision(db)).not.toBe(beforeSupport);
  const beforeZone = await publicRevision(db);
  await migrate(db, "0035_publication_timezone.sql");
  expect(await publicRevision(db)).toBe(beforeZone);
  await migrate(db, "0036_publication_locale.sql");
  await migrate(db, "0037_staff_comment_notifications.sql");
  await migrate(db, "0038_announcement_settings.sql");
  await migrate(db, "0039_staff_recommendation_notifications.sql");
  expect(await publicRevision(db)).toBe(beforeZone);
});

afterEach(async () => runtime.dispose());

test("an upgraded publication and a new owner setup use the same defaults", async () => {
  expect(await publicationSettings(db)).toEqual(initial);
  expect(await adminPublicationSettings(db)).toEqual(adminInitial);
  const upgraded = await privateSiteSettings(db);
  expect(upgraded).toEqual({
    is_private: false,
    password: "",
    public_hash: expect.stringMatching(/^[a-f0-9]{30}$/),
  });
  await db.prepare("DELETE FROM publication").run();
  expect(await siteTitle(db)).toBe("Ghost");
  expect(await publicationSettings(db)).toEqual({ ...initial, title: "Ghost" });
  expect(await adminPublicationSettings(db)).toEqual({ ...adminInitial, title: "Ghost" });
  expect(await updatePublicationSettings(db, "owner", { title: "Early" })).toBeNull();
  await drizzle(db).insert(publication).values({ id: 1, title: initial.title });
  expect(await publicationSettings(db)).toEqual(initial);
  expect(await adminPublicationSettings(db)).toEqual(adminInitial);
  const fresh = await privateSiteSettings(db);
  expect(fresh).toEqual({ ...upgraded, public_hash: expect.stringMatching(/^[a-f0-9]{30}$/) });
  expect(fresh.public_hash).not.toBe(upgraded.public_hash);
});

test("timezone edits preserve the public projection and independent updates", async () => {
  const before = await publicRevision(db);
  const timezone = "US/Eastern";
  const saved = await updatePublicationSettings(db, "admin", { timezone });
  expect(saved).toEqual({ ...adminInitial, timezone });
  expect(await publicRevision(db)).not.toBe(before);
  expect(await publicationSettings(db)).toEqual(initial);

  const title = "Coastal notes";
  await Promise.all([
    updatePublicationSettings(db, "owner", { timezone: "america/new_york" }),
    updatePublicationSettings(db, "admin", { title }),
  ]);
  expect(await adminPublicationSettings(db)).toEqual({
    ...adminInitial,
    title,
    timezone: "america/new_york",
  });
  expect(await publicationSettings(db)).toEqual({ ...initial, title });
});

test("Admin locale survives independent edits without entering the public projection", async () => {
  const before = await publicRevision(db);
  const locale = "de";
  expect(await updatePublicationSettings(db, "admin", { locale })).toEqual({
    ...adminInitial,
    locale,
  });
  expect(await publicRevision(db)).not.toBe(before);
  expect(await publicationSettings(db)).toEqual(initial);

  const timezone = "Pacific/Auckland";
  await Promise.all([
    updatePublicationSettings(db, "owner", { locale: "de-DE" }),
    updatePublicationSettings(db, "admin", { timezone }),
  ]);
  expect(await adminPublicationSettings(db)).toEqual({
    ...adminInitial,
    timezone,
    locale: "de-DE",
  });
  await updatePublicationSettings(db, "owner", { locale: "en" });
  expect(await adminPublicationSettings(db)).toEqual({ ...adminInitial, timezone });
  expect(await publicationSettings(db)).toEqual(initial);
});

test("a failed locale save preserves the previous large value, title and revision", async () => {
  const locale = "⛴️".repeat(65535);
  await updatePublicationSettings(db, "owner", { locale });
  const before = await publicRevision(db);
  await expect(
    updatePublicationSettings(db, "owner", { locale: "", title: "Discarded" }),
  ).rejects.toThrow();
  expect(await adminPublicationSettings(db)).toEqual({ ...adminInitial, locale });
  expect(await publicRevision(db)).toBe(before);
});

test("support address changes refresh public settings and survive unrelated edits", async () => {
  const address = { members_support_address: "Help+comments@example.test" };
  const before = await publicRevision(db);
  expect(await updatePublicationSettings(db, "owner", address)).toEqual({
    ...adminInitial,
    ...address,
  });
  expect(await publicRevision(db)).not.toBe(before);
  expect(await publicationSettings(db)).toEqual({ ...initial, ...address });
  const policy = { comments_enabled: "paid" as const };
  await updatePublicationSettings(db, "admin", policy);
  expect(await adminPublicationSettings(db)).toEqual({ ...adminInitial, ...address, ...policy });
  expect(await publicationSettings(db)).toEqual({ ...initial, ...address, ...policy });
  const custom = await publicRevision(db);
  await updatePublicationSettings(db, "admin", { members_support_address: "noreply" });
  expect(await publicRevision(db)).not.toBe(custom);
  expect(await publicationSettings(db)).toEqual({ ...initial, ...policy });
});

test("signup edits preserve the Portal option and recipient settings without publishing the filter", async () => {
  const portal = { portal_name: false };
  const selection = {
    editor_default_email_recipients: "filter" as const,
    editor_default_email_recipients_filter: "label:internal",
  };
  const before = await publicRevision(db);
  await Promise.all([
    updatePublicationSettings(db, "admin", portal),
    updatePublicationSettings(db, "owner", selection),
  ]);
  expect(await publicRevision(db)).not.toBe(before);
  for (const policy of ["none", "all"] as const) {
    const access = { members_signup_access: policy };
    const saved = await updatePublicationSettings(db, "owner", access);
    expect(saved).toEqual({ ...adminInitial, ...portal, ...selection, ...access });
    expect(await adminPublicationSettings(db)).toEqual(saved);
    expect(await publicationSettings(db)).toEqual({
      ...initial,
      ...portal,
      ...access,
      editor_default_email_recipients: "filter",
    });
  }
  const off = {
    editor_default_email_recipients: "disabled" as const,
    editor_default_email_recipients_filter: null,
  };
  expect(await updatePublicationSettings(db, "owner", off)).toEqual({
    ...adminInitial,
    ...portal,
    ...off,
  });
  await updatePublicationSettings(db, "owner", { editor_default_email_recipients: "visibility" });
  expect(await adminPublicationSettings(db)).toEqual({
    ...adminInitial,
    ...portal,
    editor_default_email_recipients_filter: null,
  });
});

test("D1 rejects invalid modes, invalid Portal flags and oversized filters atomically", async () => {
  const filter = { editor_default_email_recipients_filter: "⛴".repeat(65535) };
  await updatePublicationSettings(db, "owner", filter);
  const before = await publicRevision(db);
  await expect(db.prepare("UPDATE publication SET portal_name = 2").run()).rejects.toThrow();
  await expect(
    db.prepare("UPDATE publication SET editor_default_email_recipients = 'all'").run(),
  ).rejects.toThrow();
  await expect(
    updatePublicationSettings(db, "owner", {
      portal_name: false,
      editor_default_email_recipients_filter: filter.editor_default_email_recipients_filter + "x",
    }),
  ).rejects.toThrow();
  expect(await adminPublicationSettings(db)).toEqual({ ...adminInitial, ...filter });
  expect(await publicRevision(db)).toBe(before);
});

test("default post access retains tier selections and checks staff access on every edit", async () => {
  const selected = {
    default_content_visibility: "tiers",
    default_content_visibility_tiers: '["one","two"]',
  };
  await updatePublicationSettings(db, "admin", selected);
  expect(await defaultPostAccess(db)).toEqual(selected);
  await db.prepare("UPDATE staff_user SET role = 'Editor' WHERE id = 'admin'").run();
  expect(
    await updatePublicationSettings(db, "admin", { default_content_visibility: "public" }),
  ).toBeNull();
  expect(await defaultPostAccess(db)).toEqual(selected);
  await updatePublicationSettings(db, "owner", { default_content_visibility: "members" });
  expect(await publicationSettings(db)).toEqual({
    ...initial,
    ...selected,
    default_content_visibility: "members",
  });
});

test("signup policy changes invalidate public settings and preserve site privacy", async () => {
  await updatePublicationSettings(db, "owner", { is_private: true, password: "harbor" });
  const privacy = await privateSiteSettings(db);
  for (const policy of ["invite", "paid", "none", "all"] as const) {
    const before = await publicRevision(db);
    const saved = await updatePublicationSettings(db, "admin", { members_signup_access: policy });
    expect(saved).toEqual({ ...adminInitial, members_signup_access: policy });
    expect(await publicationSettings(db)).toEqual({ ...initial, members_signup_access: policy });
    expect(await privateSiteSettings(db)).toEqual(privacy);
    expect(await publicRevision(db)).not.toBe(before);
  }
  const before = await publicRevision(db);
  await expect(
    db.prepare("UPDATE publication SET members_signup_access = 'public'").run(),
  ).rejects.toThrow();
  expect(await publicationSettings(db)).toEqual(initial);
  expect(await publicRevision(db)).toBe(before);
});

test("privacy writes invalidate public reads without exposing the code or changing the feed URL", async () => {
  const before = await publicRevision(db);
  const { public_hash } = await privateSiteSettings(db);
  const enabled = { is_private: true, password: "harbor" };
  expect(await updatePublicationSettings(db, "owner", enabled)).toEqual(adminInitial);
  expect(await privateSiteSettings(db)).toEqual({ ...enabled, public_hash });
  const after = await publicRevision(db);
  expect(after).not.toBe(before);
  await updatePublicationSettings(db, "admin", { password: "island" });
  expect(await publicRevision(db)).not.toBe(after);
  await updatePublicationSettings(db, "admin", { title: "Harbor" });
  expect(await privateSiteSettings(db)).toEqual({ ...enabled, password: "island", public_hash });
  expect(await publicationSettings(db)).toEqual({ ...initial, title: "Harbor" });
});

test("a failed code update rolls back visibility and leaves the previous revision intact", async () => {
  const before = await publicRevision(db);
  const original = await privateSiteSettings(db);
  await expect(
    updatePublicationSettings(db, "owner", { is_private: true, password: "a".repeat(65536) }),
  ).rejects.toThrow();
  expect(await privateSiteSettings(db)).toEqual(original);
  expect(await publicRevision(db)).toBe(before);
});

test("toggling web analytics invalidates public pages and persists across unrelated edits", async () => {
  const before = await publicRevision(db);
  expect(await updatePublicationSettings(db, "admin", { web_analytics: false })).toEqual({
    ...adminInitial,
    web_analytics: false,
  });
  expect(await publicRevision(db)).not.toBe(before);
  await updatePublicationSettings(db, "owner", { title: "Harbor" });
  const disabled = await publicRevision(db);
  await expect(db.prepare("UPDATE publication SET web_analytics = 2").run()).rejects.toThrow();
  expect(await publicRevision(db)).toBe(disabled);
  expect(await publicationSettings(db)).toEqual({
    ...initial,
    title: "Harbor",
    web_analytics: false,
  });
  await updatePublicationSettings(db, "owner", { web_analytics: true });
  expect((await publicationSettings(db)).web_analytics).toBe(true);
  expect(await publicRevision(db)).not.toBe(disabled);
});

test("overlapping partial updates preserve both menus in order and refresh public reads", async () => {
  const before = await publicRevision(db);
  const details = { title: "Šibenik", description: "Ferries and islands ⛴" };
  const menus = {
    navigation: [
      { label: "Zlarin", url: "/zlarin/" },
      { label: "About", url: "/about/", icon: null },
      { label: "Zlarin", url: "/zlarin/" },
    ],
    secondary_navigation: [],
  };
  const [renamed, reordered] = await Promise.all([
    updatePublicationSettings(db, "owner", details),
    updatePublicationSettings(db, "admin", menus),
  ]);
  expect(renamed).toMatchObject(details);
  expect(reordered).toMatchObject(menus);
  expect(await siteTitle(db)).toBe(details.title);
  expect(await publicationSettings(db)).toEqual({ ...initial, ...details, ...menus });
  const revised = await publicRevision(db);
  expect(revised).not.toBe(before);
  const reversed = { navigation: menus.navigation.slice(0, 2).reverse() };
  expect(await updatePublicationSettings(db, "admin", reversed)).toEqual({
    ...adminInitial,
    ...details,
    ...menus,
    ...reversed,
  });
  expect(await publicRevision(db)).not.toBe(revised);
});

test("a failed multi-field save leaves the previous settings and public revision intact", async () => {
  const navigation = [{ label: "⛴".repeat(21000), url: "/ferry/" }];
  await updatePublicationSettings(db, "owner", { navigation });
  const before = await publicRevision(db);
  await expect(
    updatePublicationSettings(db, "owner", {
      title: "Discard this title",
      locale: "de",
      timezone: "Pacific/Auckland",
      members_support_address: "discard@example.test",
      web_analytics: false,
      secondary_navigation: [{ label: "⛴".repeat(650000), url: "/large/" }],
    }),
  ).rejects.toMatchObject({
    cause: { message: expect.stringContaining("publication_size") },
  });
  expect(await publicRevision(db)).toBe(before);
  expect(await publicationSettings(db)).toEqual({ ...initial, navigation });
  expect(await adminPublicationSettings(db)).toEqual({ ...adminInitial, navigation });
  const cleared = {
    title: "",
    description: "",
    navigation: [],
    secondary_navigation: [],
    members_signup_access: "all" as const,
    comments_enabled: "off" as const,
    web_analytics: false,
  };
  const expected = { ...initial, ...cleared };
  expect(await updatePublicationSettings(db, "owner", cleared)).toEqual({
    ...adminInitial,
    ...cleared,
  });
  expect(await publicationSettings(db)).toEqual(expected);
});

test("a pending edit loses permission after demotion, suspension or account removal", async () => {
  const before = await publicRevision(db);
  const original = await privateSiteSettings(db);
  const pending = () =>
    updatePublicationSettings(db, "admin", {
      title: "Denied",
      announcement_content: "Denied",
      announcement_visibility: '["visitors"]',
      announcement_background: "light",
      locale: "de",
      timezone: "Pacific/Auckland",
      members_signup_access: "invite",
      members_support_address: "denied@example.test",
      portal_name: false,
      editor_default_email_recipients: "disabled",
      editor_default_email_recipients_filter: null,
      is_private: true,
      password: "harbor",
      navigation: [],
      web_analytics: false,
    });
  await db.prepare("UPDATE staff_user SET role = 'Editor' WHERE id = 'admin'").run();
  expect(await pending()).toBeNull();
  await db
    .prepare("UPDATE staff_user SET role = 'Administrator', status = 'inactive' WHERE id = 'admin'")
    .run();
  expect(await pending()).toBeNull();
  await db.prepare("DELETE FROM staff_user WHERE id = 'admin'").run();
  expect(await pending()).toBeNull();
  expect(await publicationSettings(db)).toEqual(initial);
  expect(await adminPublicationSettings(db)).toEqual(adminInitial);
  expect(await privateSiteSettings(db)).toEqual(original);
  expect(await publicRevision(db)).toBe(before);
});
