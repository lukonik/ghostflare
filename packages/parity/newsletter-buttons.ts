export const buttonAudiences = [
  "complementary",
  "shared guest",
  "hidden web",
  "legacy hidden",
  "legacy public",
] as const;

// Keep each recipient's email button fixed while the web audiences change.
// In the shared case, the same member sees the other button on the site.
export function newsletterButtons(audience: (typeof buttonAudiences)[number]) {
  const shared = audience === "shared guest";
  const hidden = audience === "hidden web";
  const legacy = audience === "legacy hidden" || audience === "legacy public";
  const publicWeb = audience === "legacy public";
  const forFree = {
    type: "button",
    version: 1,
    buttonText: "Reserve a berth",
    buttonUrl: "https://example.test/berths/",
    visibility: legacy
      ? { emailOnly: !publicWeb, segment: "status:free" }
      : {
          web: hidden
            ? { nonMember: false, memberSegment: "" }
            : {
                nonMember: shared,
                memberSegment: shared ? "status:-free" : "status:free,status:-free",
              },
          email: { memberSegment: "status:free" },
        },
  };
  const forPaid = {
    type: "button",
    version: 1,
    buttonText: "Visit the quay",
    buttonUrl: "https://example.test/quay/",
    visibility: legacy
      ? { showOnWeb: publicWeb, showOnEmail: true, segment: "status:paid" }
      : {
          web: { nonMember: !hidden, memberSegment: shared ? "status:free" : "" },
          email: { memberSegment: "status:-free" },
        },
  };
  const webOnly = [];
  if (publicWeb) {
    webOnly.push({
      type: "button",
      version: 1,
      buttonText: "Check the tide",
      buttonUrl: "https://example.test/tide/",
      visibility: { showOnWeb: true, showOnEmail: false, segment: "status:paid" },
    });
  }
  return { forFree, forPaid, webOnly };
}
