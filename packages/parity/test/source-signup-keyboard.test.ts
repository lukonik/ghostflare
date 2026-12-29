import { test } from "vitest";
import { readerEmail, readerName } from "../comment-fixture";
import { withMemberPublication } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { emptySignupRetry } from "../source-signup-expiry";

test.each(viewports)("Enter on a signup retry / $width", async (viewport) => {
  await withMemberPublication(
    async (publication) => {
      const { reader, name, email, rejected, finish } = await emptySignupRetry(
        publication,
        viewport,
        "keyboard",
      );
      // Use the current focus for each Enter, without refocusing the expected input.
      const enter = () => reader.keyboard.press("Enter");
      await enter();
      await rejected("empty", name, ["", ""], "both");
      await name.pressSequentially(readerName);
      await rejected("typed", name, [readerName, ""], "both");
      await enter();
      await rejected("name-only", name, [readerName, ""], "email");
      await email.pressSequentially(readerEmail);
      await rejected("corrected", email, [readerName, readerEmail], "email");
      await finish(undefined, enter);
    },
    { port: 28153, memberClock: true },
  );
});
