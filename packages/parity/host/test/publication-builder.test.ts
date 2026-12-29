import { expect, it } from "vitest";
import { publicationBuilders } from "../publication-fixture";
const now = "2026-01-02T03:04:05.000Z";
function controlled() {
  let id = 0;
  let index = 0;
  const values = {
    now: () => new Date(now),
    hex: () => String(++id).padStart(16, "0"),
    suffix: (length: number) =>
      ["AbC123", "Def456", "Ghi789", "Jkl012", "Mno345"][index++].slice(0, length),
    fullName: () => "A. -- Reed",
    sentence: () => "A line.",
    productAdjective: () => "Blue",
    product: () => "Pen",
    adjective: () => "Bright",
    uuid: () => "00000000-0000-4000-8000-000000000001",
    paragraphs: (count: number) => {
      expect(count).toBe(2);
      return "One.\nTwo.";
    },
  };
  return publicationBuilders(values);
}

// Admin settings/offers.acceptance.test.tsx:265-282.
it("consumes a signup code before generating the retention code", () => {
  expect(controlled().offer()).toStrictEqual({
    id: "695735a50000000000000001",
    name: "Blue Pen",
    code: "blue-pen-abc123",
    display_title: "Blue Pen",
    display_description: "",
    type: "percent",
    cadence: "month",
    amount: 10,
    duration: "once",
    duration_in_months: null,
    currency_restriction: false,
    currency: null,
    status: "active",
    redemption_count: 0,
    redemption_type: "signup",
    tier: null,
    created_at: now,
  });
  expect(controlled().retentionOffer()).toStrictEqual({
    id: "695735a50000000000000001",
    name: "Monthly retention",
    code: "monthly-retention-def456",
    display_title: "",
    display_description: "",
    type: "percent",
    cadence: "month",
    amount: 20,
    duration: "forever",
    duration_in_months: null,
    currency_restriction: false,
    currency: null,
    status: "active",
    redemption_count: 0,
    redemption_type: "retention",
    tier: null,
    created_at: now,
  });
  const { offer, retentionOffer } = controlled();
  expect(offer().code).toBe("blue-pen-abc123");
  expect(retentionOffer().code).toBe("monthly-retention-ghi789");
  expect(offer().code).toBe("blue-pen-jkl012");
});

it("preserves tier identity and spends both suffixes even with explicit codes", () => {
  const { offer, retentionOffer } = controlled();
  const tier = { id: "tier" };
  const rows = retentionOffer.many([
    { code: "B", tier },
    { code: "A", tier },
  ]);
  expect(rows.map((row) => row.code)).toEqual(["B", "A"]);
  expect(rows[0].tier).toBe(tier);
  expect(rows[1].tier).toBe(tier);
  expect(offer().code).toBe("blue-pen-mno345");
  expect(offer.many(0)).toEqual([]);
  expect(retentionOffer.many([])).toEqual([]);
});

// Admin editor/publish/flow-post.test.ts:51,100.
it("returns complete newsletter settings and fresh counts", () => {
  const { newsletter } = controlled();
  const original = newsletter();
  const observed = structuredClone(original);
  if (import.meta.env.MODE === "changed-newsletter-count") observed.count.active_members++;
  expect(original.count.active_members).toBe(0);
  expect(observed).toStrictEqual({
    id: "695735a50000000000000001",
    uuid: "00000000-0000-4000-8000-000000000001",
    name: "Bright newsletter",
    description: null,
    feedback_enabled: true,
    slug: "bright-newsletter-abc123",
    sender_name: "Sender",
    sender_email: null,
    sender_reply_to: "support",
    status: "active",
    visibility: "members",
    subscribe_on_signup: true,
    sort_order: 0,
    header_image: null,
    show_header_icon: true,
    show_header_title: true,
    title_font_category: "serif",
    title_font_weight: "bold",
    title_alignment: "center",
    show_excerpt: true,
    show_feature_image: true,
    body_font_category: "serif",
    footer_content: "",
    show_badge: false,
    show_header_name: true,
    show_post_title_section: true,
    show_comment_cta: true,
    show_share_button: false,
    show_subscription_details: false,
    show_latest_posts: false,
    background_color: "light",
    header_background_color: "transparent",
    button_color: null,
    link_color: null,
    post_title_color: null,
    section_title_color: null,
    divider_color: null,
    button_corners: null,
    button_style: "fill",
    image_corners: null,
    link_style: null,
    divider_style: null,
    created_at: now,
    updated_at: now,
    count: { posts: 0, active_members: 0 },
  });
  const sibling = newsletter();
  original.count.posts++;
  expect(sibling.count).toStrictEqual({ posts: 0, active_members: 0 });
  expect(newsletter().count).toStrictEqual({ posts: 0, active_members: 0 });
});

it("applies newsletter overrides after deriving slugs in index order", () => {
  const { newsletter } = controlled();
  const count = { posts: 5, active_members: 2 };
  const [first, second] = newsletter.many(2, (i) => ({ name: String(i), count }));
  expect(first.count).toBe(count);
  expect(second.count).toBe(count);
  expect([first.name, second.name]).toEqual(["0", "1"]);
  expect([first.slug, second.slug]).toEqual([
    "bright-newsletter-abc123",
    "bright-newsletter-def456",
  ]);
});

// Admin editor/editor-lease.acceptance.test.tsx:280,285.
it("builds standalone draft revisions with a fresh author and two paragraphs in one text node", () => {
  const { postRevision } = controlled();
  const first = postRevision();
  expect(first).toStrictEqual({
    id: "695735a50000000000000001",
    post_id: "695735a50000000000000002",
    lexical:
      '{"root":{"children":[{"children":[{"detail":0,"format":0,"mode":"normal","style":"","text":"One.\\nTwo.","type":"text","version":1}],"direction":"ltr","format":"","indent":0,"type":"paragraph","version":1}],"direction":"ltr","format":"","indent":0,"type":"root","version":1}}',
    title: "A line.",
    feature_image: null,
    feature_image_alt: null,
    feature_image_caption: null,
    custom_excerpt: null,
    post_status: "draft",
    reason: null,
    created_at: now,
    author: { id: "695735a50000000000000003", name: "A. -- Reed", profile_image: null },
  });
  expect(first).not.toHaveProperty("created_at_ts");
  const sibling = postRevision();
  first.author!.name = "Changed";
  expect(sibling.author).toStrictEqual({
    id: "695735a50000000000000006",
    name: "A. -- Reed",
    profile_image: null,
  });
  expect(postRevision().author?.name).toBe("A. -- Reed");
});

it("generates three IDs before overrides and keeps a supplied author", () => {
  const { postRevision } = controlled();
  const author = { id: "author", name: "Staff" };
  const rows = postRevision.many([{ author, id: "revision", post_id: "post" }, { author: null }]);
  expect(rows[0].author).toBe(author);
  expect(rows[1].author).toBeNull();
  expect(rows[1].id).toBe("695735a50000000000000004");
  expect(postRevision().id).toBe("695735a50000000000000007");
});
