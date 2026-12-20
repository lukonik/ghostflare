import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

export function staffGhostPublication(port = 2372) {
  const project = `ghostflare-staff-parity-${randomUUID()}`;
  const origin = `http://127.0.0.1:${port}`;
  const mailUrl = `http://127.0.0.1:${port + 1}/mail/`;
  const mailboxScript = fileURLToPath(new URL("./staff-mail.ts", import.meta.url));
  const override = `services:
  ghost:
    ports: !override ["127.0.0.1:${port}:2368", "127.0.0.1:${port + 1}:1026"]
    environment:
      url: ${origin}
      security__staffDeviceVerification: "true"
  mailbox:
    extends:
      file: compose.yaml
      service: ghost
    ports: !reset []
    volumes: !override
      - type: bind
        source: ${JSON.stringify(mailboxScript)}
        target: /parity/staff-mail.ts
        read_only: true
    network_mode: service:ghost
    environment:
      PARITY_STAFF_SMTP: "1"
    entrypoint: ["node", "/parity/staff-mail.ts"]
    command: []
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:1026/mail/').then(r => process.exit(r.ok ? 0 : 1))"]
`;

  function compose(...args: string[]) {
    execFileSync("docker", ["compose", "-p", project, "-f", "compose.yaml", "-f", "-", ...args], {
      cwd: fileURLToPath(new URL("../../reference/", import.meta.url)),
      input: override,
      stdio: ["pipe", "inherit", "inherit"],
    });
  }

  return {
    origin,
    mailUrl,
    start() {
      console.log("Temporary Compose project", project);
      compose("up", "-d", "--wait");
    },
    stop: () => compose("down", "--volumes"),
  };
}
