import type { Locator } from "playwright";
import { expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { fixture } from "../fixture";
import { confirmPendingEmail, pendingEmailVisits } from "../pending-email";
import { digest } from "../portal-email";

const changed = import.meta.env.MODE === "changed";
const unsubscribe = (portal: Locator) =>
  portal.getByRole("button", { name: "Unsubscribe from all emails", exact: true });

async function checkAction(portal: Locator, disabled: boolean, step: string) {
  const action = unsubscribe(portal);
  await action.waitFor();
  expect.soft(changed ? !disabled : await action.isDisabled(), step + " button").toBe(disabled);
  const help = portal.getByRole("button", { name: /Get help/ });
  expect.soft(changed ? disabled : await help.isVisible(), step + " help").toBe(!disabled);
}

test.each(pendingEmailVisits("unsubscribed"))(
  "Confirm after unsubscribing from all emails / $scene",
  async (visit) => {
    await confirmPendingEmail(visit, {
      port: 2993,
      folder: "email-unsubscribe",
      comments: false,
      async change({ portal, uuid, capture, saveEdit, dismiss }) {
        await portal.getByText("Manage", { exact: true }).click();
        const title = portal.getByText("Email preferences", { exact: true });
        await title.waitFor();
        const selection = () =>
          Promise.all(
            [fixture.site, digest, "Comments"].map((label) =>
              portal
                .locator("[aria-pressed]")
                .filter({ hasText: label })
                .getAttribute("aria-pressed"),
            ),
          );
        expect(await portal.getByText("Updates & announcements", { exact: true }).count()).toBe(0);
        expect
          .soft(changed ? [] : await selection(), "Initial choices")
          .toEqual(["false", "true", "true"]);
        await checkAction(portal, false, "Initial");
        await capture("initial");
        const result = await saveEdit(unsubscribe(portal));
        const fields = { newsletters: [], enable_comment_notifications: false };
        expect
          .soft(changed ? {} : result.request().postDataJSON(), "Combined save")
          .toEqual(fields);
        const saved = portal.getByText("Unsubscribed from all emails.", { exact: true });
        await saved.waitFor();
        await title.waitFor();
        const profile = await result.json();
        expect(profile).toMatchObject({ uuid, email: readerEmail, name: null });
        expect.soft(changed ? {} : profile, "Saved preferences").toMatchObject(fields);
        // Ghost can display the notice before the server returns the new flag.
        await expect.poll(() => unsubscribe(portal).isDisabled()).toBe(true);
        expect
          .soft(changed ? [] : await selection(), "Updated choices")
          .toEqual(["false", "false", "false"]);
        await checkAction(portal, true, "Saved");
        await capture("saved");
        await dismiss(saved);
        await portal.getByRole("button", { name: "Back", exact: true }).click();
        return [];
      },
      reopened: (portal, editing) => checkAction(portal, editing, "Reopened"),
    });
  },
);
