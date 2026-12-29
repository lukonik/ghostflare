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
