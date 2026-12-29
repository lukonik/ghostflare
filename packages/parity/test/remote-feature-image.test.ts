import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { request, type APIRequestContext } from "playwright";
import { assert, expect, test } from "vitest";
import { adminClientCall } from "../admin-client-helpers";
import { fixture } from "../fixture";
import { buildLexicalParagraph } from "../host/lexical";
import { workerPublication } from "../worker-target";

const admin = "/ghost/api/admin/";
const posts = admin + "posts/";
const media = "http://127.0.0.1:28496";
const worker = process.env.PARITY_WORKER === "1";
const strict = !worker || import.meta.env.MODE === "remote-feature";
const file = {
  name: "ferry.png",
  mimeType: "image/png",
  buffer: readFileSync(new URL("../ferry.png", import.meta.url)),
};

// Ghost's loopback is inside the disposable container. Run the counter there,
// with only the publication port exposed, and inspect it from the same namespace.
function reference() {
  const project = "ghostflare-feature-" + randomUUID();
  const origin = "http://127.0.0.1:28495";
  function compose(...args: string[]) {
    return execFileSync(
      "docker",
      ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args],
      {
        cwd: fileURLToPath(new URL("../../../reference/", import.meta.url)),
        input: `services:
  ghost:
    ports: !override ["127.0.0.1:28495:2368"]
    environment:
      url: ${origin}
`,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
  }
  return {
    origin,
    start() {
      compose("up", "-d", "--pull", "never", "--wait");
      compose(
        "exec",
        "-d",
        "ghost",
        "node",
        "-e",
        `
        let count = 0;
        require("node:http").createServer((req, res) => {
          if (req.url !== "/count") count++;
          res.end(String(count));
        }).listen(28496, "127.0.0.1");
      `,
      );
    },
    count(probe = false) {
      return Number(
        compose(
          "exec",
          "-T",
          "ghost",
          "node",
          "-e",
          `fetch("${media}/${probe ? "probe" : "count"}").then(r => r.text()).then(console.log)`,
        ).toString(),
      );
    },
    stop: () => compose("down", "--volumes"),
  };
}

type Feature = { feature_image: string | null; feature_image_alt: string | null };
type Draft = Feature & {
  id: string;
  title: string;
  lexical: string;
  html: string;
  status: string;
  updated_at: string;
};

async function compare(owner: APIRequestContext, origin: string) {
  const upload = await owner.post(admin + "images/upload/", { multipart: { file } });
  expect(upload.status()).toBe(201);
  const src: string = (await upload.json()).images[0].url;
  expect(new URL(src).origin).toBe(origin);
  expect(src).toBe(origin + new URL(src).pathname);
  expect((await owner.get(src)).status()).toBe(200);
  const local = { feature_image: src, feature_image_alt: "Morning crossing" };
  const first = { feature_image: media + new URL(src).pathname, feature_image_alt: "Blue ferry" };
  const second = {
    feature_image: media + "/content/images/2026/12/sunset.jpg",
    feature_image_alt: 'Port at "dawn" & sunset',
  };
  const clear = { feature_image: null, feature_image_alt: null };
  async function drafts() {
    const response = await owner.get(posts + "?filter=status:draft&limit=all");
    expect(response.status()).toBe(200);
    const result = await response.json();
    return result.meta.pagination.total as number;
  }
  async function read(id: string): Promise<Draft> {
    const response = await owner.get(posts + id + "/?formats=lexical,html");
    expect(response.status()).toBe(200);
    const result = await response.json();
    expect(result.posts).toHaveLength(1);
    expect(result.posts[0].id).toBe(id);
    return result.posts[0];
  }

  async function save(stage: string, fields: Feature, prior?: Draft) {
    const count = await drafts();
    const title = prior?.title ?? stage;
    const lexical = buildLexicalParagraph(fixture.body);
    const response = prior
      ? await owner.put(posts + prior.id + "/?formats=lexical,html", {
          data: { posts: [{ updated_at: prior.updated_at, ...fields }] },
        })
      : await owner.post(posts + "?formats=lexical,html", {
          data: { posts: [{ title, status: "draft", lexical, ...fields }] },
        });
    const expected = prior ? 200 : 201;
    const remote = fields === first || fields === second;
    const refused = remote && !strict;
    expect.soft(response.status(), stage).toBe(refused ? 422 : expected);
    const result = await response.json();
    if (response.status() === 422 && remote) {
      expect(result.errors).toMatchObject([
        { type: "ValidationError", message: "Select an image uploaded to this publication." },
      ]);
      expect(await drafts(), stage).toBe(count);
      if (prior) expect(await read(prior.id), stage).toEqual(prior);
      return;
    }
    expect(response.status(), stage).toBe(expected);
    expect(await drafts(), stage).toBe(count + (prior ? 0 : 1));
    expect(result.posts).toHaveLength(1);
    const saved: Draft = result.posts[0];
    const expectedDraft = {
      id: prior?.id ?? saved.id,
      title,
      lexical,
      html: fixture.html,
      status: "draft",
      ...fields,
    };
    expect(saved, stage).toMatchObject(expectedDraft);
    expect(saved.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const fresh = await read(saved.id);
    const observed =
      import.meta.env.MODE === "changed" && stage === "Local creation"
        ? { ...fresh, feature_image: media + "/different.jpg" }
        : fresh;
    expect.soft(observed, stage).toMatchObject({ ...expectedDraft, updated_at: saved.updated_at });
    return fresh;
  }

  const created = await save("Remote creation", first);
  const control = await save("Local creation", local);
  assert(control);
  const edited = await save("Remote edit", first, control);
  const replaced = await save("Remote replacement", second, edited ?? control);
  if (strict) {
    expect.soft(Boolean(created), "Remote draft created").toBe(true);
    expect
      .soft(Boolean(edited && replaced), "Remote feature replaced on the edited draft")
      .toBe(true);
    expect.soft(Boolean(edited || replaced), "Remote feature available to clear").toBe(true);
  }
  await save("Clear feature", clear, replaced ?? edited ?? control);
}

test("Owner can save a second-origin draft feature and alt without fetching the image", async () => {
  let requests = 0;
  const counter = createServer((_req, res) => {
    requests++;
    res.end();
  });
  const site = worker ? await workerPublication() : reference();
  let staff: APIRequestContext | undefined;
  try {
    if ("start" in site) site.start();
    else
      await new Promise<void>((resolve, reject) => {
        counter.once("error", reject).listen(28496, "127.0.0.1", resolve);
      });
    const count = () => ("count" in site ? site.count() : requests);
    if ("count" in site) {
      await expect.poll(() => site.count()).toBe(0);
      expect(site.count(true)).toBe(1);
    } else await (await fetch(media + "/probe")).text();
    expect(count()).toBe(1);
    const owner = await request.newContext({
      baseURL: site.origin,
      extraHTTPHeaders: { Origin: site.origin },
      maxRedirects: 0,
    });
    staff = owner;
    const password = randomUUID();
    const { name, email, site: blogTitle } = fixture;
    const setup = await adminClientCall("Set up the publication", () =>
      owner.post(admin + "authentication/setup/", {
        data: { setup: [{ blogTitle, name, email, password }] },
      }),
    );
    expect(setup.status()).toBe(201);
    const session = await adminClientCall("Sign in as Owner", () =>
      owner.post(admin + "session/", { data: { username: email, password } }),
    );
    expect(session.status()).toBe(201);
    await compare(owner, site.origin);
    expect(count(), "Requests to the second origin (one control probe)").toBe(1);
  } finally {
    try {
      await staff?.dispose();
    } finally {
      if (counter.listening) await counter[Symbol.asyncDispose]();
      await site.stop();
    }
  }
});
