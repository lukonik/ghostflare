import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { request } from "playwright";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const project = "ghostflare-disable-" + randomUUID();
const origin = "http://127.0.0.1:28383";
const path = admin + "automations/";
const edit = { automations: [{ status: "inactive" }] };

// Suppress both execution subscriptions in Ghost's service at boot. Keep
// normal API, permissions, scheduler registration and persistence untouched.
const boot = `
const Module = require("node:module");
const load = Module._load;
Module._load = function (name, parent, ...args) {
  const result = load.call(this, name, parent, ...args);
  if (name === "./server/services/automations" && parent.filename.endsWith("/core/boot.js")) {
    Module._load = load;
    const service = result.automationsService;
    const init = service.init;
    service.init = function (options) {
      const events = options.domainEvents;
      const subscribe = events.subscribe.bind(events);
      let blocked = 0;
      let suppressed = false;
      options.domainEvents = {
        dispatch(event) {
          if (event.constructor.name !== "StartAutomationsPollEvent") throw Error("Unexpected dispatch");
          suppressed = true;
        },
        subscribe(event, ...rest) {
          if (event.name === "StartAutomationsPollEvent") {
            blocked++;
            return;
          }
          if (event.name !== "LabelAddedToMembersEvent") throw Error("Unexpected subscription");
          return subscribe(event, ...rest);
        }
      };
      init.call(this, options);
      if (blocked !== 2 || !suppressed) throw Error("Polling guard failed");
      require("node:fs").writeFileSync("/tmp/disabled-poll", String(blocked));
    };
  }
  return result;
};
require("./current/index.js");`;

// Docker Desktop cannot publish ports directly from an internal network.
// This forwarder has one fixed destination and no access to the SQLite volume.
const forward = `
const net = require("node:net");
net.createServer(client => {
  const ghost = net.connect(2368, "ghost");
  client.on("error", () => ghost.destroy());
  ghost.on("error", () => client.destroy());
  client.pipe(ghost).pipe(client);
}).listen(2368, "0.0.0.0");`;

function compose(...args: string[]) {
  return execFileSync(
    "docker",
    ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args],
    {
      cwd: fileURLToPath(new URL("../../../reference/", import.meta.url)),
      input: `services:
  ghost:
    ports: !reset []
    networks: [sealed]
    dns: ["127.0.0.1"]
    logging: {driver: "none"}
    environment:
      url: ${origin}
    command: ${JSON.stringify(["node", "-e", boot])}
  forward:
    extends:
      file: compose.yaml
      service: ghost
    ports: !override ["127.0.0.1:28383:2368"]
    networks: [sealed, inbound]
    volumes: !override []
    entrypoint: ${JSON.stringify(["node", "-e", forward])}
    command: []
networks:
  sealed:
    internal: true
  inbound: {}
`,
      timeout: 90000,
      encoding: "utf8",
    },
  );
}

type Step = {
  status: string;
  locked_by: string | null;
  locked_at: string | null;
  step_attempts: number;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string;
};

function sql(statement: string): Step[] {
  return JSON.parse(
    compose(
      "exec",
      "-T",
      "ghost",
      "node",
      "-e",
      `
    const { DatabaseSync } = require("node:sqlite");
    if (require("node:fs").readFileSync("/tmp/disabled-poll", "utf8") !== "2") throw Error("polling");
    const routes = require("node:fs").readFileSync("/proc/net/route","utf8").trim().split("\\n").slice(1);
    if (!routes.length || routes.some(row => row.split(/\\s+/)[1] === "00000000")) throw Error("Unsafe network");
    if (process.env.database__client !== "better-sqlite3" ||
        process.env.mail__options__host !== "127.0.0.1") throw Error("Unexpected fixture");
    const db = new DatabaseSync(process.env.database__connection__filename);
    db.exec(process.argv[1]);
    console.log(JSON.stringify(db.prepare("SELECT * FROM automation_run_steps ORDER BY id").all()));
    db.close();
  `,
      statement,
    ),
  );
}

const id = (n: number) => n.toString(16).padStart(24, "0");
const old = "'2020-01-01 00:00:00'";
function seed() {
  const statements = ["BEGIN;"];
  for (const n of [1, 2]) {
    statements.push(`INSERT INTO automations(id,name,status,created_at,updated_at) VALUES ('${id(n)}','Wait ${n}','active',${old},${old});
      INSERT INTO automation_trigger_rules(id,automation_id,trigger_type,created_at)
      VALUES ('${id(10 + n)}','${id(n)}','free_signup',${old});
      INSERT INTO automation_actions(id,automation_id,type,created_at,updated_at) VALUES ('${id(20 + n)}','${id(n)}','wait',${old},${old});
      INSERT INTO automation_action_revisions(id,action_id,wait_hours,created_at)
      VALUES ('${id(30 + n)}','${id(20 + n)}',12,${old});`);
  }
  for (const [index, lock] of [
    "NULL,NULL",
    "'stale'," + old,
    "'fresh',datetime('now')",
    "NULL,NULL",
  ].entries()) {
    const n = index === 3 ? 2 : 1;
    statements.push(`INSERT INTO automation_runs(id,created_at,updated_at,automation_id,member_email)
      VALUES ('${id(40 + index)}',${old},${old},'${id(n)}','test${index}@example.test');
      INSERT INTO automation_run_steps(id,created_at,updated_at,automation_run_id,automation_action_revision_id,ready_at,locked_by,locked_at)
      VALUES ('${id(50 + index)}',${old},${old},'${id(40 + index)}','${id(30 + n)}','2099-01-01 00:00:00',${lock});`);
  }
  // Model the timestamps and attempt count recorded by fetchAndLockSteps,
  // without invoking it or making a step due for execution.
  statements.push(`UPDATE automation_run_steps
    SET started_at = locked_at, updated_at = locked_at, step_attempts = 1
    WHERE id IN ('${id(51)}', '${id(52)}');`);
  return sql(statements.join("\n") + "COMMIT;");
}

test("Owner disables only eligible pending automation steps", async () => {
  const target = worker
    ? await (
        await import("../worker-target")
      ).workerPublication({ ADMIN_EMAIL_AUTOMATIONS: "true" })
    : { origin, stop: () => compose("down", "--volumes") };
  const options = {
    baseURL: target.origin,
    extraHTTPHeaders: { Origin: target.origin },
    maxRedirects: 0,
  };
  const owner = await request.newContext(options);
  const guest = await request.newContext(options);
  try {
    if (!worker) {
      const plan = JSON.parse(compose("config", "--format", "json"));
      expect(plan.networks.sealed.internal).toBe(true);
      expect(Object.keys(plan.services.ghost.networks)).toEqual(["sealed"]);
      expect(plan.services.forward.volumes ?? []).toEqual([]);
      compose("up", "-d", "--pull", "never", "--wait");
      expect(sql("")).toEqual([]);
    }
    const password = randomUUID();
    const setup = await owner.post(admin + "authentication/setup/", {
      data: {
        setup: [{ email: fixture.email, name: fixture.name, password, blogTitle: fixture.site }],
      },
    });
    expect(setup.status()).toBe(201);
    expect(
      (
        await owner.post(admin + "session/", { data: { username: fixture.email, password } })
      ).status(),
    ).toBe(201);
    const settings = admin + "settings/";
    async function labs() {
      const response = await owner.get(settings);
      expect(response.status()).toBe(200);
      return JSON.parse(
        (await response.json()).settings.find((item: { key: string }) => item.key === "labs")
          .value || "{}",
      );
    }
    if (!worker) {
      const initial = await labs();
      expect(initial.automations).not.toBe(true);
      expect((await owner.get(path)).status()).toBe(404);
      const value = JSON.stringify({ ...initial, automations: true });
      expect(
        (await owner.put(settings, { data: { settings: [{ key: "labs", value }] } })).status(),
      ).toBe(200);
    }

    const config = await owner.get(admin + "config/");
    expect(config.status()).toBe(200);
    expect((await config.json()).config.labs.automations).toBe(true);
    const url = path + id(1) + "/";
    async function guestEdit() {
      const denial = await guest.put(url, { data: edit });
      expect((await denial.json()).errors[0].type).toBe("NoPermissionError");
      return denial.status();
    }
    const browse = await owner.get(path);
    if ("db" in target) {
      const tables = await target.db
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE '%automation%'")
        .all();
      expect(tables.results, "No local Worker automation tables for the seed").toEqual([]);
      const read = await owner.get(url);
      const denied = await guestEdit();
      const result = await owner.put(url, { data: edit });
      const statuses = {
        browse: browse.status(),
        read: read.status(),
        guestEdit: denied,
        ownerEdit: result.status(),
      };
      if (mode === "changed-omission") statuses.ownerEdit = 200;
      if (mode === "changed-denial") statuses.guestEdit = 200;
      expect(statuses).toEqual(
        mode === "strict"
          ? { browse: 200, read: 200, guestEdit: 403, ownerEdit: 200 }
          : { browse: 404, read: 404, guestEdit: 403, ownerEdit: 404 },
      );
      for (const missing of [browse, read, result]) expect((await missing.body()).length).toBe(0);
      return;
    }
    expect(browse.status()).toBe(200);
    expect((await browse.json()).automations).toBeInstanceOf(Array);
    expect(await guestEdit()).toBe(403);
    const before = seed();
    expect(before.map((s) => [s.status, s.locked_by, s.finished_at])).toEqual([
      ["pending", null, null],
      ["pending", "stale", null],
      ["pending", "fresh", null],
      ["pending", null, null],
    ]);
    for (const step of before) {
      expect(step.step_attempts).toBe(step.locked_by ? 1 : 0);
      expect(step.started_at).toBe(step.locked_at);
      if (step.locked_by) expect(step.updated_at).toBe(step.locked_at);
      else expect(step.locked_at).toBeNull();
    }
    expect(before[1]!.locked_at).toBe("2020-01-01 00:00:00");
    expect(Math.abs(Date.now() - Date.parse(before[2]!.locked_at + "Z"))).toBeLessThan(30000);
    async function read(n: number) {
      const response = await owner.get(path + id(n) + "/");
      expect(response.status()).toBe(200);
      const [row] = (await response.json()).automations;
      expect(row.id).toBe(id(n));
      return row;
    }
    const first = await read(1);
    const other = await read(2);
    expect(first.status).toBe("active");
    expect(other.status).toBe("active");
    expect(await guestEdit()).toBe(403);
    expect(await read(1)).toEqual(first);
    expect(await read(2)).toEqual(other);
    expect(sql("")).toEqual(before);
    const start = Date.now();
    // The pinned repository considers a claim stale after 30 minutes.
    expect(Math.abs(start - Date.parse(before[2]!.locked_at + "Z"))).toBeLessThan(30000);
    const response = await owner.put(url, { data: edit });
    const end = Date.now();
    expect(response.status()).toBe(200);
    const [saved] = (await response.json()).automations;
    expect(saved).toEqual({ ...first, status: "inactive", updated_at: expect.any(String) });
    expect(await read(1)).toEqual(saved);
    expect(await read(2)).toEqual(other);
    const after = sql("");
    expect(Math.abs(Date.now() - Date.parse(before[2]!.locked_at + "Z"))).toBeLessThan(150000);
    const finished = after[0]!.finished_at;
    expect(Date.parse(finished + "Z")).toBeGreaterThanOrEqual(start - 1000);
    expect(Date.parse(finished + "Z")).toBeLessThanOrEqual(end);
    expect(Date.parse(saved.updated_at)).toBe(Date.parse(finished + "Z"));
    const canceled = before.slice(0, 2).map((step: Step) => ({
      ...step,
      status: "automation disabled",
      updated_at: finished,
      finished_at: finished,
      locked_by: null,
      locked_at: null,
    }));
    if (mode === "changed-cancel") after[0] = before[0]!;
    if (mode === "changed-claim") after[2] = { ...after[2]!, locked_by: null };
    expect(after.slice(0, 2)).toEqual(canceled);
    expect(after.slice(2)).toEqual(before.slice(2));
  } finally {
    await Promise.all([owner.dispose(), guest.dispose(), target.stop()]);
  }
}, 150000);
