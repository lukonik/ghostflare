import { expect, it } from "vitest";
import { activeThemeResponse, settingsResponse } from "../boot-fixture";

// Ghost packages/testing/test-data/test/fixtures.test.ts, active theme.
const defaults = {
  name: "casper",
  package: {
    name: "casper",
    description: "A clean, minimal default theme for the Ghost publishing platform",
    version: "5.4.10",
    author: { name: "Ghost Foundation" },
  },
  active: true,
  templates: [],
  errors: [],
  warnings: [],
};

it("serves one active casper matching the default active_theme setting", () => {
  const original = activeThemeResponse();
  const response = structuredClone(original);
  if (import.meta.env.MODE === "changed-theme") {
    response.themes[0].name = "edition";
  }
  expect(response.themes[0]?.name, "themes[0].name").toBe("casper");
  expect(response).toEqual({ themes: [defaults] });
  expect(original.themes[0]?.name).toBe("casper");
  expect(settingsResponse().settings).toContainEqual({ key: "active_theme", value: "casper" });
});

it("keeps a settings override independent of the active theme fixture", () => {
  const { settings } = settingsResponse({ settings: { active_theme: "edition" } });
  expect(settings).toContainEqual({ key: "active_theme", value: "edition" });
  expect(activeThemeResponse().themes[0]?.name).toBe("casper");
});

it("isolates default theme data across sibling and future responses", () => {
  const first = activeThemeResponse();
  const sibling = activeThemeResponse();
  const theme = first.themes[0];
  theme.package.author.name = "Edited";
  theme.templates.push({ filename: "custom-test.hbs", name: "Test" });
  theme.errors.push({ code: "GS001" });
  expect(theme.warnings).toEqual([]);
  theme.warnings.push({ code: "GS002" });
  first.themes.length = 0;
  expect(sibling).toEqual({ themes: [defaults] });
  expect(activeThemeResponse()).toEqual({ themes: [defaults] });
});

it.each(["errors", "warnings"] as const)("accepts %s alone", (key) => {
  const problems = [{ code: "GS001", details: "boom" }];
  const response = activeThemeResponse({ [key]: problems });
  expect(response.themes).toEqual([{ ...defaults, [key]: problems }]);
  expect(response.themes[0]?.[key]).toBe(problems);
  expect(activeThemeResponse().themes).toEqual([defaults]);
});

it("retains both caller arrays and their nested problems", () => {
  const errors = [{ code: "GS001", details: "boom" }];
  const warnings = [{ code: "GS002", details: "check" }];
  const original = activeThemeResponse({ errors, warnings });
  const response =
    import.meta.env.MODE === "cloned-diagnostics" ? structuredClone(original) : original;
  const theme = response.themes[0];
  expect(theme.errors, "themes[0].errors identity").toBe(errors);
  expect(theme.warnings).toBe(warnings);
  expect(theme.errors[0]).toBe(errors[0]);
  expect(theme.warnings[0]).toBe(warnings[0]);
  errors[0].details = "updated";
  expect(theme.errors).toEqual([{ code: "GS001", details: "updated" }]);
  (theme.warnings[0] as { details: string }).details = "reviewed";
  expect(warnings).toEqual([{ code: "GS002", details: "reviewed" }]);
  expect(activeThemeResponse().themes).toEqual([defaults]);
});

it("retains explicitly supplied empty arrays", () => {
  const errors: unknown[] = [];
  const warnings: unknown[] = [];
  const theme = activeThemeResponse({ errors, warnings }).themes[0];
  expect(theme.errors).toBe(errors);
  expect(theme.warnings).toBe(warnings);
});
