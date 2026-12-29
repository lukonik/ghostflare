import { expect, it } from "vitest";
import { defaultThemesResponse, theme } from "../theme-fixture";

// Ghost packages/testing/test-data/test/builders.test.ts:312 and Admin settings/site/theme.acceptance.test.tsx:23.
it("builds themes and the canned casper+edition list", () => {
  expect(theme()).toMatchObject({ name: "casper", active: false, errors: [], warnings: [] });
  expect(theme({ active: true }).active).toBe(true);
  const original = defaultThemesResponse();
  const observed = structuredClone(original);
  if (import.meta.env.MODE === "changed-theme-order") {
    observed.themes[0].active = true;
    observed.themes[1].active = false;
  }
  expect(original.themes.map((t) => t.active)).toEqual([false, true]);
  expect(observed).toStrictEqual({
    themes: [
      {
        name: "casper",
        package: {
          name: "casper",
          description: "A clean, minimal default theme for the Ghost publishing platform",
          version: "5.4.10",
          author: { name: "Ghost Foundation" },
        },
        active: false,
        templates: [],
        errors: [],
        warnings: [],
      },
      {
        name: "edition",
        package: {
          name: "edition",
          description: "A clean, minimal newsletter theme for the Ghost publishing platform",
          version: "1.0.0",
          author: { name: "Ghost Foundation" },
        },
        active: true,
        templates: [],
        errors: [],
        warnings: [],
      },
    ],
  });
});

it("keeps packages and diagnostics local across themes and responses", () => {
  const [first, second] = defaultThemesResponse().themes;
  first.package.author!.name = "Changed";
  first.errors.push("error");
  first.warnings.push("warning");
  first.templates.push({ filename: "custom-test.hbs", name: "Test" });
  expect(second).toStrictEqual({
    name: "edition",
    package: {
      name: "edition",
      description: "A clean, minimal newsletter theme for the Ghost publishing platform",
      version: "1.0.0",
      author: { name: "Ghost Foundation" },
    },
    active: true,
    templates: [],
    errors: [],
    warnings: [],
  });
  expect(defaultThemesResponse()).toStrictEqual({
    themes: [
      {
        name: "casper",
        package: {
          name: "casper",
          description: "A clean, minimal default theme for the Ghost publishing platform",
          version: "5.4.10",
          author: { name: "Ghost Foundation" },
        },
        active: false,
        templates: [],
        errors: [],
        warnings: [],
      },
      {
        name: "edition",
        package: {
          name: "edition",
          description: "A clean, minimal newsletter theme for the Ghost publishing platform",
          version: "1.0.0",
          author: { name: "Ghost Foundation" },
        },
        active: true,
        templates: [],
        errors: [],
        warnings: [],
      },
    ],
  });
});

it("applies shallow overrides, including repeated references in ordered batches", () => {
  const pkg = { version: "1" };
  const templates = [{ filename: "custom-test.hbs", name: "Test" }];
  const overrides = { package: pkg, templates };
  const rows = theme.many([overrides, overrides]);
  for (const row of rows) {
    expect(row.package).toBe(pkg);
    expect(row.templates).toBe(templates);
  }
  expect(theme.many(2, (i) => ({ name: String(i) })).map((t) => t.name)).toEqual(["0", "1"]);
  expect(theme.many([{ name: "B" }, { name: "A" }]).map((t) => t.name)).toEqual(["B", "A"]);
  expect(theme.many(0)).toEqual([]);
  expect(theme.many([])).toEqual([]);
});
