import { fixtureBuilder, generateId, generateSlug, type IdentityValues } from "./fixture-builder";

// Ghost test-data builders/staff-user.ts and changelog.ts
type StaffValues = IdentityValues & {
  fullName: () => string;
  email: () => string;
  productAdjective: () => string;
  productName: () => string;
  suffix: (length: number) => string;
  sentence: () => string;
};
type StaffRole = {
  id: string;
  name: "Owner" | "Administrator" | "Editor" | "Super Editor" | "Author" | "Contributor";
  description: string;
  created_at: string;
  updated_at: string;
};
type StaffUser = {
  id: string;
  name: string;
  slug: string;
  email: string;
  profile_image: string | null;
  cover_image: string | null;
  bio: string | null;
  website: string | null;
  location: string | null;
  facebook: string | null;
  twitter: string | null;
  accessibility: string | null;
  status: "active" | "inactive";
  meta_title: string | null;
  meta_description: string | null;
  tour: string | null;
  last_seen: string;
  comment_notifications: boolean;
  free_member_signup_notification: boolean;
  paid_subscription_started_notification: boolean;
  paid_subscription_canceled_notification: boolean;
  mention_notifications: boolean;
  recommendation_notifications: boolean;
  milestone_notifications: boolean;
  donation_notifications: boolean;
  gift_subscription_notifications: boolean;
  created_at: string;
  updated_at: string;
  url: string;
  roles: StaffRole[];
  threads: string | null;
  bluesky: string | null;
  linkedin: string | null;
  instagram: string | null;
  youtube: string | null;
  tiktok: string | null;
  mastodon: string | null;
};
type StaffInvite = {
  id: string;
  role_id: string;
  status: "sent";
  email: string;
  expires: number;
  created_at: string;
  updated_at: string;
};
type ChangelogEntry = {
  slug: string;
  title: string;
  custom_excerpt: string | null;
  url: string;
  published_at: string;
  featured: "true" | "false";
  feature_image?: string;
  html?: string;
};

export function staffBuilders(v: StaffValues) {
  const staffRole = fixtureBuilder<StaffRole>(() => {
    const now = v.now().toISOString();
    return {
      id: generateId(v),
      name: "Author",
      description: "Authors",
      created_at: now,
      updated_at: now,
    };
  });
  const staffUser = fixtureBuilder<StaffUser>(() => {
    const now = v.now().toISOString();
    const name = v.fullName();
    const slug = generateSlug(name);
    return {
      id: generateId(v),
      name,
      slug,
      email: v.email().toLowerCase(),
      profile_image: null,
      cover_image: null,
      bio: null,
      website: null,
      location: null,
      facebook: null,
      twitter: null,
      accessibility: null,
      status: "active",
      meta_title: null,
      meta_description: null,
      tour: null,
      last_seen: now,
      comment_notifications: true,
      free_member_signup_notification: true,
      paid_subscription_started_notification: true,
      paid_subscription_canceled_notification: false,
      mention_notifications: true,
      recommendation_notifications: true,
      milestone_notifications: true,
      donation_notifications: true,
      gift_subscription_notifications: true,
      created_at: now,
      updated_at: now,
      url: `http://localhost:2368/author/${slug}/`,
      roles: [staffRole()],
      threads: null,
      bluesky: null,
      linkedin: null,
      instagram: null,
      youtube: null,
      tiktok: null,
      mastodon: null,
    };
  });
  const staffInvite = fixtureBuilder<StaffInvite>(() => {
    const now = v.now().toISOString();
    return {
      id: generateId(v),
      role_id: staffRole().id,
      status: "sent",
      email: v.email().toLowerCase(),
      expires: v.now().getTime() + 86400000,
      created_at: now,
      updated_at: now,
    };
  });
  const changelogEntry = fixtureBuilder<ChangelogEntry>(() => {
    const title = v.productAdjective() + " " + v.productName();
    const slug = generateSlug(title) + "-" + v.suffix(6).toLowerCase();
    return {
      slug,
      title,
      custom_excerpt: v.sentence(),
      url: `https://ghost.org/changelog/${slug}/`,
      published_at: v.now().toISOString(),
      featured: "false",
    };
  });
  return { staffRole, staffUser, staffInvite, changelogEntry };
}
