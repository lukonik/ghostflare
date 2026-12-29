import { activeThemeResponse } from "./boot-fixture";
import { fixtureBuilder } from "./fixture-builder";
// Ghost test-data builders/theme.ts. The Admin browse fixture differs from boot.
type Theme = {
  name: string;
  package: { name?: string; description?: string; version?: string; author?: { name?: string } };
  active: boolean;
  templates: { filename: string; name: string; for?: string[]; slug?: string | null }[];
  errors: unknown[];
  warnings: unknown[];
};

export const theme = fixtureBuilder<Theme>(() => ({
  name: "casper",
  package: activeThemeResponse().themes[0].package,
  active: false,
  templates: [],
  errors: [],
  warnings: [],
}));

export function defaultThemesResponse() {
  return {
    themes: [
      theme(),
      theme({
        name: "edition",
        package: {
          name: "edition",
          description: "A clean, minimal newsletter theme for the Ghost publishing platform",
          version: "1.0.0",
          author: { name: "Ghost Foundation" },
        },
        active: true,
      }),
    ],
  };
}
