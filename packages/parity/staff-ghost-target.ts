import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ghostStripePort, type StripeLinks } from "./stripe-provider";

export function staffGhostPublication(
  port = 2372,
  controlClock = false,
  useStructuredData = false,
  complimentaryTiers = false,
  stripeSecret?: string,
  bulkMail = false,
  acceptBulk = false,
) {
  const project = `ghostflare-staff-parity-${randomUUID()}`;
  const origin = `http://127.0.0.1:${port}`;
  const mailUrl = `http://127.0.0.1:${port + 1}/mail/`;
  const mailboxScript = fileURLToPath(new URL("./staff-mail.ts", import.meta.url));
  const preloads = [
    ...(controlClock ? ["ghost-clock.cjs"] : []),
    ...(complimentaryTiers ? ["ghost-complimentary-tiers.cjs"] : []),
    ...(stripeSecret ? ["ghost-stripe.cjs"] : []),
  ];
  const command = preloads.length
    ? `    command: ${JSON.stringify([
        "node",
        ...preloads.map((file) => "--require=/parity/" + file),
        "current/index.js",
      ])}
    volumes:
${preloads
  .map(
    (file) => `\
      - type: bind
        source: ${JSON.stringify(fileURLToPath(new URL(file, import.meta.url)))}
        target: /parity/${file}
        read_only: true
`,
  )
  .join("")}
`
    : "";
  const stripeSettings = stripeSecret
    ? `      WEBHOOK_SECRET: ${JSON.stringify(stripeSecret)}
      STRIPE_API_HOST: "127.0.0.1"
      STRIPE_API_PORT: "${ghostStripePort}"
      STRIPE_API_PROTOCOL: "http"
`
    : "";
  const stripeService = stripeSecret
    ? `  stripe:
    extends:
      file: compose.yaml
      service: ghost
    ports: !reset []
    volumes: !override
      - type: bind
        source: ${JSON.stringify(fileURLToPath(new URL("./stripe-provider.ts", import.meta.url)))}
        target: /parity/stripe-provider.ts
        read_only: true
    network_mode: service:ghost
    environment:
      PARITY_STRIPE_PROVIDER: "1"
    entrypoint: ["node", "/parity/stripe-provider.ts"]
    command: []
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:${ghostStripePort}/health').then(r => process.exit(r.ok ? 0 : 1))"]
`
    : "";
  const stripePort = stripeSecret ? `, "127.0.0.1:${port + 2}:${ghostStripePort}"` : "";
  const mailgunSettings =
    bulkMail || acceptBulk
      ? `      bulkEmail__mailgun__apiKey: "parity-mailgun-key"
      bulkEmail__mailgun__domain: "parity.example.test"
      bulkEmail__mailgun__baseUrl: "http://127.0.0.1:1026/v3"
${acceptBulk ? '      bulkEmail__batchSize: "1"\n      bulkEmail__mailgun__testmode: "true"\n' : ""}
`
      : "";
  const override = `services:
  ghost:
${command}    ports: !override ["127.0.0.1:${port}:2368", "127.0.0.1:${port + 1}:1026"${stripePort}]
    environment:
      url: ${origin}
      privacy__useStructuredData: "${useStructuredData}"
      security__staffDeviceVerification: "true"
${stripeSettings}${mailgunSettings}  mailbox:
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
      PARITY_BULK_MAIL: "${Number(bulkMail)}"
      PARITY_ACCEPT_BULK: "${Number(acceptBulk)}"
    entrypoint: ["node", "/parity/staff-mail.ts"]
    command: []
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:1026/mail/').then(r => process.exit(r.ok ? 0 : 1))"]
${stripeService}`;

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
    mailUrl,
    stripe: stripeSecret && {
      origin: `http://127.0.0.1:${port + 2}`,
      link(links: StripeLinks) {
        compose(
          "exec",
          "-T",
          "--user",
          "node",
          "ghost",
          "node",
          "/parity/ghost-stripe.cjs",
          Buffer.from(JSON.stringify(links)).toString("base64"),
        );
      },
    },
    tick(time: number, slot: number, copies: number): number[] {
      const output = compose(
        "exec",
        "-T",
        "ghost",
        "node",
        "/parity/ghost-clock.cjs",
        String(time),
        String(slot),
        String(copies),
      );
      return JSON.parse(output.toString());
    },
    start() {
      console.log("Temporary Compose project", project);
      try {
        compose("up", "-d", "--wait");
      } catch (error) {
        if (complimentaryTiers || stripeSecret) compose("logs", "--tail", "30");
        throw error;
      }
    },
    stop() {
      compose("down", "--volumes");
    },
  };
}
