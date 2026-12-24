// Keep each recipient's email button fixed while the web audiences change.
// In the shared case, the same member sees the other button on the site.
export function newsletterButtons(audience: "complementary" | "shared guest" | "hidden web") {
  const shared = audience === "shared guest";
  const hidden = audience === "hidden web";
  const forFree = {
    type: "button",
    version: 1,
    buttonText: "Reserve a berth",
    buttonUrl: "https://example.test/berths/",
    visibility: {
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
    visibility: {
      web: { nonMember: !hidden, memberSegment: shared ? "status:free" : "" },
      email: { memberSegment: "status:-free" },
    },
  };
  return { forFree, forPaid };
}
