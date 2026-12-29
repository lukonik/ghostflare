import { expect, it } from "vitest";
import { currentUserResponse, settingsResponse, siteResponse } from "../boot-fixture";

// Ghost packages/testing/test-data/src/fixtures, served by clients/admin/test-utils/acceptance/boot.ts.
// Use reserved addresses and synthetic user and role identities on both sides.
it("keeps additions and title edits local to one site response", () => {
  const expected = {
    site: {
      title: "Test Site",
      description: "Thoughts, stories and ideas.",
      logo: null,
      icon: null,
      accent_color: "#FF1A75",
      locale: "en",
      url: "https://publication.example/",
      version: "x.x",
    },
  };
  const first = siteResponse();
  const sibling = siteResponse();
  expect(first).toStrictEqual(expected);

  // acceptance/sentry.ts adds two fields before serving the site.
  Object.assign(first.site, { sentry_dsn: "https://example.invalid/", sentry_env: "testing" });
  first.site.title = "Local";
  expect(sibling).toStrictEqual(expected);
  expect(siteResponse()).toStrictEqual(expected);
});

const owner = {
  id: "2",
  name: "Fixture Owner",
  slug: "fixture-owner",
  email: "owner@example.test",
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
  last_seen: "2023-06-25T23:34:33.000Z",
  comment_notifications: true,
  free_member_signup_notification: true,
  paid_subscription_started_notification: true,
  paid_subscription_canceled_notification: false,
  mention_notifications: true,
  recommendation_notifications: true,
  milestone_notifications: true,
  created_at: "2023-05-05T00:55:15.000Z",
  updated_at: "2023-06-25T23:34:33.000Z",
  url: "https://publication.example/author/fixture-owner/",
  roles: [
    {
      id: "000000000000000000000001",
      name: "Owner",
      description: "Blog Owner",
      created_at: "2023-05-05T00:55:15.000Z",
      updated_at: "2023-05-05T00:55:15.000Z",
    },
  ],
};

it("serves one active user with the fixed Owner role", () => {
  const response = structuredClone(currentUserResponse());
  if (import.meta.env.MODE === "changed-boot-role") {
    response.users[0].roles[0].name = "Editor";
  }
  expect(response).toStrictEqual({ users: [owner] });
});

it("isolates nested role edits, replacement roles and appearance preferences", () => {
  const first = currentUserResponse();
  const sibling = currentUserResponse();
  const user = first.users[0];
  user.roles[0].name = "Editor";
  expect(sibling).toStrictEqual({ users: [owner] });
  expect(currentUserResponse()).toStrictEqual({ users: [owner] });

  // clients/admin/src/billing/billing.acceptance.test.tsx replaces roles and sets nightShift.
  user.roles = [
    { ...owner.roles[0], id: "000000000000000000000002", name: "Author", description: "Author" },
  ];
  user.accessibility = JSON.stringify({ nightShift: "dark" });
  expect(sibling).toStrictEqual({ users: [owner] });
  expect(currentUserResponse()).toStrictEqual({ users: [owner] });
});

const group =
  "site,theme,private,members,portal,newsletter,email,labs,slack,unsplash,views,firstpromoter,editor,comments,analytics,announcement,pintura";

it("preserves the exact group order on the projected settings response", () => {
  const response = structuredClone(settingsResponse());
  if (import.meta.env.MODE === "changed-boot-group") {
    response.meta.filters.group = response.meta.filters.group.replace("site,theme", "theme,site");
  }
  expect(response.meta).toStrictEqual({ filters: { group } });
});

it("isolates filters across default, settings and labs responses", () => {
  const settings = { title: "Local" };
  const labs = { superEditors: true };
  const options = [{}, { settings }, { labs }, { settings, labs }];
  const siblings = options.map((option) => settingsResponse(option));
  for (const option of options) {
    const first = settingsResponse(option);
    expect(first.meta).toStrictEqual({ filters: { group } });
    first.meta.filters.group = "site";
    for (const sibling of siblings) {
      expect(sibling.meta).toStrictEqual({ filters: { group } });
    }
    expect(settingsResponse(option).meta).toStrictEqual({ filters: { group } });
    expect(settingsResponse().meta).toStrictEqual({ filters: { group } });
  }
});
