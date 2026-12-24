export const buttonAudiences = [
  "complementary",
  "shared guest",
  "hidden web",
  "unknown web",
  "legacy hidden",
  "legacy public",
  "legacy omitted email",
  "legacy omitted web",
  "no legacy flags",
] as const;

// Keep each recipient's email button fixed while the web audiences change.
// In the shared case, the same member sees the other button on the site.
export function newsletterButtons(audience: (typeof buttonAudiences)[number]) {
  const shared = audience === "shared guest";
  const hidden = audience === "hidden web";
  const omitWeb = audience === "legacy omitted web" || audience === "no legacy flags";
  const publicWeb = audience === "legacy public" || audience === "legacy omitted email" || omitWeb;
  const legacy = audience === "legacy hidden" || publicWeb;
  const webFlag = omitWeb ? {} : { showOnWeb: publicWeb };
  // An unrecognized segment hides the card even when guests are allowed.
  const web = (nonMember: boolean, memberSegment: string) => ({
    nonMember,
    memberSegment: audience === "unknown web" ? "status:gold" : memberSegment,
  });
  const forFree = {
    type: "button",
    version: 1,
    buttonText: "Reserve a berth",
    buttonUrl: "https://example.test/berths/",
    visibility: legacy
      ? { emailOnly: !publicWeb, segment: "status:free" }
      : {
          web: hidden
            ? web(false, "")
            : web(shared, shared ? "status:-free" : "status:free,status:-free"),
          email: { memberSegment: "status:free" },
        },
  };
  const forPaid = {
    type: "button",
    version: 1,
    buttonText: "Visit the quay",
    buttonUrl: "https://example.test/quay/",
    visibility: legacy
      ? { ...webFlag, showOnEmail: true, segment: "status:paid" }
      : {
          web: web(!hidden, shared ? "status:free" : ""),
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
      visibility: { ...webFlag, showOnEmail: false, segment: "status:paid" },
    });
  }
  if (omitWeb) {
    webOnly.push({
      type: "button",
      version: 1,
      buttonText: "Find the ferry",
      buttonUrl: "https://example.test/ferry/",
      visibility: { showOnEmail: false },
    });
  }
  // Without showOnEmail, even a saved paid segment reaches both subscribers.
  const forEveryone: [string, { showOnWeb?: boolean; showOnEmail?: boolean; segment?: string }][] =
    [];
  if (audience === "legacy omitted email") {
    forEveryone.push(
      ["Bay", { showOnWeb: false, segment: "status:paid" }],
      ["Dock", { showOnWeb: true, segment: "status:paid" }],
      ["Cove", { showOnWeb: false }],
      ["Port", { showOnWeb: true }],
    );
  } else if (audience === "legacy omitted web") {
    forEveryone.push(["Bay", { showOnEmail: true }]);
  } else if (audience === "no legacy flags") {
    forEveryone.push(
      ["Bay", { segment: "status:paid" }],
      ["Dock", {}],
      ["Cove", { segment: "status:-free+status:-paid" }],
    );
  }
  const sharedButtons = forEveryone.map(([buttonText, visibility]) => ({
    type: "button",
    version: 1,
    buttonText,
    buttonUrl: `https://example.test/${buttonText.toLowerCase()}/`,
    visibility,
  }));
  return { forFree, forPaid, webOnly, sharedButtons };
}
