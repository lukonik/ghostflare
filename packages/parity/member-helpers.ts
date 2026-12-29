import { createPublicKey, randomUUID, verify, type JsonWebKey } from "node:crypto";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright";
import { assert, expect } from "vitest";
import { fixture } from "./fixture";
import { staffGhostPublication } from "./staff-ghost-target";
import { startMailCapture } from "./staff-mail";
import { startStripeProvider, type StripeLinks } from "./stripe-provider";
import {
  analyticsSecret,
  analyticsSite,
  analyticsWorkspace,
  startAnalyticsProvider,
} from "./analytics-provider";

export const admin = "/ghost/api/admin/";
export const worker = process.env.PARITY_WORKER === "1";

// Run same-origin requests on both sites. The dedicated member-portal test
// supplies a local copy of the reference Portal in its own browser contexts.
export async function requestLink(
  page: Page,
  action: "signup" | "signin",
  email: string = fixture.email,
) {
  const sent = await page.evaluate(
    async ({ email, action }) => {
      const integrity = await fetch("/members/api/integrity-token/");
      const response = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, emailType: action, integrityToken: await integrity.text() }),
      });
      return [integrity.status, response.status, (await response.text()) === "{}"];
    },
    { email, action },
  );
  expect(sent, "Request a magic link").toEqual([200, 201, true]);
}

// Expiry checks need the same mailbox and first navigation, without assuming a session.
export async function openMemberLink(
  page: Page,
  mailUrl: string,
  action: string,
  expectedCount: number,
  email: string = fixture.email,
) {
  let href: string | undefined;
  await expect
    .poll(
      async () => {
        const mail = await fetch(mailUrl);
        const messages: { to: string; memberLink?: string }[] = await mail.json();
        const links = messages.filter((message) => message.memberLink);
        const last = links.at(-1);
        if (last?.to === email) href = last.memberLink;
        return links.length;
      },
      { timeout: 5000 },
    )
    .toBe(expectedCount);
  assert(href, "Expected a magic link for the synthetic member email");
  const url = new URL(href);
  assert(url.origin === new URL(page.url()).origin && url.pathname === "/members/");
  assert(!!url.searchParams.get("token") && url.searchParams.get("action") === action);
  try {
    await page.goto(href, { waitUntil: "domcontentloaded" });
  } catch {
    throw new Error("Member link navigation failed");
  }
  expect(new URL(page.url()).searchParams.has("token")).toBe(false);
}

export async function followLink(
  page: Page,
  mailUrl: string,
  action: string,
  expectedCount: number,
  email: string = fixture.email,
) {
  await openMemberLink(page, mailUrl, action, expectedCount, email);
  const result = new URL(page.url());
  expect(result.searchParams.get("success")).toBe("true");
  expect(result.searchParams.get("action")).toBe(action);
  const cookies = await page.context().cookies(page.url());
  for (const name of ["ghost-members-ssr", "ghost-members-ssr.sig"]) {
    const cookie = cookies.find((item) => item.name === name);
    assert(cookie, "Member session cookie is missing");
    const { path, sameSite, httpOnly, secure } = cookie;
    expect({ path, sameSite, httpOnly, secure }).toEqual({
      path: "/",
      sameSite: "Lax",
      httpOnly: true,
      secure: false,
    });
  }
}

export async function identity(page: Page, signedIn: boolean, email: string = fixture.email) {
  const account = await page.request.get("/members/api/member/");
  const session = await page.request.get("/members/api/session/");
  expect([account.status(), session.status()]).toEqual(signedIn ? [200, 200] : [204, 204]);
  if (!signedIn) return;
  const member = await account.json();
  const { status, paid } = member;
  expect({ email: member.email, status, paid }).toEqual({ email, status: "free", paid: false });
  const claims = await signedMemberClaims(page, await session.text());
  expect(claims.sub).toBe(email);
  expect(claims.scope).toBe("members:identity");
  expect(claims.exp - claims.iat).toBe(600);
  return member.uuid;
}

// Validate each publication's own response. Keep the serialized token and
// key material out of diagnostics, even when parsing or verification fails.
export async function signedMemberClaims(page: Page, token: string) {
  let claims;
  try {
    const [header, payload, signature, extra] = token.split(".");
    if (extra !== undefined) throw new Error();
    const { alg: algorithm, kid } = JSON.parse(Buffer.from(header, "base64url").toString());
    if (algorithm !== "RS512" || !kid) throw new Error();
    const response = await page.request.get("/members/.well-known/jwks.json");
    if (response.status() !== 200) throw new Error();
    const keys: (JsonWebKey & { kid: string })[] = (await response.json()).keys;
    const key = keys.find((entry) => entry.kid === kid);
    if (!key) throw new Error("Member signing key missing");
    const valid = verify(
      "RSA-SHA512",
      Buffer.from(header + "." + payload),
      createPublicKey({ key, format: "jwk" }),
      Buffer.from(signature, "base64url"),
    );
    if (!valid) throw new Error();
    claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (claims.kid !== kid) throw new Error();
  } catch {
    throw new Error("Invalid signed member response");
  }
  const issuer = new URL(page.url()).origin + "/members/api";
  expect(claims.aud).toBe(issuer);
  expect(claims.iss).toBe(issuer);
  expect(Number.isInteger(claims.iat) && Number.isInteger(claims.exp)).toBe(true);
  return claims;
}

// Keep request IDs local to this publication, including across changes of access.
export function entitlementChecks() {
  const seen = new Set<string>();
  const changed = import.meta.env.MODE === "changed";
  return async (
    page: Page,
    stage: string,
    member?: { email: string; uuid: string; tier?: string },
  ) => {
    const response = await page.request.get("/members/api/entitlements", { maxRedirects: 0 });
    const label = "Entitlements / " + stage;
    expect(response.status(), label).toBe(member ? 200 : 204);
    expect(response.headers()["content-type"], label).toBeUndefined();
    if (worker) expect(response.headers()["cache-control"]).toContain("no-store");
    if (!member) {
      const length = (await response.body()).length;
      expect.soft(changed ? 1 : length, label + " empty body").toBe(0);
      return;
    }
    const claims = await signedMemberClaims(page, await response.text());
    expect(Object.keys(claims).sort(), label).toEqual([
      "active_tier_ids",
      "aud",
      "exp",
      "iat",
      "iss",
      "jti",
      "kid",
      "member_uuid",
      "paid",
      "scope",
      "sub",
    ]);
    expect(typeof claims.jti === "string" && !!claims.jti && !seen.has(claims.jti), label).toBe(
      true,
    );
    seen.add(claims.jti);
    expect.soft(changed ? "old" : claims.sub, label + " address").toBe(member.email);
    expect.soft(changed ? "other" : claims.member_uuid, label + " UUID").toBe(member.uuid);
    expect
      .soft(changed ? "members:identity" : claims.scope, label + " scope")
      .toBe("members:entitlements:read");
    expect.soft(changed ? 600 : claims.exp - claims.iat, label + " lifetime").toBe(300);
    const paid = !!member.tier;
    expect.soft(changed ? !paid : claims.paid, label + " paid").toBe(paid);
    const tiers = changed ? (paid ? [] : ["extra"]) : claims.active_tier_ids;
    expect.soft(tiers, label + " tiers").toEqual(member.tier ? [member.tier] : []);
  };
}

export async function signOut(page: Page) {
  const status = await page.evaluate(
    async () => (await fetch("/members/api/session/", { method: "DELETE" })).status,
  );
  expect(status).toBe(204);
  await identity(page, false);
}

export async function openPage(
  browser: Browser,
  origin: string,
  analyticsOrigin?: string,
  options?: Pick<BrowserContextOptions, "userAgent" | "timezoneId">,
) {
  const page = await browser.newPage({
    baseURL: origin,
    serviceWorkers: "block",
    extraHTTPHeaders: { Origin: origin },
    ...options,
  });
  page.setDefaultTimeout(10_000);
  await page.context().route("**/*", (route) => {
    const requestOrigin = new URL(route.request().url()).origin;
    return requestOrigin === origin || requestOrigin === analyticsOrigin
      ? route.continue()
      : route.abort();
  });

  return page;
}

interface MailOptions {
  restartable?: boolean;
  automations?: boolean;
  port?: number;
  secondReader?: boolean;
  controlClock?: boolean;
  memberClock?: boolean;
  collisionMetrics?: boolean;
  useStructuredData?: boolean;
  complimentaryTiers?: boolean;
  stripeSecret?: string;
  bulkMail?: boolean;
  acceptBulk?: boolean;
  analytics?: boolean;
  newsletterEventSecret?: string;
}

export interface MailPublication {
  disableMemberEmail: (id: string) => Promise<void>;
  setMemberTime?: (time: number) => Promise<void>;
  restart?: (postId: string, deadline: number) => void | Promise<void>;
  collisions?: () => unknown[];
  tick?: (time: number, slot: number, copies: number) => Promise<void> | number[];
  editionIds?: (postId: string) => Promise<string[]>;
  publishedRevisions?: (postId: string) => Promise<string[]>;
  read: (
    path: string,
    headers?: Record<string, string>,
  ) => Promise<{
    status: number;
    headers: { get: (key: string) => string | null };
    text: () => Promise<string>;
  }>;
  origin: string;
  page: Page;
  openViewer: (options?: Pick<BrowserContextOptions, "userAgent" | "timezoneId">) => Promise<Page>;
  mailUrl: string;
  replayNewsletter?: (emailId: string) => Promise<void>;
  pollNewsletterEvents?: () => { deliveredAndFailed: number; opened: number };
  stripe?: { origin: string; link: (links: StripeLinks) => void | Promise<void> };
  analyticsOrigin?: string;
}

export interface MemberFixture extends MailPublication {
  password: string;
  owner: { id: string };
}

export async function withMailPublication(
  run: (fixture: MailPublication) => Promise<void>,
  options: MailOptions = {},
) {
  let target: { origin: string; stop: () => void | Promise<void> } | undefined;
  let mail: Awaited<ReturnType<typeof startMailCapture>> | undefined;
  let provider: Awaited<ReturnType<typeof startStripeProvider>> | undefined;
  let analyticsProvider: Awaited<ReturnType<typeof startAnalyticsProvider>> | undefined;
  let analyticsOrigin: string | undefined;
  let stripe: MailPublication["stripe"];
  let mailUrl: string;
  let reader: Awaited<ReturnType<typeof import("./worker-target").workerPublication>>["reader"];
  let collisions: MailPublication["collisions"];
  let disableMemberEmail: MailPublication["disableMemberEmail"];
  let setMemberTime: MailPublication["setMemberTime"];
  let tick: MailPublication["tick"];
  let restart: MailPublication["restart"];
  let editionIds: MailPublication["editionIds"];
  let publishedRevisions: MailPublication["publishedRevisions"];
  let replayNewsletter: MailPublication["replayNewsletter"];
  let pollNewsletterEvents: MailPublication["pollNewsletterEvents"];
  let browser: Browser | undefined;
  if (
    options.restartable &&
    (!options.controlClock ||
      !options.acceptBulk ||
      options.secondReader ||
      options.stripeSecret ||
      options.analytics)
  ) {
    throw new Error("Restart requires a single timed newsletter publication");
  }
  try {
    if (worker) {
      const { workerPublication } = await import("./worker-target");
      mail = await startMailCapture({ acceptBulk: options.acceptBulk });
      mailUrl = mail.url;
      if (options.stripeSecret) provider = await startStripeProvider();
      if (options.analytics) {
        analyticsProvider = await startAnalyticsProvider();
        analyticsOrigin = analyticsProvider.origin;
      }
      const publication = await workerPublication(
        {
          STAFF_MAIL_URL: mailUrl,
          // Ghost's pinned development config sets mail.from independently of support.
          DEFAULT_EMAIL_ADDRESS: "test@example.com",
          USE_STRUCTURED_DATA: String(!!options.useStructuredData),
          ...(options.automations ? { ADMIN_EMAIL_AUTOMATIONS: "true" } : {}),
          ...(options.acceptBulk ? { BULK_MAIL_URL: new URL("/bulk-mail/", mailUrl).href } : {}),
          ...(options.newsletterEventSecret
            ? { NEWSLETTER_EVENT_SECRET: options.newsletterEventSecret }
            : {}),
          ...(provider && options.stripeSecret
            ? { STRIPE_API_URL: provider.origin, STRIPE_WEBHOOK_SECRET: options.stripeSecret }
            : {}),
          ...(analyticsOrigin
            ? {
                TINYBIRD_ENDPOINT: analyticsOrigin,
                TINYBIRD_TRACKER_ENDPOINT: analyticsOrigin + "/v0/events",
                TINYBIRD_WORKSPACE_ID: analyticsWorkspace,
                TINYBIRD_ADMIN_TOKEN: analyticsSecret,
                TINYBIRD_SITE_UUID: analyticsSite,
              }
            : {}),
        },
        options.secondReader,
        options.controlClock,
        false,
        options.restartable,
        options.memberClock,
      );
      disableMemberEmail = async (id) => {
        const result = await publication.db
          .prepare(
            "UPDATE member_profile SET email_disabled = 1 WHERE id = ? AND email_disabled = 0",
          )
          .bind(id)
          .run();
        expect(result.meta.changes).toBe(1);
      };
      if (options.memberClock) setMemberTime = publication.setMemberTime;
      if (options.restartable) restart = publication.restart;
      if (options.controlClock) tick = publication.tick;
      if (options.controlClock && options.acceptBulk) {
        editionIds = async (postId) => {
          const { results } = await publication.db
            .prepare("SELECT id FROM post_emails WHERE post_id = ?")
            .bind(postId)
            .all<{ id: string }>();
          return results.map(({ id }) => id);
        };
        // Miniflare acknowledges Cron without returning the publication count.
        publishedRevisions = async (postId) => {
          const { results } = await publication.db
            .prepare(
              "SELECT created_at FROM post_revisions WHERE post_id = ? AND reason = 'published'",
            )
            .bind(postId)
            .all<{ created_at: string }>();
          return results.map(({ created_at }) => created_at);
        };
      }
      if (options.acceptBulk) replayNewsletter = publication.replayNewsletter;
      reader = publication.reader;
      if (options.secondReader) assert(reader, "A second reader Worker must be running");
      target = publication;
      if (provider) {
        const { db } = publication;
        stripe = {
          origin: provider.origin,
          async link({ customerId, memberId, prices }) {
            await db.batch([
              db
                .prepare("INSERT INTO stripe_customers (customer_id, member_id) VALUES (?, ?)")
                .bind(customerId, memberId),
              ...prices.map(({ tierId, productId }) =>
                db
                  .prepare("INSERT INTO stripe_products (product_id, tier_id) VALUES (?, ?)")
                  .bind(productId, tierId),
              ),
            ]);
          },
        };
      }
    } else {
      const ghost = staffGhostPublication(
        options.port,
        options.controlClock || options.memberClock,
        options.useStructuredData,
        options.complimentaryTiers,
        options.stripeSecret,
        options.bulkMail,
        options.acceptBulk,
        options.analytics,
        !!options.newsletterEventSecret,
        options.collisionMetrics,
        options.restartable,
      );
      disableMemberEmail = async (id) => {
        // Only the runner's disposable SQLite publication has fixtureSql.
        assert.match(id, /^[a-f0-9]{24}$/);
        ghost.fixtureSql(`UPDATE members SET email_disabled = 1 WHERE id = '${id}'`);
      };
      if (options.memberClock) {
        setMemberTime = async (time) => {
          expect(ghost.tick(time, time, 0)).toEqual([]);
        };
      }
      if (options.restartable) restart = ghost.restart;
      if (options.collisionMetrics) collisions = ghost.collisions;
      if (options.analytics) analyticsOrigin = `http://127.0.0.1:${(options.port ?? 2372) + 2}`;
      if (options.controlClock) tick = ghost.tick;
      if (options.controlClock && options.acceptBulk) editionIds = ghost.editionIds;
      if (options.newsletterEventSecret) pollNewsletterEvents = ghost.pollNewsletterEvents;
      target = ghost;
      mailUrl = ghost.mailUrl;
      if (ghost.stripe) stripe = ghost.stripe;
      ghost.start();
    }
    const { origin } = target;
    browser = await chromium.launch({ channel: "chrome" });
    const active = browser;
    const page = await openPage(
      active,
      origin,
      analyticsOrigin,
      options.analytics ? { timezoneId: "UTC" } : undefined,
    );
    const read = async (path: string, headers?: Record<string, string>) =>
      reader
        ? reader.fetch(origin + path, { redirect: "manual", headers })
        : fetch(origin + path, { redirect: "manual", headers });
    await run({
      origin,
      read,
      page,
      openViewer: (options) => openPage(active, origin, analyticsOrigin, options),
      mailUrl,
      replayNewsletter,
      pollNewsletterEvents,
      disableMemberEmail,
      collisions,
      restart,
      setMemberTime,
      tick,
      editionIds,
      publishedRevisions,
      stripe,
      analyticsOrigin,
    });
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        await target?.stop();
      } finally {
        await Promise.all([mail?.stop(), provider?.stop(), analyticsProvider?.stop()]);
      }
    }
  }
}

export async function withMemberPublication(
  run: (fixture: MemberFixture) => Promise<void>,
  options: MailOptions = {},
) {
  await withMailPublication(async (publication) => {
    const password = randomUUID();
    const setup = await publication.page.request.post(admin + "authentication/setup/", {
      data: {
        setup: [{ email: fixture.email, password, name: fixture.name, blogTitle: fixture.site }],
      },
    });
    expect(setup.status()).toBe(201);
    const owner = (await setup.json()).users[0];
    await run({ ...publication, password, owner });
  }, options);
}
