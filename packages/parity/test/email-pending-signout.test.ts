import { expect, test } from "vitest";
import { entitlementChecks } from "../member-helpers";
import { confirmPendingEmail, pendingEmailVisits } from "../pending-email";
import { guestLinks, signOutFromAccount } from "../portal-email";

const changed = import.meta.env.MODE === "changed";

test.each(pendingEmailVisits("signed-out"))(
  "Sign out before confirming an email change / $scene",
  async (visit) => {
    await confirmPendingEmail(visit, {
      port: 2995,
      folder: "email-pending-signout",
      comments: true,
      entitlements: entitlementChecks(),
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
