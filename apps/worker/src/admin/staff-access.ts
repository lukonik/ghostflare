export interface StaffRole {
  id: string;
  name: string;
  description?: string;
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  slug: string;
  status?: string;
  roles: StaffRole[];
}

export function staffAccess(user: StaffUser) {
  const roles = new Set(user.roles.map((role) => role.name));
  const administrator = roles.has("Owner") || roles.has("Administrator");
  const contributor = roles.has("Contributor");
  const staffSettings = administrator || roles.has("Editor") || roles.has("Super Editor");
  return {
    administrator,
    contributor,
    staffSettings,
    ownPostsOnly: contributor || roles.has("Author"),
    canPublish: !contributor,
    canManagePostAccess: staffSettings,
  };
}
