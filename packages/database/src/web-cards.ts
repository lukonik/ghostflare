// Only the validated top-level button renderer writes these markers. Keep
// Koenig's surrounding line breaks in both the stored and reader HTML.
const begin = '<!--kg-gated-block:begin nonMember:false memberSegment:"';
const end = "<!--kg-gated-block:end-->";
const segments = { free: "status:free", paid: "status:-free" } as const;
export type CardAudience = "anonymous" | keyof typeof segments;
type MemberSegment = (typeof segments)[keyof typeof segments];

function marker(segment: MemberSegment) {
  return begin + segment + '" -->';
}

export function memberCard(html: string, segment: MemberSegment) {
  return "\n" + marker(segment) + html + end + "\n";
}

// Apply after the post paywall, before passing HTML to any reader or
// deriving text. A search prefix can stop in the middle of a card.
export function filterWebCards(html: string, audience: CardAudience = "anonymous") {
  let start = html.indexOf(begin);
  if (start < 0) return html;
  const allowed = audience === "anonymous" ? null : marker(segments[audience]);
  let result = "";
  let from = 0;
  while (start >= 0) {
    result += html.slice(from, start);
    const stop = html.indexOf(end, start + begin.length);
    if (stop < 0) return result;
    if (allowed && html.startsWith(allowed, start))
      result += html.slice(start + allowed.length, stop);
    from = stop + end.length;
    start = html.indexOf(begin, from);
  }
  return result + html.slice(from);
}
