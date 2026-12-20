import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Use the exact Miniflare and workerd installed for the workspace's Wrangler.
const workspace = createRequire(new URL("../../apps/worker/package.json", import.meta.url));
const wrangler = createRequire(workspace.resolve("wrangler"));
const { Miniflare } = wrangler("miniflare");
const ts = workspace("typescript");
const { config, error } = ts.readConfigFile(
  fileURLToPath(new URL("../../apps/worker/wrangler.jsonc", import.meta.url)),
  ts.sys.readFile,
);
assert.ifError(error);
const { compatibility_date, compatibility_flags } = config;

const script = `
    import { mkdir, writeFile, readFile } from "node:fs/promises";

    async function attempt(operation) {
      try {
        return await operation();
      } catch (error) {
        return error.code || error.name;
      }
    }

    export default {
      async fetch() {
        return Response.json({
          scratch: await attempt(async () => {
            await writeFile("/tmp/probe", "ok");
            return readFile("/tmp/probe", "utf8");
          }),
          imageDirectory: await attempt(async () => {
            await mkdir("/var/lib/ghost/content/images", { recursive: true });
            return "ok";
          }),
          runtimeCompilation: await attempt(() => new Function('return "ok"')()),
        });
      }
    };
  `;
const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: "ghostflare-probe",
        compatibilityDate: compatibility_date,
        compatibilityFlags: compatibility_flags,
        manifest: {
          mainModule: "probe.mjs",
          modules: { "probe.mjs": { type: "esm", contents: script } },
        },
      },
    },
  ],
});

try {
  const response = await runtime.dispatchFetch("http://localhost/");
  assert.equal(response.status, 200);
  const results = await response.json();
  console.log({
    workerd: wrangler("workerd/package.json").version,
    compatibility_date,
    compatibility_flags,
    results,
  });
  assert.equal(results.scratch, "ok");
} finally {
  await runtime.dispose();
}
