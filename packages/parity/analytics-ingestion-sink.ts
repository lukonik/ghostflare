import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const visitor = "Mozilla/5.0 Chrome/144.0 Safari/537.36 ParityVisit-Ingestion";

export interface Hit {
  event: string;
  site: string;
  post: string;
  path: string;
  day: string;
}

export async function ingestionSink(origin: string, site: string, posts: Map<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), "parity-ingestion-"));
  const file = join(dir, "hits.sqlite");
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE hits (event TEXT PRIMARY KEY, site TEXT, post TEXT, path TEXT, day TEXT)");
  const insert = db.prepare("INSERT INTO hits VALUES (?, ?, ?, ?, ?)");
  const attempts: (Hit & { status: number })[] = [];
  let available = false;
  let preflights = 0;
  let invalid = 0;
  const server = createServer(async (request, response) => {
    const send = (status: number) => {
      response.writeHead(status, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "content-type,x-site-uuid",
        "Content-Type": "application/json",
      });
      response.end(status === 202 ? '{"successful_rows":1}' : "{}");
    };
    try {
      const headers = request.headers;
      if (
        request.url !== "/v0/events?name=analytics_events" ||
        headers.origin !== origin ||
        headers.cookie ||
        headers.authorization
      )
        throw new Error();
      if (request.method === "OPTIONS" && headers["access-control-request-method"] === "POST") {
        preflights++;
        return send(204);
      }
      if (
        request.method !== "POST" ||
        headers["content-type"] !== "application/json" ||
        headers["x-site-uuid"] !== site
      )
        throw new Error();
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 16384) throw new Error();
      }
      const { action, version, timestamp, payload } = JSON.parse(body);
      const hit = typeof payload === "string" ? JSON.parse(payload) : payload;
      const { event_id: event, post_uuid: post, pathname: path } = hit;
      if (
        action !== "page_hit" ||
        version !== "1" ||
        hit["user-agent"] !== visitor ||
        hit.site_uuid !== site ||
        hit.post_type !== "post" ||
        !posts.has(path) ||
        posts.get(path) !== post ||
        hit.href !== origin + path ||
        typeof event !== "string" ||
        !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(event) ||
        new Date(timestamp).toISOString() !== timestamp
      )
        throw new Error();
      const day = timestamp.slice(0, 10);
      const status = available ? 202 : 503;
      attempts.push({ event, site, post, path, day, status });
      if (available) insert.run(event, site, post, path, day);
      send(status);
    } catch {
      invalid++;
      send(422);
    }
  });
  const close = async () => {
    try {
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    } finally {
      db.close();
    }
  };
  try {
    await new Promise<void>((resolve, reject) =>
      server.once("error", reject).listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing ingestion port");
    return {
      endpoint: `http://127.0.0.1:${address.port}/v0/events`,
      attempts,
      stats: () => ({
        preflights,
        invalid,
        rows: db.prepare("SELECT count(*) AS n FROM hits").get()?.n,
      }),
      recover: () => {
        available = true;
      },
      async reopen() {
        await close();
        const reader = new DatabaseSync(file, { readOnly: true });
        try {
          return reader.prepare("SELECT * FROM hits ORDER BY rowid").all() as unknown as Hit[];
        } finally {
          reader.close();
        }
      },
      async dispose() {
        if (db.isOpen) await close();
        await rm(dir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await close();
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
