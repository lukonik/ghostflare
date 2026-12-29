import { expect, it, vi } from "vitest";
import { composeLabsBootOverrides } from "../boot-composition";
import { configResponse, settingsResponse } from "../boot-fixture";

const labs = { automations: true };

async function bodyOf(entry: { response: unknown }, request = new Request("https://ghost.test")) {
  return typeof entry.response === "function" ? entry.response(request) : entry.response;
}

function labsSetting(body: unknown) {
  const { settings } = body as { settings: { key: string; value: string }[] };
  const row = settings.find(({ key }) => key === "labs");
  expect(row).toBeDefined();
  return JSON.parse(row!.value);
}

// Ghost clients/admin/test-utils/acceptance/boot-composition.test.ts on the projected fixtures.
it("keeps the config marker and leaves the caller's response untouched", async () => {
  const config = configResponse();
  Object.assign(config.config, { hostSettings: { marker: true } });
  const snapshot = JSON.stringify(config);
  const boot = composeLabsBootOverrides(labs, { browseConfig: { response: config } });
  expect(await bodyOf(boot.browseConfig)).toStrictEqual({
    config: { ...configResponse({ labs }).config, hostSettings: { marker: true } },
  });
  expect(JSON.stringify(config)).toBe(snapshot);
});

it("gives explicit flags precedence in config and serialized settings", async () => {
  const options = { labs: { automations: false, other: true } };
  const overrides = {
    browseConfig: { response: configResponse(options) },
    browseSettings: { response: settingsResponse(options) },
  };
  const snapshot = JSON.stringify(overrides);
  const boot = composeLabsBootOverrides(labs, overrides);
  const config = structuredClone(await bodyOf(boot.browseConfig)) as ReturnType<
    typeof configResponse
  >;
  if (import.meta.env.MODE === "changed-boot-precedence") {
    config.config.labs = { ...config.config.labs, ...options.labs };
  }
  expect(config.config.labs).toHaveProperty("automations", true);
  const settings = await bodyOf(boot.browseSettings);
  expect(labsSetting(settings).automations).toBe(true);
  const expected = { labs: { automations: true, other: true } };
  expect(config).toStrictEqual(configResponse(expected));
  expect(settings).toStrictEqual(settingsResponse(expected));
  expect(JSON.stringify(overrides)).toBe(snapshot);
});

it("appends the canned labs row with its defaults when the row is absent", async () => {
  const body = settingsResponse();
  body.settings = body.settings.filter(({ key }) => key !== "labs");
  const snapshot = JSON.stringify(body);
  const boot = composeLabsBootOverrides(labs, { browseSettings: { response: body } });
  const result = await bodyOf(boot.browseSettings);
  expect(labsSetting(result).automations).toBe(true);
  expect(result).toStrictEqual(settingsResponse({ labs }));
  expect(JSON.stringify(body)).toBe(snapshot);
});

it("merges the resolved asynchronous settings response", async () => {
  const boot = composeLabsBootOverrides(labs, {
    browseSettings: { response: () => Promise.resolve(settingsResponse()) },
  });
  expect(labsSetting(await bodyOf(boot.browseSettings)).automations).toBe(true);
});

it("keeps the original error body and 422 status", async () => {
  const errors = { errors: [{ message: "nope" }] };
  const boot = composeLabsBootOverrides(labs, {
    browseConfig: { response: errors, responseStatus: 422 },
  });
  const result = await bodyOf(boot.browseConfig);
  const observed = import.meta.env.MODE === "changed-boot-error" ? structuredClone(result) : result;
  expect(observed).toBe(errors);
  expect(boot.browseConfig.responseStatus).toBe(422);
});

it("uses canned responses for missing or null entries", async () => {
  const overrides = [
    undefined,
    JSON.parse('{"browseConfig":null}'),
    JSON.parse('{"browseSettings":null}'),
    JSON.parse('{"browseConfig":null,"browseSettings":null}'),
  ];
  for (const override of overrides) {
    const boot = composeLabsBootOverrides(labs, override);
    expect(await bodyOf(boot.browseConfig)).toStrictEqual(configResponse({ labs }));
    expect(await bodyOf(boot.browseSettings)).toStrictEqual(settingsResponse({ labs }));
  }
});

// Additional probes at the same boundary.
it("forwards each request lazily and isolates edits between settings resolutions", async () => {
  const body = settingsResponse();
  const snapshot = JSON.stringify(body);
  const response = vi.fn(async (_request: Request) => body);
  const { browseSettings } = composeLabsBootOverrides(labs, {
    browseSettings: { response, responseStatus: 203 },
  });
  expect(response).not.toHaveBeenCalled();
  expect(browseSettings.responseStatus).toBe(203);
  const first = new Request("https://ghost.test/first");
  const second = new Request("https://ghost.test/second");
  const result = (await bodyOf(browseSettings, first)) as typeof body;
  expect(result.settings).not.toBe(body.settings);
  expect(result.meta).toBe(body.meta);
  for (const [index, row] of body.settings.entries()) {
    if (row.key !== "labs") expect(result.settings[index]).toBe(row);
  }
  result.settings.find(({ key }) => key === "labs")!.value = "{}";
  result.settings.pop();
  const next = (await bodyOf(browseSettings, second)) as typeof body;
  expect(response).toHaveBeenCalledTimes(2);
  expect(response.mock.calls[0][0]).toBe(first);
  expect(response.mock.calls[1][0]).toBe(second);
  expect(next.settings).not.toBe(result.settings);
  expect(next).toStrictEqual(settingsResponse({ labs }));
  expect(JSON.stringify(body)).toBe(snapshot);
});

it("updates every labs row and uses only explicit flags for malformed values", async () => {
  const title = { key: "title", value: "Local" };
  const malformed = ["[", "[true]", "null", null, { ignored: true }];
  const body = {
    settings: [
      title,
      ...malformed.map((value) => ({ key: "labs", value })),
      { key: "labs", value: '{"other":true,"automations":false}', marker: true },
    ],
  };
  const snapshot = JSON.stringify(body);
  const boot = composeLabsBootOverrides(labs, { browseSettings: { response: body } });
  expect(await bodyOf(boot.browseSettings)).toStrictEqual({
    settings: [
      title,
      ...malformed.map(() => ({ key: "labs", value: '{"automations":true}' })),
      { key: "labs", value: '{"other":true,"automations":true}', marker: true },
    ],
  });
  expect(JSON.stringify(body)).toBe(snapshot);
});
