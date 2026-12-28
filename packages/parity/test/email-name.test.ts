import { expect, test } from "vitest";
import { readerEmail } from "../comment-fixture";
import { confirmPendingEmail, pendingEmailVisits } from "../pending-email";

const changed = import.meta.env.MODE === "changed";
const name = "Harbor Reader";
const savedText = "Account details updated successfully";

test.each(pendingEmailVisits("renamed"))("Confirm a pending address / $scene", async (visit) => {
  await confirmPendingEmail(visit, {
    port: 2987,
    folder: "email-name",
    name,
    async change({ portal, uuid, newsletters, capture, account, saveEdit, dismiss }) {
      const editButton = portal.getByRole("button").filter({ hasText: "Edit" });
      const emailField = portal.getByRole("textbox", { name: "Email", exact: true });
      const nameField = portal.getByRole("textbox", { name: "Name", exact: true });
      await editButton.click();
      expect(await emailField.inputValue()).toBe(readerEmail);
      expect(await nameField.inputValue()).toBe("");
      await nameField.fill(name);
      await capture("typed");
      const result = await saveEdit(portal.getByRole("button", { name: "Save", exact: true }));
      expect.soft(changed ? {} : result.request().postDataJSON(), "Name alone").toEqual({ name });
      expect(await result.json()).toMatchObject({
        uuid,
        name,
        firstname: "Harbor",
        email: readerEmail,
        newsletters,
      });
      const saved = portal.getByText(savedText, { exact: true });
      await saved.waitFor();
      await account(readerEmail, name);
      await capture("saved");
      await dismiss(saved);
      return newsletters;
    },
  });
});
