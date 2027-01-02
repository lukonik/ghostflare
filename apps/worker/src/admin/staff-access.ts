export interface StaffRole {
  id: string;
  name: string;
  description?: string;
}

export const staffSocialFields = [
  "twitter",
  "facebook",
  "linkedin",
  "bluesky",
  "threads",
  "mastodon",
  "tiktok",
  "youtube",
  "instagram",
] as const;
export type StaffSocialField = (typeof staffSocialFields)[number];

export interface StaffUser extends Partial<Record<StaffSocialField, string | null>> {
  id: string;
  name: string;
  email: string;
  slug: string;
  status?: string;
  comment_notifications?: boolean;
  bio?: string | null;
  location?: string | null;
  website?: string | null;
  profile_image?: string | null;
  cover_image?: string | null;
  roles: StaffRole[];
}

export function staffAccess(user: StaffUser) {
  const roles = new Set(user.roles.map((role) => role.name));
  const administrator = roles.has("Owner") || roles.has("Administrator");
  const contributor = roles.has("Contributor");
  const staffSettings = administrator || roles.has("Editor") || roles.has("Super Editor");
  return {
    administrator,
    members: administrator || roles.has("Super Editor"),
    contributor,
    staffSettings,
    ownPostsOnly: contributor || roles.has("Author"),
    canPublish: !contributor,
    canSendTestEmail: staffSettings,
    canManagePostAccess: staffSettings,
  };
}
