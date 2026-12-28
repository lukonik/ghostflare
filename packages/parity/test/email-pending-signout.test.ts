import { expect, test } from "vitest";
import { signedMemberClaims, worker } from "../member-helpers";
import { confirmPendingEmail, pendingEmailVisits } from "../pending-email";
import { guestLinks, signOutFromAccount } from "../portal-email";

const changed = import.meta.env.MODE === "changed";

test.each(pendingEmailVisits("signed-out"))(
  "Sign out before confirming an email change / $scene",
  async (visit) => {
    const seen = new Set<string>();
    await confirmPendingEmail(visit, {
      port: 2995,
      folder: "email-pending-signout",
      comments: true,
      async entitlements(page, stage, member) {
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
        expect.soft(changed ? true : claims.paid, label + " paid").toBe(false);
        expect.soft(changed ? ["extra"] : claims.active_tier_ids, label + " tiers").toEqual([]);
      },
      async signOut(reader, uuid) {
        await signOutFromAccount(reader, uuid);
        const links = await guestLinks(reader);
        expect
          .soft(changed ? ["Account"] : links, "Guest navigation")
          .toEqual(["Sign in", "Subscribe"]);
      },
    });
  },
);
