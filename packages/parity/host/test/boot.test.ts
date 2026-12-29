import { expect, it } from "vitest";
import { configResponse, settingsResponse } from "../boot-fixture";

// Ghost packages/testing/test-data/test/fixtures.test.ts, settings and config only.
function setting(response: ReturnType<typeof settingsResponse>, key: string) {
  return response.settings.find((entry) => entry.key === key)?.value;
}

const defaults = {
  selfServeArchives: true,
  memberSegments: true,
  superEditors: false,
  editorExcerpt: false,
  additionalPaymentMethods: false,
};

it("serves the default labs as serialized settings and as config flags", () => {
  expect(setting(settingsResponse(), "labs")).toBe(JSON.stringify(defaults));
  expect(configResponse().config).toEqual({ environment: "development", labs: defaults });
});

it("uses the labs option even when the settings map supplies labs", () => {
  const labs = { superEditors: true };
  const expected = { ...defaults, superEditors: true };
  const response = settingsResponse({ settings: { labs: "{}" }, labs });
  const { config } = configResponse({ labs });
  expect(setting(response, "labs")).toBe(JSON.stringify(expected));
  expect(config.labs).toEqual(expected);
  config.labs.superEditors = false;
  expect(labs.superEditors).toBe(true);
  expect(configResponse({ labs }).config.labs).toEqual(expected);
  expect(setting(settingsResponse(), "labs")).toBe(JSON.stringify(defaults));
  expect(configResponse().config.labs).toEqual(defaults);
});

it("overrides the title independently of the description and later settings", () => {
  const original = settingsResponse({ settings: { title: "My Site" } });
  const response = structuredClone(original);
  if (import.meta.env.MODE === "changed") {
    const title = response.settings.find((entry) => entry.key === "title");
    if (!title) throw new Error("Missing settings.title");
    title.value = "Changed title";
  }
  expect(setting(response, "title"), "settings.title").toBe("My Site");
  expect(setting(original, "title")).toBe("My Site");
  expect(setting(response, "description")).toBe("Thoughts, stories and ideas.");
  expect(setting(settingsResponse(), "title")).toBe("Test Site");
});

it("returns a complete default settings array after a caller clears its response", () => {
  const first = settingsResponse();
  const sibling = settingsResponse();
  first.settings.length = 0;
  const expected = [
    { key: "title", value: "Test Site" },
    { key: "description", value: "Thoughts, stories and ideas." },
    { key: "active_theme", value: "casper" },
    { key: "all_blocked_email_domains", value: [] },
    { key: "labs", value: JSON.stringify(defaults) },
  ];
  expect(sibling.settings).toEqual(expected);
  expect(settingsResponse().settings).toEqual(expected);
});

it("isolates blocked domains from defaults, sibling responses and caller changes", () => {
  const first = setting(settingsResponse(), "all_blocked_email_domains") as string[];
  first.push("spam.xyz");
  expect(setting(settingsResponse(), "all_blocked_email_domains")).toEqual([]);

  const domains = ["blocked.example"];
  const options = { settings: { all_blocked_email_domains: domains } };
  const overridden = setting(settingsResponse(options), "all_blocked_email_domains") as string[];
  const sibling = settingsResponse(options);
  overridden.push("another.example");
  expect(domains).toEqual(["blocked.example"]);
  domains.push("later.example");
  expect(overridden).toEqual(["blocked.example", "another.example"]);
  expect(setting(sibling, "all_blocked_email_domains")).toEqual(["blocked.example"]);
  expect(setting(settingsResponse(), "all_blocked_email_domains")).toEqual([]);
});
