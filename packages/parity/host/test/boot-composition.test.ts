import { expect, it, vi } from "vitest";
import { composeConfigBootOverrides, composeLabsBootOverrides } from "../boot-composition";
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

// render-admin-app.tsx applies extra config fields after labs, before boot installation.
const autosave = { editorAutosaveDebounceMs: 1000 };

it("overlays zero on canned config only when the response is missing", async () => {
  const fields = { editorAutosaveDebounceMs: 0 };
  const expected = { config: { ...configResponse().config, ...fields } };
  for (const boot of [undefined, {}, JSON.parse('{"browseConfig":null}'), { browseConfig: {} }]) {
    expect(await bodyOf(composeConfigBootOverrides(fields, boot).browseConfig)).toStrictEqual(
      expected,
    );
  }
  const { browseConfig } = composeConfigBootOverrides(fields, {
    browseConfig: { response: undefined, responseStatus: 202 },
  });
  expect(browseConfig.responseStatus).toBe(202);
  expect(await bodyOf(browseConfig)).toStrictEqual(expected);
});

it("overlays fields shallowly while preserving the labs and settings results", async () => {
  const hostSettings = { marker: true };
  const marker = { extra: true };
  const config = { editorAutosaveDebounceMs: 3000, hostSettings, labs: { automations: false } };
  const boot = { browseConfig: { response: { config, marker }, responseStatus: 201 }, marker };
  const snapshot = structuredClone(boot);
  const prior = composeLabsBootOverrides(labs, boot);
  const original = (await bodyOf(prior.browseConfig)) as typeof boot.browseConfig.response;
  const before = structuredClone(prior);
  const result = composeConfigBootOverrides(autosave, prior);
  expect(result).not.toBe(prior);
  expect(result.browseConfig).not.toBe(prior.browseConfig);
  expect(result.browseConfig.responseStatus).toBe(201);
  expect(result.browseSettings).toBe(prior.browseSettings);
  expect(Reflect.get(result, "marker")).toBe(marker);
  const body = (await bodyOf(result.browseConfig)) as typeof original;
  expect(body).not.toBe(original);
  expect(body.config).not.toBe(original.config);
  expect(body.marker).toBe(marker);
  expect(body.config.labs).toBe(original.config.labs);
  expect(body.config.labs).toStrictEqual(labs);
  const observed = { ...body.config };
  if (import.meta.env.MODE === "changed-config-autosave") observed.editorAutosaveDebounceMs = 60000;
  if (import.meta.env.MODE === "cloned-config-marker")
    observed.hostSettings = { ...observed.hostSettings };
  expect(observed.editorAutosaveDebounceMs).toBe(1000);
  expect(observed.hostSettings).toBe(hostSettings);
  expect(body).toStrictEqual({ ...original, config: { ...original.config, ...autosave } });

  const fields = { hostSettings: { replacement: true } };
  const replaced = composeConfigBootOverrides(fields, prior);
  const next = (await bodyOf(replaced.browseConfig)) as { config: typeof fields & typeof autosave };
  expect(next.config.hostSettings).toBe(fields.hostSettings);
  expect(next.config.editorAutosaveDebounceMs).toBe(3000);
  expect(prior).toStrictEqual(before);
  expect(boot).toStrictEqual(snapshot);
});

it("wraps the labs callback lazily for each request and isolates resolved configs", async () => {
  const body = {
    config: {
      editorAutosaveDebounceMs: 3000,
      hostSettings: { marker: true },
      labs: { automations: false },
    },
  };
  const snapshot = structuredClone(body);
  const response = vi.fn(async (_request: Request) => body);
  const prior = composeLabsBootOverrides(labs, { browseConfig: { response, responseStatus: 201 } });
  const { browseConfig } = composeConfigBootOverrides(autosave, prior);
  expect(response).not.toHaveBeenCalled();
  expect(browseConfig.responseStatus).toBe(201);
  const first = new Request("https://ghost.test/first");
  const second = new Request("https://ghost.test/second");
  const result = (await bodyOf(browseConfig, first)) as typeof body;
  expect(result.config.editorAutosaveDebounceMs).toBe(1000);
  expect(result.config.hostSettings).toBe(body.config.hostSettings);
  result.config.editorAutosaveDebounceMs = 50;
  result.config.labs.automations = false;
  const next = (await bodyOf(browseConfig, second)) as typeof body;
  expect(response).toHaveBeenCalledTimes(2);
  expect(response.mock.calls[0][0]).toBe(first);
  expect(response.mock.calls[1][0]).toBe(second);
  expect(next).not.toBe(result);
  expect(next.config).not.toBe(result.config);
  expect(next.config.hostSettings).toBe(body.config.hostSettings);
  expect(next).toStrictEqual({ config: { ...snapshot.config, labs, ...autosave } });
  expect(body).toStrictEqual(snapshot);
});

it("propagates the same rejection through both callback wrappers", async () => {
  const error = new Error("config unavailable");
  const prior = composeLabsBootOverrides(labs, {
    browseConfig: { response: () => Promise.reject(error) },
  });
  await expect(bodyOf(composeConfigBootOverrides(autosave, prior).browseConfig)).rejects.toBe(
    error,
  );
});

it("passes through unrecognized responses by identity before and after resolution", async () => {
  const errors = { errors: [{ message: "nope" }] };
  const malformed = [null, 1, "text", [], { config: null }, { config: [] }, { config: 1 }];
  for (const body of [errors, ...malformed]) {
    const snapshot = structuredClone(body);
    for (const response of [body, async () => body]) {
      const { browseConfig } = composeConfigBootOverrides(autosave, {
        browseConfig: { response, responseStatus: 422 },
      });
      expect(browseConfig.responseStatus).toBe(422);
      expect(await bodyOf(browseConfig)).toBe(body);
      expect(body).toStrictEqual(snapshot);
    }
  }
});
