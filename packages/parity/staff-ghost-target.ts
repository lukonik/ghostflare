import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { analyticsPort, analyticsSecret, analyticsWorkspace } from "./analytics-provider";
import { ghostStripePort, type StripeLinks } from "./stripe-provider";
import { ghostFixtureSql } from "./target";

export function staffGhostPublication(
  endpoint: number | { port: number; httpsPort: number } = 2372,
  controlClock = false,
  useStructuredData = false,
  complimentaryTiers = false,
  stripeSecret?: string,
  bulkMail = false,
  acceptBulk = false,
  analytics = false,
  newsletterAnalytics = false,
  collisionMetrics = false,
  restartable = false,
) {
  const { port, httpsPort } =
    typeof endpoint === "number" ? { port: endpoint, httpsPort: undefined } : endpoint;
  const project = `ghostflare-staff-parity-${randomUUID()}`;
  const origin = httpsPort ? `https://127.0.0.1:${httpsPort}` : `http://127.0.0.1:${port}`;
  const mailUrl = `http://127.0.0.1:${port + 1}/mail/`;
  // The scheduler holds a transaction while email preflight counts members
  // on a second connection. Ghost's SQLite pool only has one connection.
  // Use the MySQL image pinned by Ghost's compose.dev.yaml for this case.
  const mysql = controlClock && acceptBulk && process.env.PARITY_SCHEDULE_SQLITE !== "1";
  const password = randomUUID();
  const database = mysql
    ? `      database__client: mysql2
      database__connection__host: mysql
      database__connection__database: parity
      database__connection__user: parity
      database__connection__password: "${password}"
    depends_on:
      mysql:
        condition: service_healthy
`
    : "";
  const mysqlService = mysql
    ? `  mysql:
    image: mysql:8.4.13@sha256:32e5836cf9530d670b55a27114f647c7d6bca27efacb87b47f83b41e7362c378
    environment:
      MYSQL_DATABASE: parity
      MYSQL_USER: parity
      MYSQL_PASSWORD: "${password}"
      MYSQL_ROOT_PASSWORD: "${randomUUID()}"
    tmpfs:
      - /var/lib/mysql
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "--host=127.0.0.1"]
      interval: 1s
      timeout: 5s
      retries: 60
`
    : "";
  const mailboxScript = fileURLToPath(new URL("./staff-mail.ts", import.meta.url));
  const preloads = [
    ...(collisionMetrics ? ["ghost-collisions.cjs"] : []),
    ...(controlClock ? ["ghost-clock.cjs"] : []),
    ...(complimentaryTiers ? ["ghost-complimentary-tiers.cjs"] : []),
    ...(stripeSecret ? ["ghost-stripe.cjs"] : []),
    ...(newsletterAnalytics ? ["ghost-newsletter-analytics.cjs"] : []),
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
  const analyticsOrigin = `http://127.0.0.1:${port + 2}`;
  const analyticsPublish = analytics ? `, "127.0.0.1:${port + 2}:${analyticsPort}"` : "";
  const analyticsSettings = analytics
    ? `      tinybird__workspaceId: ${JSON.stringify(analyticsWorkspace)}
      tinybird__adminToken: ${JSON.stringify(analyticsSecret)}
      tinybird__stats__endpoint: "http://127.0.0.1:${analyticsPort}"
      tinybird__stats__endpointBrowser: ${JSON.stringify(analyticsOrigin)}
      tinybird__tracker__endpoint: "${analyticsOrigin}/v0/events"
      tinybird__tracker__datasource: "analytics_events"
`
    : "";
  const analyticsService = analytics
    ? `  analytics:
    extends:
      file: compose.yaml
      service: ghost
    ports: !reset []
    volumes: !override
      - type: bind
        source: ${JSON.stringify(fileURLToPath(new URL("./analytics-provider.ts", import.meta.url)))}
        target: /parity/analytics-provider.ts
        read_only: true
    network_mode: service:ghost
    environment:
      PARITY_ANALYTICS_PROVIDER: "1"
    entrypoint: ["node", "/parity/analytics-provider.ts"]
    command: []
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:${analyticsPort}/health').then(r => process.exit(r.ok ? 0 : 1))"]
`
    : "";
  const mailgunSettings =
    bulkMail || acceptBulk
      ? `      bulkEmail__mailgun__apiKey: "parity-mailgun-key"
      bulkEmail__mailgun__domain: "parity.example.test"
      bulkEmail__mailgun__baseUrl: "http://127.0.0.1:1026/v3"
${acceptBulk ? '      bulkEmail__batchSize: "1"\n      bulkEmail__mailgun__testmode: "true"\n' : ""}
`
      : "";
  // The normal probe follows the HTTPS redirect to a host-only port.
  const health = httpsPort
    ? `    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:2368/ghost/',{headers:{'X-Forwarded-Proto':'https'}}).then(r => process.exit(r.ok ? 0 : 1))"]
`
    : "";
  // Keep the receiver and its loopback ports alive when replacing Ghost.
  // Both services still share one network namespace.
  const ports = `ports: !override ["127.0.0.1:${port}:2368", "127.0.0.1:${port + 1}:1026"${stripePort}${analyticsPublish}]`;
  const override = `services:
  ghost:
${health}${command}    ${restartable ? "ports: !reset []\n    network_mode: service:mailbox" : ports}
    environment:
      url: ${origin}
      privacy__useStructuredData: "${useStructuredData}"
      security__staffDeviceVerification: "true"
${stripeSettings}${mailgunSettings}${analyticsSettings}${newsletterAnalytics ? '      backgroundJobs__emailAnalytics: "false"\n' : ""}${database}  mailbox:
    extends:
      file: compose.yaml
      service: ghost
    ${restartable ? ports : "ports: !reset []\n    network_mode: service:ghost"}
    volumes: !override
      - type: bind
        source: ${JSON.stringify(mailboxScript)}
        target: /parity/staff-mail.ts
        read_only: true
    environment:
      PARITY_STAFF_SMTP: "1"
      PARITY_BULK_MAIL: "${Number(bulkMail)}"
      PARITY_ACCEPT_BULK: "${Number(acceptBulk)}"
      PARITY_NEWSLETTER_ANALYTICS: "${Number(newsletterAnalytics)}"
    entrypoint: ["node", "/parity/staff-mail.ts"]
    command: []
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:1026/mail/').then(r => process.exit(r.ok ? 0 : 1))"]
${stripeService}${analyticsService}${mysqlService}`;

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

  function clock(...args: string[]) {
    const output = compose("exec", "-T", "ghost", "node", "/parity/ghost-clock.cjs", ...args);
    return JSON.parse(output.toString());
  }

  return {
    origin,
    mailUrl,
    fixtureSql: ghostFixtureSql(compose),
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
      return clock(String(time), String(slot), String(copies));
    },
    async editionIds(postId: string): Promise<string[]> {
      return clock("editions", postId);
    },
    restart(postId: string, deadline: number) {
      if (!restartable) throw new Error("Expected a restartable mail fixture");
      compose("up", "-d", "--no-deps", "--force-recreate", "--wait", "ghost");
      if (clock("registered", postId, String(deadline)) !== true)
        throw new Error("Expected one active newsletter job after Ghost boot");
    },
    collisions(): unknown[] {
      const lines = compose("exec", "-T", "ghost", "cat", "/tmp/parity-collisions.jsonl");
      return lines
        .toString()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    },
    pollNewsletterEvents(): { deliveredAndFailed: number; opened: number } {
      const output = compose(
        "exec",
        "-T",
        "ghost",
        "node",
        "/parity/ghost-newsletter-analytics.cjs",
      );
      return JSON.parse(output.toString());
    },
    start() {
      console.log("Temporary Compose project", project);
      try {
        compose("up", "-d", "--wait");
      } catch (error) {
        if (complimentaryTiers || stripeSecret || analytics)
          compose("logs", "--tail", "30", ...(mysql ? ["ghost", "mailbox"] : []));
        throw error;
      }
    },
    stop() {
      compose("down", "--volumes");
    },
  };
}
