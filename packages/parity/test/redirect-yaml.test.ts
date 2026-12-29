import { randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { disposableGhost } from "../target";
import { workerPublication } from "../worker-target";

const admin = "/ghost/api/admin/";
const download = admin + "redirects/download/";
const yaml = "302:\n  ^/old/([a-z]+)$: /archive/$1/\n";
const original = "# temporary archive links\n" + yaml;
const noFollow = { maxRedirects: 0 };
const worker = process.env.PARITY_WORKER === "1";
// Diagnostic baseline for the missing handlers. --mode strict always applies the pin.
const missing = worker && import.meta.env.MODE !== "strict";

function upload(api: APIRequestContext, source: string) {
  return api.post(admin + "redirects/upload/", {
    ...noFollow,
    multipart: {
      redirects: {
        name: "redirects.yaml",
        mimeType: "application/yaml",
        buffer: Buffer.from(source),
      },
    },
  });
}

async function checkRules(owner: APIRequestContext, guest: APIRequestContext, phase: string) {
  const response = await owner.get(download, noFollow);
  const alterDownload = import.meta.env.MODE === "changed-download" && phase === "Reopened";
  // A missing download has no YAML bytes. Change just its observed status instead.
  const status = alterDownload && !response.ok() ? 200 : response.status();
  expect.soft(status, phase + " download").toBe(missing ? 404 : 200);
  if (response.ok()) {
    expect.soft(response.headers()["content-type"]).toContain("yaml");
    expect
      .soft(response.headers()["content-disposition"])
      .toBe('Attachment; filename="redirects.yaml"');
    const bytes = await response.body();
    expect.soft(bytes.equals(Buffer.from(original)), "Upload comment removed").toBe(false);
    const copy = Buffer.from(bytes);
    if (alterDownload) copy[0] = 0;
    expect.soft(copy, phase + " serialized bytes").toEqual(Buffer.from(yaml));
  }
  const redirect = await guest.get("/old/blue", noFollow);
  const result = { status: redirect.status(), location: redirect.headers().location };
  if (import.meta.env.MODE === "changed" && phase === "Reopened") result.location = "/archive/red/";
  expect
    .soft(result, phase + " capture")
    .toEqual(
      missing
        ? { status: 301, location: "/old/blue/" }
        : { status: 302, location: "/archive/blue/" },
    );
  expect.soft((await guest.get("/", noFollow)).status(), phase + " home").toBe(200);
  expect.soft((await guest.get("/old/blue2/", noFollow)).status(), phase + " nonmatch").toBe(404);
}

test("Owner redirect uploads survive malformed YAML and reopening", async () => {
  const site = worker
    ? await workerPublication({}, false, false, false, true)
    : disposableGhost(28640);
  const options = { baseURL: site.origin, extraHTTPHeaders: { Origin: site.origin } };
  let owner: APIRequestContext | undefined;
  let guest: APIRequestContext | undefined;
  try {
    if ("start" in site) site.start();
    owner = await request.newContext(options);
    guest = await request.newContext(options);
    const password = randomUUID();
    const { name, email, site: blogTitle } = fixture;
    const setup = await owner.post(admin + "authentication/setup/", {
      data: { setup: [{ blogTitle, name, email, password }] },
    });
    expect(setup.status()).toBe(201);
    const login = await owner.post(admin + "session/", { data: { username: email, password } });
    expect(login.status()).toBe(201);

    expect.soft((await guest.get(download, noFollow)).status(), "Guest download").toBe(403);
    const accepted = await upload(owner, original);
    expect.soft(accepted.status(), "Owner upload").toBe(missing ? 404 : 200);
    if (accepted.ok()) expect.soft(await accepted.json()).toEqual({});
    await checkRules(owner, guest, "Uploaded");
    const denied = await upload(guest, original.replace("archive", "denied"));
    expect.soft(denied.status(), "Guest upload").toBe(403);
    await checkRules(owner, guest, "Repeated");

    const refused = await upload(owner, "302:\n  /broken: [\n");
    expect.soft(refused.status(), "Malformed YAML").toBe(missing ? 404 : 400);
    if (refused.status() === 400) {
      const { errors } = await refused.json();
      expect
        .soft(errors)
        .toMatchObject([
          { type: "BadRequestError", message: expect.stringMatching(/^Could not parse YAML/) },
        ]);
    }
    await checkRules(owner, guest, "After refusal");
    // Even if upload is unavailable, probe the independent endpoints after restart.
    const state = await owner.storageState();
    await owner.dispose();
    await guest.dispose();
    await site.restart();
    owner = await request.newContext({ ...options, storageState: state });
    guest = await request.newContext(options);
    await checkRules(owner, guest, "Reopened");
  } finally {
    try {
      await Promise.all([owner?.dispose(), guest?.dispose()]);
    } finally {
      await site.stop();
    }
  }
});
