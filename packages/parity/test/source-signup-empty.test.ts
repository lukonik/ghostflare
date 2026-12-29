import { test } from "vitest";
import { readerEmail, readerName } from "../comment-fixture";
import { withMemberPublication } from "../member-helpers";
import { viewports } from "../newsletter-editor-helpers";
import { emptySignupRetry } from "../source-signup-expiry";

test.each(viewports)("Empty fields on a signup retry / $width", async (viewport) => {
  await withMemberPublication(
    async (publication) => {
      const { name, email, submit, rejected, finish } = await emptySignupRetry(
        publication,
        viewport,
        "empty",
      );

      await submit.click();
      await rejected("empty", submit, ["", ""], "both");
      await email.pressSequentially(readerEmail);
      await rejected("typed", email, ["", readerEmail], "both");
      await submit.click();
      await rejected("email-only", submit, ["", readerEmail], "name");
      await name.pressSequentially(readerName);
      await rejected("corrected", name, [readerName, readerEmail], "name");
      await finish();
    },
    { port: 28151, memberClock: true },
  );
});
