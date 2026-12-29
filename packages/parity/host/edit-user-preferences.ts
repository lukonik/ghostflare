import { currentUserResponse } from "./boot-fixture";

// Ghost clients/admin/test-utils/acceptance/boot.ts matches the supplied API path by prefix.
export function matchesEditUserPreferences(method: string, apiPath: string) {
  return method === "PUT" && /^\/users\/\w+\/\?include=roles/.test(apiPath);
}

export async function editUserPreferences(request: Request) {
  const body = (await request.clone().json()) as { users?: Record<string, unknown>[] | null };
  const { users } = currentUserResponse();
  return { users: [{ ...users[0], ...body.users?.[0] }] };
}
