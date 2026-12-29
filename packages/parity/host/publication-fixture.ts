import { fixtureBuilder, generateId, generateSlug, type IdentityValues } from "./fixture-builder";
import { buildLexicalParagraph } from "./lexical";

// Ghost test-data builders/offer.ts, newsletter.ts and standalone postRevision from post.ts.
type PublicationValues = IdentityValues & {
  productAdjective: () => string;
  product: () => string;
  suffix: (length: number) => string;
  adjective: () => string;
  uuid: () => string;
  paragraphs: (count: number) => string;
  sentence: () => string;
  fullName: () => string;
};
type Offer = {
  id: string;
  name: string;
  code: string;
  display_title: string;
  display_description: string;
  type: "percent" | "fixed" | "trial";
  cadence: "month" | "year";
  amount: number;
  duration: "once" | "repeating" | "forever" | "trial";
  duration_in_months: number | null;
  currency_restriction: boolean;
  currency: string | null;
  status: "active" | "archived";
  redemption_count: number;
  redemption_type: "signup" | "retention";
  tier: { id: string; name?: string } | null;
  created_at?: string;
  last_redeemed?: string;
};
type Newsletter = {
  id: string;
  uuid: string;
  name: string;
  description: string | null;
  feedback_enabled: boolean;
  slug: string;
  sender_name: string | null;
  sender_email: string | null;
  sender_reply_to: string;
  status: "active" | "archived";
  visibility: "members" | "paid";
  subscribe_on_signup: boolean;
  sort_order: number;
  header_image: string | null;
  show_header_icon: boolean;
  show_header_title: boolean;
  title_font_category: "serif" | "sans_serif";
  title_font_weight: "normal" | "medium" | "semibold" | "bold";
  title_alignment: "left" | "center";
  show_excerpt: boolean;
  show_feature_image: boolean;
  body_font_category: "serif" | "sans_serif";
  footer_content: string | null;
  show_badge: boolean;
  show_header_name: boolean;
  show_post_title_section: boolean;
  show_comment_cta: boolean;
  show_share_button: boolean;
  show_subscription_details: boolean;
  show_latest_posts: boolean;
  background_color: string;
  header_background_color: string;
  button_color: string | null;
  link_color: string | null;
  post_title_color: string | null;
  section_title_color: string | null;
  divider_color: string | null;
  button_corners: string | null;
  button_style: string | null;
  image_corners: string | null;
  link_style: string | null;
  divider_style: string | null;
  created_at: string;
  updated_at: string;
  count: { posts: number; active_members: number };
};
type Revision = {
  id: string;
  post_id: string;
  lexical: string | null;
  title: string | null;
  feature_image: string | null;
  feature_image_alt: string | null;
  feature_image_caption: string | null;
  custom_excerpt: string | null;
  post_status: "draft" | "published" | "scheduled" | "sent";
  reason: string | null;
  created_at: string;
  created_at_ts?: number;
  author?: { id: string; name: string; profile_image?: string | null } | null;
};
export function publicationBuilders(v: PublicationValues) {
  const suffix = () => v.suffix(6).toLowerCase();
  const offer = fixtureBuilder<Offer>(() => {
    const name = v.productAdjective() + " " + v.product();
    return {
      id: generateId(v),
      name,
      code: generateSlug(name) + "-" + suffix(),
      display_title: name,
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
      created_at: v.now().toISOString(),
    };
  });
  const retentionOffer = fixtureBuilder<Offer>(() => ({
    ...offer(),
    name: "Monthly retention",
    code: "monthly-retention-" + suffix(),
    display_title: "",
    display_description: "",
    amount: 20,
    duration: "forever",
    redemption_type: "retention",
  }));
  const newsletter = fixtureBuilder<Newsletter>(() => {
    const now = v.now().toISOString();
    const name = v.adjective() + " newsletter";
    return {
      id: generateId(v),
      uuid: v.uuid(),
      name,
      description: null,
      feedback_enabled: true,
      slug: generateSlug(name) + "-" + suffix(),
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
    };
  });
  const postRevision = fixtureBuilder<Revision>(() => {
    const content = v.paragraphs(2);
    return {
      id: generateId(v),
      post_id: generateId(v),
      lexical: buildLexicalParagraph(content),
      title: v.sentence(),
      feature_image: null,
      feature_image_alt: null,
      feature_image_caption: null,
      custom_excerpt: null,
      post_status: "draft",
      reason: null,
      created_at: v.now().toISOString(),
      author: { id: generateId(v), name: v.fullName(), profile_image: null },
    };
  });
  return { offer, retentionOffer, newsletter, postRevision };
}
