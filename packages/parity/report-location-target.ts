import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { DevConfig, MiniflareOptions } from "miniflare";
import { chromium, type Page } from "playwright";
import { expect, vi } from "vitest";
import { fixture } from "./fixture";
import { admin, openPage, worker } from "./member-helpers";
import { startMailCapture } from "./staff-mail";

export type Lookup = "refused" | "empty";
const fixturePath = "/parity/report-location-fixture.cjs";
const port = 28686;
const origin = `http://127.0.0.1:${port}`;

// No external interface, bridge, published ports, pulls or host trust changes.
export function locationGhost(lookup: Lookup) {
  const project = "ghostflare-location-" + randomUUID();
  const dir = mkdtempSync(join(tmpdir(), "ghostflare-location-"));
  const local = (file: string) => fileURLToPath(new URL(file, import.meta.url));
  const override = `services:
  ghost:
    ports: !reset []
    network_mode: none
    extra_hosts: ["get.geojs.io=127.0.0.1"]
    logging: {driver: "none"}
    environment:
      url: ${origin}
      LOCATION_LOOKUP: ${lookup}
      privacy__useStructuredData: "false"
      security__staffDeviceVerification: "true"
    command: ["node", "${fixturePath}", "start", "current/index.js"]
    volumes:
      - type: bind
        source: ${JSON.stringify(local("./report-location-fixture.cjs"))}
        target: ${fixturePath}
        read_only: true
      - type: bind
        source: ${JSON.stringify(local("./staff-mail.ts"))}
        target: /parity/staff-mail.ts
        read_only: true
      - type: bind
        source: ${JSON.stringify(dir)}
        target: /location
        read_only: true
`;
  function compose(...args: string[]) {
    return execFileSync(
      "docker",
      ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args],
      {
        cwd: local("../../reference/"),
        input: override,
        encoding: "utf8",
      },
    );
  }
  const relays = new Map<Socket, ChildProcess>();
  let id: string;
  const servers = [2368, 1026].map((destination) =>
    createServer((socket) => {
      const relay = spawn(
        "docker",
        ["exec", "-i", id, "node", fixturePath, "relay", String(destination)],
        { stdio: ["pipe", "pipe", "ignore"] },
      );
      relays.set(socket, relay);
      relay.stdin.on("error", () => socket.destroy());
      socket.on("error", () => relay.kill());
      socket.on("close", () => relay.stdin.end());
      relay.on("close", () => {
        relays.delete(socket);
        socket.destroy();
      });
      socket.pipe(relay.stdin);
      relay.stdout.pipe(socket);
    }),
  );
  return {
    origin,
    mailUrl: `http://127.0.0.1:${port + 1}/mail/`,
    async start() {
      if (lookup === "empty") {
        execFileSync(
          "openssl",
          [
            "req",
            "-x509",
            "-newkey",
            "ec",
            "-pkeyopt",
            "ec_paramgen_curve:prime256v1",
            "-nodes",
            "-days",
            "1",
            "-subj",
            "/CN=get.geojs.io",
            "-addext",
            "subjectAltName=DNS:get.geojs.io",
            "-keyout",
            "key.pem",
            "-out",
            "cert.pem",
          ],
          { cwd: dir, stdio: "ignore" },
        );
      }
      compose("up", "-d", "--wait", "--pull", "never");
      id = compose("ps", "-q", "ghost").trim();
      expect(id).toMatch(/^[a-f0-9]{64}$/);
      expect(
        execFileSync("docker", ["inspect", "-f", "{{.HostConfig.NetworkMode}}", id], {
          encoding: "utf8",
        }).trim(),
      ).toBe("none");
      for (const [i, server] of servers.entries()) {
        await new Promise<void>((resolve, reject) =>
          server.once("error", reject).listen(port + i, "127.0.0.1", resolve),
        );
      }
    },
    async state() {
      return JSON.parse(compose("exec", "-T", "ghost", "node", fixturePath, "state"));
    },
    async stop() {
      for (const server of servers) server.close();
      for (const [socket, relay] of relays) {
        socket.destroy();
        relay.kill();
      }
      try {
        compose("down", "--volumes", "--timeout", "1");
      } finally {
        rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
      }
    },
  };
}

// Keep the real bundle and local D1. Forward only the disposable mailbox.
const network = vi.hoisted(() => ({ mail: "", blocked: 0, sent: 0 }));
vi.mock(import("miniflare"), async (load) => {
  const mf = await load();
  return {
    ...mf,
    Miniflare: class extends mf.Miniflare {
      constructor(options: MiniflareOptions) {
        const outboundService: DevConfig["outboundService"] = {
          type: "fetcher",
          async handler(request) {
            if (request.method !== "POST" || request.url !== network.mail) {
              network.blocked++;
              return new mf.Response(null, { status: 451 });
            }
            network.sent++;
            const result = await fetch(network.mail, {
              method: "POST",
              body: await request.text(),
              redirect: "manual",
            });
            return new mf.Response(null, { status: result.status });
          },
        };
        super({
          ...options,
          cf: false,
          telemetry: { enabled: false },
          workers: options.workers.map((w) => ({ ...w, dev: { ...w.dev, outboundService } })),
        });
      }
    },
  };
});

async function locationWorker() {
  const { workerPublication } = await import("./worker-target");
  const mail = await startMailCapture();
  network.mail = mail.url;
  network.blocked = network.sent = 0;
  const site = await workerPublication({ STAFF_MAIL_URL: mail.url }).catch(async (error) => {
    await mail.stop();
    throw error;
  });
  return {
    origin: site.origin,
    mailUrl: mail.url,
    async state() {
      const { results: reports } = await site.db
        .prepare(
          "SELECT r.id,r.comment_id,r.member_id,c.status FROM comment_reports r JOIN comments c ON r.comment_id=c.id",
        )
        .all();
      expect(network.blocked, "Non-mail requests").toBe(0);
      expect(network.sent, "Local sign-in messages").toBe(2);
      return { reports };
    },
    async stop() {
      try {
        await site.stop();
      } finally {
        await mail.stop();
      }
    },
  };
}

export async function withLocation(
  lookup: Lookup,
  run: (site: {
    origin: string;
    staff: Page;
    password: string;
    mailUrl: string;
    openViewer: () => Promise<Page>;
    state: () => Promise<unknown>;
  }) => Promise<void>,
) {
  const site = worker ? await locationWorker() : locationGhost(lookup);
  try {
    if ("start" in site) await site.start();
    const browser = await chromium.launch({
      channel: "chrome",
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    });
    try {
      const openViewer = () => openPage(browser, site.origin);
      const staff = await openViewer();
      const password = randomUUID();
      const setup = await staff.request.post(admin + "authentication/setup/", {
        data: {
          setup: [{ email: fixture.email, password, name: fixture.name, blogTitle: fixture.site }],
        },
      });
      expect(setup.status()).toBe(201);
      await run({ ...site, staff, password, openViewer });
    } finally {
      await browser.close();
    }
  } finally {
    await site.stop();
  }
}
