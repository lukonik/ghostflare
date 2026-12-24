// Only validated top-level buttons, callouts, images and files write these markers. Keep
// Koenig's surrounding line breaks in both the stored and reader HTML.
const begin = "<!--kg-gated-block:begin nonMember:";
const end = "<!--kg-gated-block:end-->";
type Segment = "status:free" | "status:-free";
export type CardAudience = "anonymous" | "free" | "paid";
type WebGate =
  | { nonMember: false; memberSegment: Segment | "status:free,status:-free" }
  | { nonMember: true; memberSegment: Segment | "" };

function marker({ nonMember, memberSegment }: WebGate) {
  return `${begin}${nonMember} memberSegment:"${memberSegment}" -->`;
}

export function gatedWebCard(html: string, web: WebGate) {
  return "\n" + marker(web) + html + end + "\n";
}

// The guest flag admits anonymous readers only. A signed-in reader must
// match the member segment even when guests can see the same card.
const guestsAndFree = marker({ nonMember: true, memberSegment: "status:free" });
const guestsAndPaid = marker({ nonMember: true, memberSegment: "status:-free" });
const members = marker({ nonMember: false, memberSegment: "status:free,status:-free" });
const allowed: Record<CardAudience, string[]> = {
  anonymous: [marker({ nonMember: true, memberSegment: "" }), guestsAndFree, guestsAndPaid],
  free: [members, marker({ nonMember: false, memberSegment: "status:free" }), guestsAndFree],
  paid: [members, marker({ nonMember: false, memberSegment: "status:-free" }), guestsAndPaid],
};

// Apply after the post paywall, before passing HTML to any reader or
// deriving text. A search prefix can stop in the middle of a card.
export function filterWebCards(html: string, audience: CardAudience = "anonymous") {
  let start = html.indexOf(begin);
  if (start < 0) return html;
  let result = "";
  let from = 0;
  while (start >= 0) {
    result += html.slice(from, start);
    const stop = html.indexOf(end, start + begin.length);
    if (stop < 0) return result;
    const match = allowed[audience].find((prefix) => html.startsWith(prefix, start));
    if (match) result += html.slice(start + match.length, stop);
    from = stop + end.length;
    start = html.indexOf(begin, from);
  }
  return result + html.slice(from);
}
