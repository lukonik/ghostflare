import { randomUUID } from "node:crypto";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { activeOffer, offerSql, offerTier, seedActiveOffer } from "../offer-fixture";
import { disposableGhost } from "../target";

const prefix = "/ghost/api/content/offers/";
const fixedId = "000000000000000000000583";
const trialId = "000000000000000000000584";
const retentionId = "000000000000000000000585";
const invalidId = "000000000000000000000586";

function publicHeaders(response: Response) {
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
  expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  expect(response.headers.get("content-version")).toBe("v6.85");
  expect(response.headers.get("cache-control")).toBe("public, max-age=0");
}

test("Content offers match Portal's keyed read and refresh after tier and offer changes", async () => {
  const site =
    process.env.PARITY_WORKER === "1"
      ? await (await import("../worker-target")).workerPublication()
      : disposableGhost(2654);
  try {
    if ("start" in site) site.start();
    const { origin } = site;
    const { email, name, site: blogTitle } = fixture;
    const setup = await fetch(origin + "/ghost/api/admin/authentication/setup/", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ setup: [{ blogTitle, name, email, password: randomUUID() }] }),
    });
    expect(setup.status, "Owner setup").toBe(201);
    await setup.body?.cancel();
    const key = (await (await fetch(origin + "/")).text()).match(/data-key="([a-f0-9]+)"/)?.[1];
    assert(key, "Expected a publication key");
    const query = "?" + new URLSearchParams({ key });
    const readerOrigin = "https://reader.example.test";
    const read = (path: string, headers: Record<string, string> = {}) =>
      fetch(origin + prefix + path, {
        redirect: "manual",
        headers: { Origin: readerOrigin, "Content-Type": "application/json", ...headers },
      }).catch(() => {
        throw new Error("Content offer request failed");
      });

    const activePath = activeOffer.id + "/" + query;
    const missing = {
      type: "NotFoundError",
      message: "Resource not found error, cannot read offer.",
      context: "Offer not found.",
      code: null,
    };
    async function expectMissing(path: string, headers?: Record<string, string>) {
      const response = await read(path, headers);
      expect(response.status).toBe(404);
      expect((await response.json()).errors).toEqual([expect.objectContaining(missing)]);
    }
    await expectMissing(activePath);
    await seedActiveOffer(site);

    async function offer(id: string, headers: Record<string, string> = {}) {
      const response = await read(id + "/" + query, headers);
      expect(response.status, "Keyed offer GET").toBe(200);
      publicHeaders(response);
      expect(response.headers.get("content-type")).toMatch(/^application\/json\b/);
      const validator = response.headers.get("etag");
      assert(validator && /^(?:W\/)?"[^"]+"$/.test(validator), "Expected a JSON validator");
      return { validator, body: await response.json() };
    }

    // Portal requests a single offer by ID, with JSON Content-Type and the site's key.
    const first = await offer(activeOffer.id);
    if (import.meta.env.MODE === "changed") first.body.offers[0].code = "altered-private-code";
    expect(first.body, "Exact public offer fields").toEqual({ offers: [activeOffer] });

    const conditional = { "If-None-Match": first.validator, "Cache-Control": "max-age=0" };
    // The path ID wins. Query options cannot select a different offer or expose private fields.
    for (const options of [
      "fields=code,stripe_coupon_id&include=product",
      "fields=code&fields=redemption_count",
      "id=bad&filter=bad&limit=-1&page=-2&order=bad&formats=bad",
    ]) {
      const response = await read(activePath + "&" + options);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(first.body);
    }

    const tiers = "db" in site ? "tiers" : "products";
    await offerSql(
      site,
      `UPDATE ${tiers} SET name = 'Harbor Supporters' WHERE id = '${offerTier.id}'`,
    );
    const renamedTier = { ...offerTier, name: "Harbor Supporters" };
    const renamed = await offer(activeOffer.id, conditional);
    expect(renamed.body).toEqual({ offers: [{ ...activeOffer, tier: renamedTier }] });
    expect(renamed.validator).not.toBe(first.validator);

    await offerSql(
      site,
      `UPDATE offers SET active = 0, portal_title = 'A closed promotion' WHERE id = '${activeOffer.id}'`,
      `INSERT INTO offers (id, name, code, product_id, interval, currency,
        discount_type, discount_amount, duration, duration_in_months, redemption_type, created_at)
        VALUES
          ('${fixedId}', 'Fixed monthly', 'fixed-fixture', '${offerTier.id}', 'month',
            'usd', 'amount', 250, 'repeating', 3, 'signup', '2025-02-03 12:00:00'),
          ('${trialId}', 'Trial period', 'trial-fixture', '${offerTier.id}', 'month',
            NULL, 'trial', 14, 'trial', NULL, 'signup', '2025-02-03 12:00:00'),
          ('${retentionId}', 'Reader retention', 'retention-fixture', NULL, 'year',
            NULL, 'percent', 25, 'forever', NULL, 'retention', '2025-02-03 12:00:00'),
          ('${invalidId}', 'Orphaned signup', 'orphan-fixture', NULL, 'month',
            NULL, 'percent', 25, 'once', NULL, 'signup', '2025-02-03 12:00:00')`,
    );
    const archived = await offer(activeOffer.id, {
      ...conditional,
      "If-None-Match": renamed.validator,
    });
    expect(archived.validator).not.toBe(renamed.validator);
    expect(archived.body).toEqual({
      offers: [
        {
          ...activeOffer,
          display_title: "A closed promotion",
          status: "archived",
          tier: renamedTier,
        },
      ],
    });

    const blankCopy = { ...activeOffer, display_title: "", display_description: "" };
    for (const variant of [
      {
        ...blankCopy,
        id: fixedId,
        name: "Fixed monthly",
        type: "fixed",
        cadence: "month",
        amount: 250,
        currency_restriction: true,
        currency: "USD",
        duration: "repeating",
        duration_in_months: 3,
        tier: renamedTier,
      },
      {
        ...blankCopy,
        id: trialId,
        name: "Trial period",
        type: "trial",
        cadence: "month",
        amount: 14,
        duration: "trial",
        tier: renamedTier,
      },
      {
        ...blankCopy,
        id: retentionId,
        name: "Reader retention",
        amount: 25,
        duration: "forever",
        redemption_type: "retention",
        tier: null,
      },
    ]) {
      expect((await offer(variant.id)).body, variant.name).toEqual({ offers: [variant] });
    }
    await expectMissing(invalidId + "/" + query);
    await offerSql(site, `DELETE FROM offers WHERE id = '${activeOffer.id}'`);
    await expectMissing(activePath, { ...conditional, "If-None-Match": archived.validator });
  } finally {
    await site.stop();
  }
});
