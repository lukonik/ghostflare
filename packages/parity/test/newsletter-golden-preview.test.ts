import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import type { DevConfig, MiniflareOptions } from "miniflare";
import { assert, expect, test, vi } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import { workerPublication } from "../worker-target";

const worker = process.env.PARITY_WORKER === "1";
const mode = import.meta.env.MODE;

// The fixture contains third-party assets. Keep the original Worker bundle,
// but replace its outbound network with a local refusal in this test only.
const seal = vi.hoisted(() => ({
  calls: 0,
  verify: undefined as undefined | (() => Promise<number>),
}));
vi.mock(import("miniflare"), async (load) => {
  const mf = await load();
  return {
    ...mf,
    Miniflare: class extends mf.Miniflare {
      constructor(options: MiniflareOptions) {
        const outboundService: DevConfig["outboundService"] = {
          type: "fetcher",
          handler() {
            seal.calls++;
            return new mf.Response(null, { status: 451 });
          },
        };
        const probe = {
          name: "outbound-check",
          compatibilityDate: "2026-01-01",
          manifest: {
            mainModule: "check.js",
            modules: {
              "check.js": {
                type: "esm" as const,
                contents: "export default { fetch(request) { return fetch(request.url); } }",
              },
            },
          },
        };
        super({
          ...options,
          cf: false,
          telemetry: { enabled: false },
          workers: [
            ...options.workers.map((w) => ({ ...w, dev: { ...w.dev, outboundService } })),
            { config: probe, dev: { outboundService } },
          ],
        });
        seal.verify = async () => {
          const check = await this.getWorker(probe.name);
          return (await check.fetch(await this.ready)).status;
        };
      }
    },
  };
});

// No host port, network adapter or registry pull. Send requests on the
// container's own loopback with all request data on stdin.
function isolatedGhost() {
  const project = "ghostflare-golden-" + randomUUID();
  function compose(...args: string[]) {
    return execFileSync(
      "docker",
      ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args],
      {
        cwd: fileURLToPath(new URL("../../../reference/", import.meta.url)),
        input: "services:\n  ghost:\n    ports: !reset []\n    network_mode: none\n",
        encoding: "utf8",
      },
    );
  }
  let id: string;
  return {
    origin: "http://127.0.0.1:2368",
    start() {
      compose("up", "-d", "--wait", "--pull", "never");
      id = compose("ps", "-q", "ghost").trim();
      assert.match(id, /^[0-9a-f]{64}$/);
      const network = execFileSync("docker", ["inspect", "-f", "{{.HostConfig.NetworkMode}}", id], {
        encoding: "utf8",
      });
      expect(network.trim()).toBe("none");
    },
    send(url: string, init: RequestInit) {
      const request = [
        'import fs from "node:fs";',
        'const {url, init} = JSON.parse(fs.readFileSync(0, "utf8"));',
        "const response = await fetch(url, init);",
        "console.log(JSON.stringify({status: response.status, cookies: response.headers.getSetCookie(), body: await response.text()}));",
      ].join("\n");
      return JSON.parse(
        execFileSync("docker", ["exec", "-i", id, "node", "--input-type=module", "-e", request], {
          input: JSON.stringify({ url, init }),
          encoding: "utf8",
        }),
      ) as { status: number; cookies: string[]; body: string };
    },
    stop() {
      compose("down", "--volumes");
    },
  };
}

function goldenPost() {
  const root =
    process.env.PARITY_GHOST_ROOT ??
    fileURLToPath(new URL("../../../upstream/ghost/", import.meta.url));
  const path = "ghost/test/utils/fixtures/email-service/golden-post.json";
  const post = JSON.parse(readFileSync(join(root, path), "utf8"));
  // Pin the exact CLI payload independent of checkout line endings.
  expect(createHash("sha256").update(JSON.stringify(post)).digest("hex")).toBe(
    "4592778c5e2fcaece1200e3a17fa9d4f7f820e7d236b1ce23ccdd1bbc5f2420f",
  );
  return post;
}

type Preview = { html: string; plaintext: string };

function checkPreview(preview: Preview, free: boolean, paidOnly: boolean) {
  const nodes = goldenPost().root.children;
  const normalize = (value: string) =>
    value
      .replace(/&#(?:39|x27);|&apos;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
  const accessible = !free || !paidOnly;
  for (const kind of ["html", "plaintext"] as const) {
    const source = preview[kind];
    const body = normalize(kind === "html" ? source.replace(/<[^>]*>/g, " ") : source);
    for (const index of [3, 4]) {
      const { tag, children } = nodes[index];
      const heading = normalize(children[0].text);
      const headings =
        kind === "html"
          ? [...source.matchAll(new RegExp("<" + tag + "\\b[^>]*>(.*?)</" + tag + ">", "gis"))].map(
              (match) => normalize(match[1].replace(/<[^>]*>/g, "")),
            )
          : source.split("\n").map(normalize);
      if (mode === "changed-heading" && free && !paidOnly && kind === "html" && index === 3)
        headings[headings.indexOf(heading)] = "changed";
      expect.soft(headings.includes(heading), kind + " " + tag).toBe(true);
    }
    const has = (text: string) => {
      assert(normalize(text));
      return body.includes(normalize(text));
    };
    expect.soft(has(nodes[0].children[0].text), kind + " opening").toBe(true);
    // The fixture's free-only CTA has no button. Its paragraph is the marker.
    expect.soft(has(nodes[12].html.replace(/<[^>]*>/g, "")), kind + " free CTA").toBe(free);
    const button = normalize(nodes[14].buttonText);
    const observed =
      mode === "changed-audience" && free && paidOnly && kind === "plaintext"
        ? body + " " + button
        : body;
    expect.soft(observed.includes(button), kind + " button after paywall").toBe(accessible);
    expect.soft(has(nodes[25].children[0].text), kind + " later paragraph").toBe(accessible);
    expect.soft(has("Become a paid member"), kind + " paywall").toBe(!accessible);
  }
}

test("Contributor golden draft previews keep headings, audience and cleanup", async () => {
  const site = worker ? await workerPublication() : isolatedGhost();
  let cookie = "";
  async function api(path: string, method = "GET", data?: object, guest = false) {
    const url = site.origin + "/ghost/api/admin/" + path;
    const init: RequestInit = {
      method,
      redirect: "manual",
      headers: {
        Origin: site.origin,
        "Content-Type": "application/json",
        ...(!guest && cookie && { Cookie: cookie }),
      },
      body: data && JSON.stringify(data),
    };
    const response = "send" in site ? site.send(url, init) : await fetch(url, init);
    const cookies = "cookies" in response ? response.cookies : response.headers.getSetCookie();
    if (!guest && cookies.length) cookie = cookies.map((value) => value.split(";")[0]).join("; ");
    const raw = "cookies" in response ? response.body : await response.text();
    // Ghost returns a plain Created status token when setting the Owner cookie.
    return {
      status: response.status,
      data: raw && path !== "session/" ? JSON.parse(raw) : undefined,
    };
  }

  async function ids() {
    const result = await api("posts/?limit=all");
    expect(result.status).toBe(200);
    return result.data.posts.map((post: { id: string }) => post.id).sort() as string[];
  }

  try {
    if ("start" in site) site.start();
    else {
      expect(await seal.verify?.()).toBe(451);
      expect(seal.calls).toBe(1);
    }
    const { name, email, site: blogTitle } = fixture;
    const password = randomUUID();
    expect(
      (
        await api("authentication/setup/", "POST", {
          setup: [{ name, email, blogTitle, password }],
        })
      ).status,
    ).toBe(201);
    expect((await api("session/", "POST", { username: email, password })).status).toBe(201);
    const before = await ids();
    // The CLI uses a development token. Exercise its draft, preview and
    // finally-delete sequence as an ordinary disposable Owner, without god_mode.
    async function previewDraft(segment: string, simulateFailure = false) {
      const control = segment === "invalid" || simulateFailure;
      const title = "Golden Email Preview (temp)";
      const lexical = control
        ? content("A temporary newsletter.").lexical
        : JSON.stringify(goldenPost());
      const created = await api("posts/", "POST", { posts: [{ title, status: "draft", lexical }] });
      expect
        .soft(created.status, segment + " draft")
        .toBe(worker && !control && mode !== "strict" ? 422 : 201);
      if (created.status === 422 && !control) {
        const error = created.data.errors[0];
        const observed =
          mode === "changed-refusal" && segment === "status:free" ? "Changed" : error.type;
        expect(observed, "Golden refusal").toBe("ValidationError");
        expect(error.property).toBe("lexical");
        expect(error.context).toBe("Invalid lexical structure.");
        expect(created.data.posts === undefined).toBe(true);
        expect(await ids()).toEqual(before);
        return;
      }
      const { id } = created.data.posts[0];
      assert.match(id, /^[0-9a-f]{24}$/);
      const path = "posts/" + id + "/";
      const preview = "email_previews/" + path + "?memberSegment=" + encodeURIComponent(segment);
      try {
        const read = await api(path + "?formats=lexical");
        expect(read.status).toBe(200);
        const [saved] = read.data.posts;
        expect(saved.status).toBe("draft");
        expect(saved.visibility).toBe("public");
        expect(
          isDeepStrictEqual(JSON.parse(saved.lexical), JSON.parse(lexical)),
          "Exact draft tree",
        ).toBe(true);
        const denied = await api(
          control ? preview.replace("invalid", "status%3Afree") : preview,
          "GET",
          undefined,
          true,
        );
        expect(denied.status).toBe(403);
        expect(denied.data.errors[0].type).toBe("NoPermissionError");
        expect(denied.data.email_previews === undefined).toBe(true);
        const response = await api(preview);
        // Match the CLI test's simulated 500 on a supported draft. Verify the
        // real endpoint separately before changing only the client's copy.
        if (simulateFailure) expect(response.status).toBe(200);
        const result = simulateFailure ? { ...response, status: 500 } : response;
        if (segment === "invalid") {
          expect(result.status).toBe(422);
          expect(result.data.errors[0].type).toBe("ValidationError");
        }
        if (result.status !== 200) throw new Error(`Preview failed (${result.status})`);
        checkPreview(result.data.email_previews[0], segment === "status:free", false);
        // The CLI leaves visibility public. Exercise the same payload with
        // paid access too, so the paywall marker actually gates the button.
        const edited = await api(path, "PUT", {
          posts: [{ updated_at: saved.updated_at, visibility: "paid" }],
        });
        expect(edited.status).toBe(200);
        expect(edited.data.posts[0].visibility).toBe("paid");
        const gated = await api(preview);
        expect(gated.status).toBe(200);
        checkPreview(gated.data.email_previews[0], segment === "status:free", true);
      } finally {
        expect((await api(path, "DELETE")).status).toBe(204);
        expect((await api(path)).status).toBe(404);
        expect(await ids()).toEqual(before);
      }
    }
    // As in tools/gx/test/golden-email.test.ts, a failed request must unwind
    // through the same cleanup path. Use a real rejection on a supported draft.
    await expect(previewDraft("invalid")).rejects.toThrow("Preview failed (422)");
    await expect(previewDraft("status:free", true)).rejects.toThrow("Preview failed (500)");
    await previewDraft("status:free");
    await previewDraft("status:-free");
  } finally {
    await site.stop();
    if (worker) expect(seal.calls, "Only the local transport probe").toBe(1);
  }
});
