export const buttonAudiences = [
  "complementary",
  "shared guest",
  "hidden web",
  "legacy hidden",
] as const;

// Keep each recipient's email button fixed while the web audiences change.
// In the shared case, the same member sees the other button on the site.
export function newsletterButtons(audience: (typeof buttonAudiences)[number]) {
  const shared = audience === "shared guest";
  const hidden = audience === "hidden web";
  const legacy = audience === "legacy hidden";
  const forFree = {
    type: "button",
    version: 1,
    buttonText: "Reserve a berth",
    buttonUrl: "https://example.test/berths/",
    visibility: legacy
      ? { emailOnly: true, segment: "status:free" }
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
      ? { showOnWeb: false, showOnEmail: true, segment: "status:paid" }
      : {
          web: { nonMember: !hidden, memberSegment: shared ? "status:free" : "" },
          email: { memberSegment: "status:-free" },
        },
  };
  return { forFree, forPaid };
}
