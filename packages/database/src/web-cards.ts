// Only the validated top-level button renderer writes these markers. Keep
// Koenig's surrounding line breaks in both the stored and reader HTML.
const begin = '<!--kg-gated-block:begin nonMember:false memberSegment:"status:free" -->';
const end = "<!--kg-gated-block:end-->";

export function freeMemberCard(html: string) {
  return "\n" + begin + html + end + "\n";
}

// Apply after the post paywall, before passing HTML to any reader or
// deriving text. A search prefix can stop in the middle of a card.
export function filterWebCards(html: string, freeMember = false) {
  let start = html.indexOf(begin);
  if (start < 0) return html;
  let result = "";
  let from = 0;
  while (start >= 0) {
    result += html.slice(from, start);
    const body = start + begin.length;
    const stop = html.indexOf(end, body);
    if (stop < 0) return result;
    if (freeMember) result += html.slice(body, stop);
    from = stop + end.length;
    start = html.indexOf(begin, from);
  }
  return result + html.slice(from);
}
