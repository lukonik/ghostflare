// Runs only in the disposable, network-disabled Ghost container.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { readFileSync, writeFileSync } = require("node:fs");
const https = require("node:https");
const net = require("node:net");
const { networkInterfaces } = require("node:os");
const { createInterface } = require("node:readline");

assert.deepEqual(Object.keys(networkInterfaces()), ["lo"]);
assert.equal(readFileSync("/proc/net/route", "utf8").trim().split("\n").length, 1);
assert.match(readFileSync("/etc/hosts", "utf8"), /^127\.0\.0\.1\s+get\.geojs\.io\s*$/m);

function start() {
  const empty = process.env.LOCATION_LOOKUP === "empty";
  const totals = { empty: 0, refused: 0 };
  const save = () => writeFileSync("/tmp/lookups", JSON.stringify(totals));
  save();
  if (empty) {
    https
      .createServer(
        {
          key: readFileSync("/location/key.pem"),
          cert: readFileSync("/location/cert.pem"),
        },
        (req, res) => {
          if (
            req.method !== "GET" ||
            req.headers.host !== "get.geojs.io" ||
            !/^\/v1\/ip\/geo\/(?:%3A%3Affff%3A)?127\.0\.0\.1\.json$/i.test(req.url)
          ) {
            res.writeHead(404).end();
            return;
          }
          totals.empty++;
          save();
          res.writeHead(200, { "content-type": "application/json" }).end("{}");
        },
      )
      .listen(443, "127.0.0.1");
  }

  spawn(process.execPath, ["/parity/staff-mail.ts"], {
    env: { ...process.env, PARITY_STAFF_SMTP: "1" },
    stdio: "ignore",
  }).on("exit", () => process.exit(1));
  // Count only the pinned SSR refusal. Do not retain diagnostics or request paths.
  // Keep the normal script argument so the image entrypoint prepares
  // the content volume and switches to its unprivileged account.
  assert.equal(process.argv[3], "current/index.js");
  const ghost = spawn(process.execPath, [process.argv[3]], {
    env: {
      ...process.env,
      DEBUG: "*members-ssr*",
      ...(empty ? { NODE_EXTRA_CA_CERTS: "/location/cert.pem" } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  }).on("exit", () => process.exit(1));
  for (const input of [ghost.stdout, ghost.stderr]) {
    createInterface({ input }).on("line", (line) => {
      if (/Geolocation lookup failed:.*ECONNREFUSED 127\.0\.0\.1:443/.test(line)) {
        totals.refused++;
        save();
      }
    });
  }
}

if (process.argv[2] === "relay") {
  // No published container port or network adapter. Relay one incoming
  // connection over docker exec to one of the two loopback listeners.
  const port = Number(process.argv[3]);
  assert.ok(port === 2368 || port === 1026);
  const socket = net.connect(port, "127.0.0.1");
  process.stdin.pipe(socket).pipe(process.stdout);
  socket.on("close", () => process.stdin.destroy());
} else if (process.argv[2] === "state") {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(process.env.database__connection__filename, { readOnly: true });
  const reports = db
    .prepare(
      "SELECT r.id, r.comment_id, r.member_id, c.status, m.geolocation FROM comment_reports r JOIN members m ON r.member_id=m.id JOIN comments c ON c.id=r.comment_id",
    )
    .all();
  db.close();
  process.stdout.write(
    JSON.stringify({ reports, lookups: JSON.parse(readFileSync("/tmp/lookups", "utf8")) }),
  );
} else {
  assert.equal(process.argv[2], "start");
  start();
}
