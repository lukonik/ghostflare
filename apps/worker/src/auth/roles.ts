import type { AdminActor } from "@ghostflare/database";
import type { listRoles } from "@ghostflare/database/staff";
import type { Login } from "./staff";

const staffRoles = [
  "Owner",
  "Administrator",
  "Super Editor",
  "Editor",
  "Author",
  "Contributor",
] as const;
export type StaffRole = (typeof staffRoles)[number];
export type StaffIdentity = Pick<Login["user"], "id" | "name" | "email"> & { role: StaffRole };

export type AdminIdentity =
  | StaffIdentity
  | {
      role: "Admin Integration";
      id: Exclude<AdminActor, string>;
    };

export function isStaffRole(role: string): role is StaffRole {
  return staffRoles.some((name) => name === role);
}

// Role.permissible and Invite.permissible. Ownership transfer has a separate route.
export function canAssign(actor: StaffRole, role: string) {
  if (!isStaffRole(role) || role === "Owner") return false;
  if (actor === "Owner" || actor === "Administrator") return true;
  return (
    (actor === "Editor" || actor === "Super Editor") &&
    (role === "Author" || role === "Contributor")
  );
}

export type Roles = Awaited<ReturnType<typeof listRoles>>;
