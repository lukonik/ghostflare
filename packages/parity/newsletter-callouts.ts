import { expect } from "vitest";

const members = "status:free,status:-free";
function notice(label: string, url: string, webSegment: string, emailSegment: string) {
  const card = {
    type: "callout",
    version: 1,
    calloutEmoji: "",
    backgroundColor: "green",
    calloutText: `<strong>${label}</strong> <a href="${url}">Directions</a>`,
    visibility: {
      web: { nonMember: false, memberSegment: webSegment },
      email: { memberSegment: emailSegment },
    },
  };
  return { label, url, card };
}

// The web audience alone would show both the berth and the cabin to a
// complimentary reader, and hide the timetable from both subscribers.
const berth = notice("Berth", "https://example.test/berth/", members, "status:free");
const timetable = notice("Timetable", "https://example.test/timetable/", "", "status:-free");
const cabin = notice("Cabin", "https://example.test/cabin/", "status:-free", members);
const deck = notice("Deck", "https://example.test/deck/", "status:free", "");
const notices = [berth, timetable, cabin, deck];
export const newsletterCallouts = notices.map(({ card }) => card);

export function checkCalloutEmail(
  audience: "free" | "paid" | "all",
  introduction: string,
  message: { html: string; plaintext: string; preheader: string | null; article: string | null },
) {
  const visible =
    audience === "free" ? [berth, cabin] : audience === "paid" ? [timetable, cabin] : [cabin];
  const links = visible.map(({ label, url }) => `${label} Directions [${url}]`);
  const header = introduction + "\n\n" + links.join("");
  expect.soft(message.preheader, audience + " preheader").toBe(header);
  for (const notice of notices) {
    const { label, url } = notice;
    expect
      .soft(message.article?.includes(label), audience + " article " + label)
      .toBe(visible.includes(notice));
    if (!visible.includes(notice)) {
      for (const output of [message.html, message.plaintext]) {
        expect.soft(output, audience + " hidden text").not.toContain(label);
        expect.soft(output, audience + " hidden destination").not.toContain(url);
      }
    }
  }
  return visible;
}
