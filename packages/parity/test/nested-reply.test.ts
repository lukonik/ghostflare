import { test } from "vitest";
import { reply } from "../comment-fixture";
import { compareReplies } from "../reply-comparison";

test(
  "The questioner sees the saved answer and can cancel or respond to it by pointer or keyboard",
  { timeout: 150_000 },
  () =>
    compareReplies(2814, {
      button: {
        html: "<p>" + reply + "</p>",
        text: reply,
        preview: reply,
        offset: { desktop: 116.5, phone: 108.875 },
      },
      keyboard: {
        html: "<p>Tickets   &amp; maps are available on the ferry. Arrive before eight to collect a ticket at the kiosk near the pier.</p>",
        text: "Tickets & maps are available on the ferry. Arrive before eight to collect a ticket at the kiosk near the pier.",
        // The header stops after 100 characters. The API retains the entire snippet.
        preview:
          "Tickets & maps are available on the ferry. Arrive before eight to collect a ticket at the kiosk near",
        offset: { desktop: 141.25, phone: 153.875 },
      },
    }),
);
