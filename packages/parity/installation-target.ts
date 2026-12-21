import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { unstable_dev } from "wrangler";
import { localPort } from "./worker-target";

const server = fileURLToPath(new URL("../../apps/worker/dist/server/", import.meta.url));
const config = join(server, "wrangler.json");
const wrangler = createRequire(import.meta.url).resolve("wrangler");

// Use the shipped bindings and Wrangler's migration ledger, with a separate
// persistence root per publication. Only a restart may reuse that state.
export async function installedWorker() {
  const { main } = JSON.parse(await readFile(config, "utf8"));
  const port = await localPort();
  const origin = "http://127.0.0.1:" + port;
  const results = fileURLToPath(new URL("./test-results/", import.meta.url));
  await mkdir(results, { recursive: true });
  const directory = await mkdtemp(join(results, "installation-"));
  const persistTo = join(directory, "state");
  const envFile = join(directory, ".env");
  let worker: Awaited<ReturnType<typeof unstable_dev>> | undefined;

  async function start() {
    await promisify(execFile)(
      process.execPath,
      [
        wrangler,
        "d1",
        "migrations",
        "apply",
        "DB",
        "--local",
        "--config",
        config,
        "--persist-to",
        persistTo,
        "--env-file",
        envFile,
      ],
      { env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
    );
    worker = await unstable_dev(join(server, main), {
      config,
      local: true,
      ip: "127.0.0.1",
      port,
      persistTo,
      envFiles: [envFile],
      logLevel: "error",
      experimental: { disableDevRegistry: true, disableExperimentalWarning: true },
    });
  }

  async function stop() {
    try {
      await worker?.stop();
    } finally {
      await rm(directory, { recursive: true, force: true, maxRetries: 5 });
    }
  }

  try {
    const secret = randomBytes(32).toString("hex");
    await writeFile(envFile, `ADMIN_ORIGIN=${origin}\nBETTER_AUTH_SECRET=${secret}\n`, {
      mode: 0o600,
    });
    await start();
    return {
      origin,
      async restart() {
        await worker?.stop();
        worker = undefined;
        await start();
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
