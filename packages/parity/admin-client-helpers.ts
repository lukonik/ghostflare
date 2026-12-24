import { createRequire } from "node:module";
import type { APIResponse, Page } from "playwright";
import { assert, expect } from "vitest";
import { fixture } from "./fixture";
import { admin } from "./member-helpers";

export const adminVersion = "v6.0";

export type ApiKey = { id: string; type: string; secret: string; user_id: string | null };
export type AdminPost = {
  id: string;
  uuid: string;
  title: string;
  slug: string;
  status: string;
  visibility: string;
  lexical?: string | null;
  mobiledoc?: string | null;
  html?: string | null;
  url: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  email: unknown;
  authors: { id: string }[];
};
export type PostInput = Partial<
  Pick<
    AdminPost,
    | "title"
    | "slug"
    | "status"
    | "visibility"
    | "lexical"
    | "mobiledoc"
    | "html"
    | "updated_at"
    | "authors"
  >
>;
export type Edit = PostInput & { id: string };
type Options = { formats?: string | string[]; source?: string };
export type AdminPosts = {
  add(data: PostInput, options?: Options): Promise<AdminPost>;
  edit(data: Edit, options?: Options): Promise<AdminPost>;
  read(data: { id: string }, options?: Options): Promise<AdminPost>;
  browse(options: Options & { filter: string }): Promise<AdminPost[]>;
};

const GhostAdminAPI = createRequire(import.meta.url)("@tryghost/admin-api") as new (options: {
  url: string;
  key: string;
  version: string;
}) => { posts: AdminPosts; pages: Pick<AdminPosts, "read" | "edit"> };

export async function adminClientCall<T>(label: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (cause) {
    // Axios configuration, staff sign-ins and invitations can carry credentials.
    const error = cause as { response?: { status?: number }; name?: string } | null;
    const name = error?.name;
    const status = error?.response?.status;
    const kind = name && /^[A-Za-z]+Error$/.test(name) ? name : "request error";
    throw new Error(`${label} failed (${typeof status === "number" ? status : kind})`);
  }
}

function adminClient(origin: string, key: string) {
  assert(/^[a-f0-9]{24}:[a-f0-9]{64}$/.test(key), "Expected a publication-issued Admin key");
  try {
    return new GhostAdminAPI({ url: origin, key, version: adminVersion });
  } catch {
    throw new Error("Construct Admin client failed");
  }
}

export function adminPosts(origin: string, key: string) {
  return adminClient(origin, key).posts;
}

export async function checkedAdminJson<T>(
  label: string,
  status: number,
  request: () => Promise<APIResponse>,
): Promise<T> {
  const response = await adminClientCall(label, request);
  expect(response.status(), label).toBe(status);
  return adminClientCall(label + " JSON response", () => response.json());
}

export async function adminIntegration(
  page: Pick<Page, "request">,
  origin: string,
  password: string,
  name: string,
) {
  const staff = page.request;
  const signedIn = await adminClientCall("Staff sign-in", () =>
    staff.post(admin + "session/", { data: { username: fixture.email, password } }),
  );
  expect(signedIn.status(), "Staff sign-in").toBe(201);
  const { integrations } = await checkedAdminJson<{ integrations: { api_keys: ApiKey[] }[] }>(
    "Issue integration credentials",
    201,
    () => staff.post(admin + "integrations/", { data: { integrations: [{ name }] } }),
  );
  const keys = integrations[0].api_keys;
  const key = keys.find(({ type }) => type === "admin");
  assert(key && key.user_id === null, "Expected an Admin integration key");
  const contentKey = keys.find(({ type }) => type === "content")?.secret;
  assert(contentKey && /^[a-f0-9]{26}$/.test(contentKey), "Expected an integration Content key");
  const { posts, pages } = adminClient(origin, key.secret);
  return { posts, pages, adminKey: key.secret, contentKey };
}
