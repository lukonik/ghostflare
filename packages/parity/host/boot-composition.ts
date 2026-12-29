// Ghost clients/admin/test-utils/acceptance/boot-composition.ts, before boot serves a response.
import { configResponse, settingsResponse } from "./boot-fixture";

type Flags = Record<string, boolean>;
type Body = Record<string, unknown>;
type Entry = {
  // BootRequestConfig accepts arbitrary JSON or a callback, including another composed response.
  response?: unknown;
  responseStatus?: number;
};
type Overrides = { browseConfig?: Entry; browseSettings?: Entry };

function isRecord(value: unknown): value is Body {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readFlags(value: unknown): Body {
  if (typeof value !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function mergeConfig(body: unknown, labs: Flags) {
  if (!isRecord(body) || !isRecord(body.config)) return body;
  const existing = isRecord(body.config.labs) ? body.config.labs : {};
  return { ...body, config: { ...body.config, labs: { ...existing, ...labs } } };
}

function mergeSettings(body: unknown, labs: Flags) {
  if (!isRecord(body) || !Array.isArray(body.settings)) return body;
  let found = false;
  const settings = body.settings.map((row: unknown) => {
    if (!isRecord(row) || row.key !== "labs") return row;
    found = true;
    return { ...row, value: JSON.stringify({ ...readFlags(row.value), ...labs }) };
  });
  if (!found) {
    settings.push(...settingsResponse({ labs }).settings.filter(({ key }) => key === "labs"));
  }
  return { ...body, settings };
}

function composeEntry(entry: Entry, merge: (body: unknown) => unknown, fallback: () => unknown) {
  const { response } = entry;
  if (response === undefined) return { ...entry, response: fallback() };
  if (typeof response === "function") {
    return { ...entry, response: async (request: Request) => merge(await response(request)) };
  }
  return { ...entry, response: merge(response) };
}

export function composeLabsBootOverrides(labs: Flags, boot: Overrides = {}) {
  return {
    ...boot,
    browseConfig: composeEntry(
      boot.browseConfig ?? {},
      (body) => mergeConfig(body, labs),
      () => configResponse({ labs }),
    ),
    browseSettings: composeEntry(
      boot.browseSettings ?? {},
      (body) => mergeSettings(body, labs),
      () => settingsResponse({ labs }),
    ),
  };
}

export function composeConfigBootOverrides(fields: Body, boot: Overrides = {}) {
  function overlay(body: unknown) {
    if (!isRecord(body) || !isRecord(body.config)) return body;
    return { ...body, config: { ...body.config, ...fields } };
  }

  return {
    ...boot,
    browseConfig: composeEntry(boot.browseConfig ?? {}, overlay, () => overlay(configResponse())),
  };
}
