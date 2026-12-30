import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { startMailCapture } from "../staff-mail";

const setup = "/ghost/api/admin/authentication/setup/";
const description = "a".repeat(200);
const welcome = [{ to: fixture.email, subject: "Your New Ghost Site" }];
const worker = process.env.PARITY_WORKER === "1";
const expectedInbox = worker && import.meta.env.MODE !== "strict" ? [] : welcome;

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

const boundary = "a".repeat(199);
const defaultDescription = "Thoughts, stories and ideas.";
const cases = [
  { name: "Reject 201 characters then retry setup", value: description, retry: true },
  { name: "Trim before setup on a fresh site", value: description },
  { name: "Count a surrogate pair as one character", value: boundary + "🚢", retry: true },
  { name: "Count a presentation sequence as one character", value: boundary + "❤️", retry: true },
  { name: "Use the default for an omitted description", value: undefined },
  { name: "Use the default for a null description", value: null },
  { name: "Use the default for a blank description", value: "  " },
];

for (const { name, value, retry } of cases) {
  test(
    name,
    async () => {
      expect(process.env.PARITY_TARGET).toBeUndefined();
      const target = worker ? await emptyWorker() : emptyGhost(retry ? 28286 : 28288);
      const { origin, mailUrl } = target;
      const owner = {
        name: fixture.name,
        email: fixture.email,
        password: randomUUID(),
        blogTitle: fixture.site,
      };
      async function submit(value: string | null | undefined, blogTitle: string = fixture.site) {
        const response = await fetch(origin + setup, {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(30000),
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify({ setup: [{ ...owner, blogTitle, description: value }] }),
        });
        const body = await response.json();
        if (response.status === 201) {
          // A welcome message can arrive after the setup response.
          for (let attempt = 0; attempt < 30 && !(await inbox()).length; attempt++) {
            await delay(100);
          }
        }
        return {
          status: response.status,
          property: body.errors?.[0]?.property,
          email: body.users?.[0]?.email,
        };
      }
      async function inbox() {
        const mail: { to: string; subject: string }[] = await read(mailUrl);
        return mail.map(({ to, subject }) => ({ to, subject }));
      }
      async function state() {
        const { site } = await read(origin + "/ghost/api/admin/site/");
        return {
          configured: (await read(origin + setup)).setup[0].status,
          title: site.title,
          description: site.description,
        };
      }
      async function checkWelcome(step: string) {
        expect.soft(await inbox(), "Welcome mail " + step).toEqual(expectedInbox);
      }
      try {
        if ("start" in target) target.start();
        const initial = await state();
        expect(initial.configured).toBe(false);
        expect(await inbox()).toEqual([]);
        const accepted = { status: 201, property: undefined, email: fixture.email };
        const expected = {
          configured: true,
          title: fixture.site,
          description: value?.trim() || defaultDescription,
        };
        if (retry && value) {
          const invalid = await submit(value + "a");
          const observed =
            import.meta.env.MODE === "changed-validation"
              ? { ...invalid, property: "body.setup.0.blogTitle" }
              : invalid;
          expect.soft(observed, "Oversized description").toStrictEqual({
            status: 422,
            property: "body.setup.0.description",
            email: undefined,
          });
          expect.soft(await state(), "After invalid setup").toEqual(initial);
          expect.soft(await inbox(), "After invalid setup").toEqual([]);
        }
        const valid = await submit(value ? value + " " : value);
        expect.soft(valid, "Trim before validation").toStrictEqual(accepted);
        expect.soft(await state(), "After setup").toEqual(expected);
        await checkWelcome("after setup");
        const repeat = await submit("Overwrite", "Replacement");
        expect.soft(repeat.status, "Repeated setup").toBe(403);
        expect.soft(await state(), "After repeated setup").toEqual(expected);
        await checkWelcome("after repeated setup");
        await target.restart();
        const saved = await state();
        const persisted =
          import.meta.env.MODE === "changed-persistence"
            ? { ...saved, description: "Changed" }
            : saved;
        expect.soft(persisted, "After restart").toEqual(expected);
        await checkWelcome("after restart");
      } finally {
        await target.stop();
      }
    },
    150000,
  );
}
