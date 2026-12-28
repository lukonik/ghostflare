import { expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { withMemberPublication } from "../member-helpers";
import { guestLinks, signOutFromAccount } from "../portal-email";
import { freshOpen, portalRoot, routeAssets } from "../portal-fixture";
import { endSession, pinnedPortal, subscriberBrowsers } from "../subscriber-browsers";

test.each(["default", "single", "all", "portal"])(
  "Member sign-out across browsers / %s",
  async (choice) => {
    await withMemberPublication(
      async (publication) => {
        const { first, uuid, check, signIn, capture } = await subscriberBrowsers(
          publication,
          "member-signout",
          choice,
        );
        await check("before");
        if (choice === "portal") {
          await routeAssets(first, pinnedPortal);
          await freshOpen(first, "/#/portal/account");
          await portalRoot(first).getByText(readerEmail, { exact: true }).waitFor();
          await capture(first, "account");
          await signOutFromAccount(first, uuid);
          expect(await guestLinks(first)).toEqual(["Sign in", "Subscribe"]);
          await capture(first, "guest");
        } else {
          await endSession(first, choice);
        }
        const secondSignedIn = choice !== "all";
        await check("after", { firstSignedIn: false, secondSignedIn });
        await signIn(first, readerEmail);
        await check("return", { secondSignedIn });
      },
      { port: 2997, secondReader: true },
    );
  },
);
