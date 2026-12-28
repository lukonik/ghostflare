import { expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { fixture } from "../fixture";
import { confirmPendingEmail, pendingEmailVisits } from "../pending-email";
import { digest } from "../portal-email";

const changed = import.meta.env.MODE === "changed";

test.each(pendingEmailVisits("disabled"))(
  "Confirm after turning off comment notifications / $scene",
  async (visit) => {
    await confirmPendingEmail(visit, {
      port: 2991,
      folder: "email-comments",
      comments: false,
      async change({ portal, uuid, newsletters, capture, saveEdit, dismiss }) {
        await portal.getByText("Manage", { exact: true }).click();
        const title = portal.getByText("Email preferences", { exact: true });
        await title.waitFor();
        const choice = (label: string) =>
          portal.locator("[aria-pressed]").filter({ hasText: label });
        const selection = () =>
          Promise.all(
            [fixture.site, digest, "Comments"].map((label) =>
              choice(label).getAttribute("aria-pressed"),
            ),
          );
        expect
          .soft(changed ? ["false", "true", "false"] : await selection(), "Initial choices")
          .toEqual(["false", "true", "true"]);
        await capture("initial");
        const result = await saveEdit(choice("Comments"));
        expect
          .soft(changed ? {} : result.request().postDataJSON(), "Only comment notifications")
          .toEqual({ enable_comment_notifications: false });
        const saved = portal.getByText("Comment preferences updated.", { exact: true });
        await saved.waitFor();
        await title.waitFor();
        const profile = await result.json();
        expect(profile).toMatchObject({ uuid, email: readerEmail, name: null, newsletters });
        expect
          .soft(changed ? true : profile.enable_comment_notifications, "Returned notification flag")
          .toBe(false);
        expect
          .soft(changed ? ["false", "false", "false"] : await selection(), "Updated choices")
          .toEqual(["false", "true", "false"]);
        await capture("saved");
        await dismiss(saved);
        await portal.getByRole("button", { name: "Back", exact: true }).click();
        return newsletters;
      },
    });
  },
);
