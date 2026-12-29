// Selected Admin boot fields from Ghost's packages/testing/test-data/src/fixtures.
const labsDefaults = {
  selfServeArchives: true,
  memberSegments: true,
  superEditors: false,
  editorExcerpt: false,
  additionalPaymentMethods: false,
};

type LabsOverrides = { labs?: Record<string, boolean> };
type SettingValue = string | boolean | number | null | string[];

export function settingsResponse({
  labs,
  settings,
}: LabsOverrides & { settings?: Record<string, SettingValue> } = {}) {
  const merged = {
    title: "Test Site",
    description: "Thoughts, stories and ideas.",
    active_theme: "casper",
    all_blocked_email_domains: [],
    ...settings,
    labs: JSON.stringify({ ...labsDefaults, ...labs }),
  };

  return {
    settings: Object.entries(structuredClone(merged)).map(([key, value]) => ({ key, value })),
    meta: {
      filters: {
        group:
          "site,theme,private,members,portal,newsletter,email,labs,slack,unsplash,views,firstpromoter,editor,comments,analytics,announcement,pintura",
      },
    },
  };
}

export function configResponse({ labs }: LabsOverrides = {}) {
  return {
    config: {
      environment: "development",
      labs: { ...labsDefaults, ...labs },
    },
  };
}

export function siteResponse() {
  return {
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
}

// Fixed Admin boot identity, independent of the generated staff profiles.
export function currentUserResponse() {
  return {
    users: [
      {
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
        accessibility: null as string | null,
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
      },
    ],
  };
}

// Ghost's theme builder creates fresh defaults but keeps caller-supplied gscan arrays.
export function activeThemeResponse({
  errors = [],
  warnings = [],
}: { errors?: unknown[]; warnings?: unknown[] } = {}) {
  return {
    themes: [
      {
        name: "casper",
        package: {
          name: "casper",
          description: "A clean, minimal default theme for the Ghost publishing platform",
          version: "5.4.10",
          author: { name: "Ghost Foundation" },
        },
        active: true,
        templates: [] as unknown[],
        errors,
        warnings,
      },
    ],
  };
}
