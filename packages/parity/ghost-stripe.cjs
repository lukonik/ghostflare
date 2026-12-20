const { randomBytes } = require("node:crypto");
const { existsSync, readFileSync, writeFileSync } = require("node:fs");
const stripePath = require.resolve("/var/lib/ghost/current/core/server/services/stripe/service.js");
const readyPath = "/tmp/parity-stripe-links-ready";

if (require.main === module) {
  // Match the initial provider links in Ghost's upstream webhook tests.
  // Only pre-existing identity and tier links are seeded. Ghost writes the
  // subscription, events and member changes through its webhook.
  const { DatabaseSync } = require("node:sqlite");
  const { customerId, memberId, prices } = JSON.parse(Buffer.from(process.argv[2], "base64"));
  const db = new DatabaseSync("/var/lib/ghost/content/data/ghost-dev.db");
  const id = () => randomBytes(12).toString("hex");
  db.exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE");
  db.prepare(
    "INSERT INTO members_stripe_customers (id, member_id, customer_id, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
  ).run(id(), memberId, customerId);
  for (const { tierId, productId } of prices) {
    db.prepare(
      "INSERT INTO stripe_products (id, product_id, stripe_product_id, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
    ).run(id(), tierId, productId);
  }
  db.exec("COMMIT");
  db.close();
  writeFileSync(readyPath, "");
  const timeout = setTimeout(() => {
    throw new Error("Ghost did not configure the local Stripe fixture");
  }, 5000);
  const check = setInterval(() => {
    if (readFileSync(readyPath, "utf8") !== "configured") return;
    clearTimeout(timeout);
    clearInterval(check);
  }, 20);
} else {
  // Ghost loads the real Stripe API client with its STRIPE_API_* settings.
  // Supply synthetic webhook settings once initial Admin writes are complete.
  const attach = setInterval(async () => {
    const stripeModule = require.cache[stripePath];
    if (!stripeModule?.loaded || !existsSync(readyPath)) return;
    clearInterval(attach);
    await stripeModule.exports.configure({
      secretKey: "sk_test_parity",
      publicKey: "pk_test_parity",
      webhookSecret: process.env.WEBHOOK_SECRET,
      webhookHandlerUrl: new URL("/members/webhooks/stripe/", process.env.url).href,
      siteUrl: process.env.url,
      testEnv: true,
    });
    writeFileSync(readyPath, "configured");
  }, 10).unref();
}
