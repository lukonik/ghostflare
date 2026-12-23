import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { unstable_splitSqlQuery } from "wrangler";

const app = fileURLToPath(new URL("../../apps/worker/", import.meta.url));
const server = join(app, "dist/server");

export async function localPort() {
  await using socket = createServer();
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject).listen(0, "127.0.0.1", resolve);
  });
  const address = socket.address();
  if (!address || typeof address === "string") throw new Error("Missing local port");
  return address.port;
}

// Run Vite's entire output, including lazy routes, on disposable local bindings.
export async function workerPublication(
  settings: Record<string, string> = {},
  secondReader = false,
  controlClock = false,
  https = false,
) {
  const port = await localPort();
  const origin = (https ? "https" : "http") + "://127.0.0.1:" + port;
  const config = JSON.parse(readFileSync(join(server, "wrangler.json"), "utf8"));
  const entry = config.main;
  const chunks = readdirSync(server, { recursive: true, encoding: "utf8" }).filter(
    (name) => name.endsWith(".js") && name !== entry,
  );
  const bindings = {
    ...settings,
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
    ADMIN_ORIGIN: origin,
  };
  const queue = (
    config.queues?.producers as { binding: string; queue: string }[] | undefined
  )?.find(({ binding }) => binding === "NEWSLETTER_QUEUE");
  const consumer = config.queues?.consumers?.find(
    ({ queue: queueName }: { queue: string }) => queueName === queue?.queue,
  );
  if (settings.BULK_MAIL_URL && (!queue || !consumer)) {
    throw new Error("Missing the Worker newsletter Queue configuration");
  }
  const worker = new Miniflare({
    host: "127.0.0.1",
    unsafeTriggerHandlers: controlClock,
    https,
    port,
    workers: (secondReader ? [config.name, "reader"] : [config.name]).map((name) => ({
      config: {
        name,
        compatibilityDate: config.compatibility_date,
        compatibilityFlags: config.compatibility_flags,
        manifest: {
          mainModule: entry,
          modules: Object.fromEntries(
            [entry, ...chunks].map((path) => [
              path.replaceAll("\\", "/"),
              { type: "esm", contents: readFileSync(join(server, path), "utf8") },
            ]),
          ),
        },
        assets: { directory: join(server, config.assets.directory), hasUserWorker: true },
        triggers:
          consumer && settings.BULK_MAIL_URL && name === config.name
            ? [
                {
                  type: "queue",
                  name: consumer.queue,
                  maxBatchSize: consumer.max_batch_size,
                  maxBatchTimeout: consumer.max_batch_timeout,
                  maxRetries: consumer.max_retries,
                },
              ]
            : [],
        env: {
          DB: { type: "d1", id: "publication" },
          THEMES: { type: "r2", name: "themes" },
          MEDIA: { type: "r2", name: "media" },
          IMAGES: { type: "images" },
          ...(queue && settings.BULK_MAIL_URL
            ? { [queue.binding]: { type: "queue", name: queue.queue } }
            : {}),
          ...Object.fromEntries(
            Object.entries(bindings).map(([name, value]) => [name, { type: "text", value }]),
          ),
        },
      },
    })),
  });
  try {
    await worker.ready;
    const db = await worker.getD1Database("DB", config.name);
    const directory = fileURLToPath(new URL("../database/migrations/", import.meta.url));
    for (const file of readdirSync(directory)
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync(join(directory, file), "utf8");
      await db.batch(unstable_splitSqlQuery(sql).map((statement) => db.prepare(statement)));
    }
    const reader = secondReader ? await worker.getWorker("reader") : undefined;
    async function tick(time: number, _slot: number, copies: number) {
      const [cron] = config.triggers.crons;
      if (cron !== "* * * * *") throw new Error("Expected a one-minute Cron Trigger");
      const params = new URLSearchParams({ cron, time: String(time) });
      await Promise.all(
        Array.from({ length: copies }, async () => {
          const response = await fetch(origin + "/cdn-cgi/local/scheduled?" + params);
          if (!response.ok || (await response.text()) !== "ok")
            throw new Error("Worker Cron failed");
        }),
      );
    }
    const replayNewsletter = async (emailId: string) => {
      const producer = await worker.getQueueProducer<{ emailId: string }>(
        "NEWSLETTER_QUEUE",
        config.name,
      );
      await producer.send({ emailId });
    };
    return { origin, reader, tick, db, replayNewsletter, stop: () => worker.dispose() };
  } catch (error) {
    await worker.dispose();
    throw error;
  }
}
