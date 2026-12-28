import { expect, test } from "vitest";
import { json, readerEmail } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin } from "../member-helpers";
import { confirmPendingEmail, pendingEmailVisits } from "../pending-email";
import { digest } from "../portal-email";

const changed = import.meta.env.MODE === "changed";

test.each(pendingEmailVisits("added"))(
  "Confirm after newsletter selection / $scene",
  async (visit) => {
    await confirmPendingEmail(visit, {
      port: 2989,
      folder: "email-newsletter",
      async change({ staff, portal, uuid, newsletters, capture, saveEdit, dismiss }) {
        const directory = await json(
          await staff.request.get(admin + "newsletters/"),
          200,
          "Newsletter directory",
        );
        const primary = directory.newsletters.find(
          (item: { name: string }) => item.name === fixture.site,
        );
        expect(primary).toMatchObject({ id: expect.any(String), subscribe_on_signup: true });
        const both = [{ id: primary.id, name: fixture.site }, ...newsletters];
        await portal.getByText("Manage", { exact: true }).click();
        const title = portal.getByText("Email preferences", { exact: true });
        await title.waitFor();
        const choice = (label: string) =>
          portal.locator("[aria-pressed]").filter({ hasText: label });
        const selection = async () =>
          Promise.all(
            [fixture.site, digest].map((label) => choice(label).getAttribute("aria-pressed")),
          );
        expect
          .soft(changed ? ["true", "false"] : await selection(), "Initial choices")
          .toEqual(["false", "true"]);
        await capture("initial");
        const result = await saveEdit(choice(fixture.site));
        expect
          .soft(changed ? {} : result.request().postDataJSON(), "Add only the default newsletter")
          .toEqual({ newsletters: [{ id: newsletters[0].id }, { id: primary.id }] });
        const saved = portal.getByText("Email preferences updated.", { exact: true });
        await saved.waitFor();
        await title.waitFor();
        expect(await result.json()).toMatchObject({
          uuid,
          email: readerEmail,
          name: null,
          newsletters: both,
        });
        expect
          .soft(changed ? ["false", "false"] : await selection(), "Updated choices")
          .toEqual(["true", "true"]);
        await capture("saved");
        await dismiss(saved);
        await portal.getByRole("button", { name: "Back", exact: true }).click();
        return both;
      },
    });
  },
);
