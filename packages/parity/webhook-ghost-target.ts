import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ghostFixtureSql } from "./target";

export function webhookGhostPublication(allowInternal: boolean, controlClock = false, port = 2393) {
  const project = "ghostflare-webhook-parity-" + randomUUID();
  const origin = "http://127.0.0.1:" + port;
  const receiver = "http://127.0.0.1:" + (port + 1);
  const destination = "http://127.0.0.1:8080";
  const script = fileURLToPath(new URL("./webhook-receiver.ts", import.meta.url));
  const clock = controlClock
    ? `    command: ["node", "--require=/parity/ghost-clock.cjs", "current/index.js"]
    volumes:
      - type: bind
        source: ${JSON.stringify(fileURLToPath(new URL("./ghost-clock.cjs", import.meta.url)))}
        target: /parity/ghost-clock.cjs
        read_only: true
`
    : "";
  const override = `services:
  ghost:
    ports: !override ["127.0.0.1:${port}:2368", "127.0.0.1:${port + 1}:8080"]
${clock}    environment:
      url: ${origin}
      security__allowWebhookInternalIPs: "${allowInternal}"
  receiver:
    extends:
      file: compose.yaml
      service: ghost
    ports: !reset []
    volumes: !override
      - type: bind
        source: ${JSON.stringify(script)}
        target: /parity/webhook-receiver.ts
        read_only: true
    network_mode: service:ghost
    environment:
      PARITY_WEBHOOK_RECEIVER: "1"
    entrypoint: ["node", "/parity/webhook-receiver.ts"]
    command: []
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('${destination}/deliveries').then(r => process.exit(r.ok ? 0 : 1))"]
`;

  function compose(...args: string[]) {
    return execFileSync(
      "docker",
      ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args],
      {
        cwd: fileURLToPath(new URL("../../reference/", import.meta.url)),
        input: override,
        stdio: ["pipe", args[0] === "exec" ? "pipe" : "inherit", "inherit"],
      },
    );
  }

  return {
    origin,
    receiver,
    destination,
    tick(time: number, slot: number, copies: number): number[] {
      if (!controlClock) throw new Error("Expected a controlled webhook clock");
      const result = compose(
        "exec",
        "-T",
        "ghost",
        "node",
        "/parity/ghost-clock.cjs",
        String(time),
        String(slot),
        String(copies),
      );
      return JSON.parse(result.toString());
    },
    fixtureSql: ghostFixtureSql(compose),
    start() {
      console.log("Temporary Compose project", project);
      compose("up", "-d", "--wait");
    },
    stop: () => compose("down", "--volumes"),
  };
}
