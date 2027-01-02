import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { request } from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { startMailCapture } from "../staff-mail";

const setup = "/ghost/api/admin/authentication/setup/";
const description = "Evening ferry notes";
const welcome = [{ to: fixture.email, subject: "Your New Ghost Site" }];
const worker = process.env.PARITY_WORKER === "1";
const differences = worker && import.meta.env.MODE !== "strict";
const expectedInbox = differences ? [] : welcome;

// Keep the inbox running across restart without registering a scheduled newsletter.
function emptyGhost(port: number) {
  const project = "setup-" + randomUUID();
  const origin = "http://127.0.0.1:" + port;
  const script = fileURLToPath(new URL("../staff-mail.ts", import.meta.url));
  const input = `services:
  ghost:
    ports: !reset []
    network_mode: service:mailbox
    environment:
      url: ${origin}
  mailbox:
    extends: { file: compose.yaml, service: ghost }
    ports: !override ["127.0.0.1:${port}:2368", "127.0.0.1:${port + 1}:1026"]
    volumes: !override
      - {type: bind, source: ${JSON.stringify(script)}, target: /parity/staff-mail.ts, read_only: true}
    environment:
      PARITY_STAFF_SMTP: "1"
    entrypoint: ["node", "/parity/staff-mail.ts"]
    command: []
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:1026/mail/').then(r => process.exit(r.ok ? 0 : 1))"]
`;
  function compose(...args: string[]) {
    execFileSync("docker", ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args], {
      cwd: fileURLToPath(new URL("../../../reference/", import.meta.url)),
      input,
    });
  }
  return {
    origin,
    mailUrl: `http://127.0.0.1:${port + 1}/mail/`,
    start: () => compose("up", "-d", "--wait"),
    restart: () => compose("up", "-d", "--no-deps", "--force-recreate", "--wait", "ghost"),
    stop: () => compose("down", "--volumes"),
  };
}

async function emptyWorker() {
  const { workerPublication } = await import("../worker-target");
  const mail = await startMailCapture();
  try {
    const worker = await workerPublication({ STAFF_MAIL_URL: mail.url }, false, false, false, true);
    return {
      origin: worker.origin,
      mailUrl: mail.url,
      restart: worker.restart,
      async stop() {
        try {
          await worker.stop();
        } finally {
          await mail.stop();
        }
      },
    };
  } catch (error) {
    await mail.stop();
    throw error;
  }
}

async function read(url: string) {
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000) });
  expect(response.status, new URL(url).pathname).toBe(200);
  return response.json();
}

const admin = "/ghost/api/admin/";

for (const value of ["#2376ab", undefined]) {
  test(
    value ? "Custom setup accent" : "Omitted setup accent",
    async () => {
      expect(process.env.PARITY_TARGET).toBeUndefined();
      const target = worker ? await emptyWorker() : emptyGhost(28160);
      const { origin, mailUrl } = target;
      const owner = {
        name: fixture.name,
        email: fixture.email,
        password: randomUUID(),
        blogTitle: fixture.site,
        description,
      };
      async function submit(accentColor: string | undefined, blogTitle: string = fixture.site) {
        const response = await fetch(origin + setup, {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(30000),
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify({ setup: [{ ...owner, blogTitle, accentColor }] }),
        });
        const body = await response.json();
        return { status: response.status, user: body.users?.[0] };
      }
      async function inbox() {
        const mail: { to: string; subject: string }[] = await read(mailUrl);
        return mail.map(({ to, subject }) => ({ to, subject }));
      }
      async function configured() {
        return (await read(origin + setup)).setup[0].status;
      }
      const staff = await request.newContext({
        baseURL: origin,
        extraHTTPHeaders: { Origin: origin },
      });
      async function check(step: string, id: string) {
        expect(await configured(), step).toBe(true);
        const me = await staff.get(admin + "users/me/", { maxRedirects: 0 });
        expect(me.status(), step).toBe(200);
        const user = (await me.json()).users[0];
        expect(
          user.id === id && user.email === fixture.email && user.name === fixture.name,
          step,
        ).toBe(true);
        const response = await staff.get(admin + "settings/?group=site", { maxRedirects: 0 });
        expect(response.status(), step).toBe(200);
        const settings: { key: string; value: unknown }[] = (await response.json()).settings;
        const { site } = await read(origin + admin + "site/");
        const expected = { title: fixture.site, description };
        const observed = Object.fromEntries(settings.map(({ key, value }) => [key, value]));
        expect({ title: observed.title, description: observed.description }, step).toEqual(
          expected,
        );
        expect({ title: site.title, description: site.description }, step).toEqual(expected);
        const color = differences ? undefined : (value ?? "#FF1A75");
        const saved =
          import.meta.env.MODE === "changed-color" && step === "after restart"
            ? "#aaaaaa"
            : observed.accent_color;
        expect.soft(saved, "Saved accent " + step).toBe(color);
        expect.soft(site.accent_color, "Public accent " + step).toBe(color);
        expect.soft(await inbox(), "Welcome mail " + step).toEqual(expectedInbox);
      }
      try {
        if ("start" in target) target.start();
        expect(await configured()).toBe(false);
        expect(await inbox()).toEqual([]);
        const accepted = await submit(value);
        expect(accepted.status).toBe(201);
        expect(accepted.user.email === fixture.email).toBe(true);
        expect(accepted.user.id).toBeTruthy();
        for (let attempt = 0; attempt < 30 && !(await inbox()).length; attempt++) {
          await delay(100);
        }
        const session = await staff.post(admin + "session/", {
          data: { username: fixture.email, password: owner.password },
          maxRedirects: 0,
        });
        expect(session.status()).toBe(201);
        await check("after setup", accepted.user.id);
        const repeat = await submit("#445566", "Replacement");
        const refusal = import.meta.env.MODE === "changed-refusal" ? 201 : repeat.status;
        expect.soft(refusal, "Repeated setup").toBe(403);
        await check("after repeated setup", accepted.user.id);
        await target.restart();
        await check("after restart", accepted.user.id);
      } finally {
        try {
          await staff.dispose();
        } finally {
          await target.stop();
        }
      }
    },
    150000,
  );
}
