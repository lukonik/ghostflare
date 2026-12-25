import type { PublicationSettings } from "@ghostflare/database/staff";

// Both settings APIs derive these read-only fields from the saved policy.
export function signupSettings(policy: PublicationSettings["members_signup_access"]) {
  return {
    members_signup_access: policy,
    members_enabled: policy !== "none",
    members_invite_only: policy === "invite",
    allow_self_signup: policy === "all",
  };
}
