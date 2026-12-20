import type { NewsletterAudience } from "@ghostflare/database/members";

type Segment = NonNullable<NewsletterAudience["segments"]>[number];

// Both quoted slugs and Admin's older bare slugs are accepted. Never drop an
// unknown term from a union or reinterpret it as "all subscribers".
function segment(value: string): Segment | undefined {
  if (value === "status:free") return "free";
  if (value === "status:-free") return "nonFree";
  if (value === "status:paid") return "paid";
  if (value === "status:comped") return "comped";
  const tier = /^(tier|tier_id):(?:'([\p{L}\p{N}_-]+)'|([\p{L}\p{N}_][\p{L}\p{N}_-]*))$/u.exec(
    value,
  );
  if (!tier) return;
  const name = tier[2] ?? tier[3];
  return tier[1] === "tier" ? { tierSlug: name } : { tierId: name };
}

// The publish query carries only the union, without the newsletter scope
// that surrounds it in the member count request.
export function recipientSegments(expression: string) {
  const segments: Segment[] = [];
  for (const term of expression.split(",")) {
    const parsed = segment(term.trim());
    if (!parsed) return;
    segments.push(parsed);
  }
  return segments;
}

// getNewsletterRecipientFilter scopes every count. The picker appends a
// single term for a checkbox and a parenthesized union for the whole list.
export function newsletterFilter(filter: string): NewsletterAudience | undefined {
  const [scope, enabled, ...terms] = filter.split("+");
  const slug = /^newsletters\.slug:(?:'([\p{L}\p{N}_-]+)'|([\p{L}\p{N}_][\p{L}\p{N}_-]*))$/u.exec(
    scope,
  );
  if (!slug || enabled !== "email_disabled:0") return;
  const newsletterSlug = slug[1] ?? slug[2];
  const paidOnly = terms[0] === "status:-free";
  if (paidOnly) terms.shift();
  if (!terms.length) return { newsletterSlug, paidOnly };
  if (terms.length !== 1) return;
  const [expression] = terms;
  const union = expression.startsWith("(") && expression.endsWith(")");
  if (!union && expression.includes(",")) return;
  const segments = recipientSegments(union ? expression.slice(1, -1) : expression);
  if (!segments) return;
  return { newsletterSlug, paidOnly, segments };
}
