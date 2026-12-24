import type { APIRequestContext } from "playwright";
import { expect } from "vitest";
import { checkedAdminJson, type AdminPost } from "./admin-client-helpers";
import { admin, worker } from "./member-helpers";

const paid = "status:-free";
export const paidButton = {
  type: "button",
  version: 1,
  buttonText: "Reserve a berth",
  buttonUrl: "https://example.test/berths/",
  visibility: {
    web: { nonMember: false, memberSegment: paid },
    email: { memberSegment: paid },
  },
};

// Preview and send the actual saved revision. Ghost converts the partial
// settings at render time. The Worker refuses the edit and keeps the draft.
export async function removeButtonEmail(api: APIRequestContext, draft: AdminPost) {
  const path = admin + "posts/" + draft.id + "/?formats=lexical,html,plaintext";
  const read = async () => {
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Read audience", 200, () =>
      api.get(path),
    );
    return posts[0];
  };
  const original = await read();
  const { root } = JSON.parse(original.lexical ?? "");
  const buttons = root.children.filter((card: { type: string }) => card.type === "button");
  expect(buttons).toHaveLength(1);
  expect(buttons[0].visibility).toEqual(paidButton.visibility);
  buttons[0].visibility = { web: buttons[0].visibility.web };
  const edit = await api.put(path, {
    data: { posts: [{ updated_at: original.updated_at, lexical: JSON.stringify({ root }) }] },
  });
  expect(edit.status()).toBe(worker ? 422 : 200);
  if (worker) expect((await edit.json()).errors[0].type).toBe("ValidationError");
  const saved = await read();
  if (worker) {
    expect(saved.updated_at).toBe(original.updated_at);
    expect(saved.lexical).toBe(original.lexical);
  } else {
    expect(JSON.parse(saved.lexical ?? "").root).toEqual(root);
  }
  return saved;
}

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
