import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

// Only the default target belongs to the harness. Never stop or reset a supplied publication.
export function publication(
  target: string | undefined,
  port = 2370,
): { origin: string; start?(): void; stop?(): void } {
  if (target !== undefined) {
    // Setup writes an owner. Reject remote hosts, credentials, paths and the persistent reference.
    const port = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/?$/.exec(target)?.[1];
    if (!port || Number(port) > 65535 || port === "2368") {
      throw new Error(
        "PARITY_TARGET must be a disposable http://127.0.0.1:PORT origin (except 2368)",
      );
    }
    return { origin: new URL(target).origin };
  }

  return disposableGhost(port);
}

// Database fixtures are confined to the runner's disposable SQLite volume.
export function ghostFixtureSql(compose: (...args: string[]) => void) {
  return (statement: string) => {
    compose(
      "exec",
      "-T",
      "ghost",
      "node",
      "-e",
      `const { DatabaseSync } = require("node:sqlite");
       const db = new DatabaseSync(process.env.database__connection__filename);
       db.exec(process.argv[1]);
       db.close();`,
      statement,
    );
  };
}

export function disposableGhost(port: number) {
  const project = "ghostflare-parity-" + randomUUID();
  const origin = "http://127.0.0.1:" + port;
  function compose(...args: string[]) {
    execFileSync("docker", ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args], {
      cwd: fileURLToPath(new URL("../../reference/", import.meta.url)),
      input: `services:
  ghost:
    ports: !override ["127.0.0.1:${port}:2368"]
    environment:
      url: ${origin}
`,
      stdio: ["pipe", "inherit", "inherit"],
    });
  }
  return {
    origin,
    start() {
      console.log("Temporary Compose project", project);
      compose("up", "-d", "--wait");
    },
    restart() {
      compose("restart", "ghost");
      compose("up", "-d", "--wait");
    },
    fixtureSql: ghostFixtureSql(compose),
    stop: () => compose("down", "--volumes"),
  };
}
