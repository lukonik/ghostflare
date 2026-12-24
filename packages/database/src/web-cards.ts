// Only the validated top-level button renderer writes these markers. Keep
// Koenig's surrounding line breaks in both the stored and reader HTML.
const begin = "<!--kg-gated-block:begin nonMember:";
const end = "<!--kg-gated-block:end-->";
const segments = { free: "status:free", paid: "status:-free" } as const;
export type CardAudience = "anonymous" | keyof typeof segments;
type WebGate =
  | {
      nonMember: false;
      memberSegment: (typeof segments)[keyof typeof segments] | "status:free,status:-free";
    }
  | { nonMember: true; memberSegment: "" };

function marker({ nonMember, memberSegment }: WebGate) {
  return `${begin}${nonMember} memberSegment:"${memberSegment}" -->`;
}

export function gatedWebCard(html: string, web: WebGate) {
  return "\n" + marker(web) + html + end + "\n";
}

const guests = marker({ nonMember: true, memberSegment: "" });
const members = marker({ nonMember: false, memberSegment: "status:free,status:-free" });

// Apply after the post paywall, before passing HTML to any reader or
// deriving text. A search prefix can stop in the middle of a card.
export function filterWebCards(html: string, audience: CardAudience = "anonymous") {
  let start = html.indexOf(begin);
  if (start < 0) return html;
  const allowed =
    audience === "anonymous"
      ? [guests]
      : [members, marker({ nonMember: false, memberSegment: segments[audience] })];
  let result = "";
  let from = 0;
  while (start >= 0) {
    result += html.slice(from, start);
    const stop = html.indexOf(end, start + begin.length);
    if (stop < 0) return result;
    const match = allowed.find((prefix) => html.startsWith(prefix, start));
    if (match) result += html.slice(start + match.length, stop);
    from = stop + end.length;
    start = html.indexOf(begin, from);
  }
  return result + html.slice(from);
}
