import { Buffer } from "node:buffer";
import { lookupApiKey, recordStaffActivity } from "@ghostflare/database";
import { decodeProtectedHeader, errors, jwtVerify } from "jose";
import { failure } from "./http";
import { isStaffRole, type StaffIdentity } from "./roles";
import type { StaffEnv } from "./staff";

export type AdminToken =
  | { kind: "staff"; user: StaffIdentity; keyId: string }
  | { kind: "integration"; integrationId: string; keyId: string };

const badToken = () => failure(400, "BadRequestError", "Invalid token", { code: "INVALID_JWT" });
const unknownKey = () =>
  failure(401, "UnauthorizedError", "Unknown Admin API Key", { code: "UNKNOWN_ADMIN_API_KEY" });
const invalid = (reason: string) =>
  failure(401, "UnauthorizedError", "Invalid token: " + reason, { code: "INVALID_JWT" });

async function verify(token: string, secret: string, version?: string) {
  // Only the router's recognized legacy prefixes require an exact version.
  const audience = version ? new RegExp(`/?${version}/admin/?$`) : /\/?admin\/?$/;
  if (token.endsWith(".")) return invalid("jwt signature is required");
  try {
    const { payload } = await jwtVerify(token, Buffer.from(secret, "hex"), {
      algorithms: ["HS256"],
    });
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.some((value) => typeof value === "string" && audience.test(value)))
      return invalid("jwt audience invalid. expected: " + audience);

    // jsonwebtoken's maxAge is exclusive at 300 seconds and requires iat
    // even without exp. jose's maxTokenAge uses a different boundary.
    if (!Number.isFinite(payload.iat)) return invalid("iat required when maxAge is specified");
    if (Math.floor(Date.now() / 1000) >= Math.floor(payload.iat! + 300))
      return invalid("maxAge exceeded");
  } catch (error) {
    // Never pass library diagnostics or decoded claims into the response.
    if (error instanceof errors.JOSEAlgNotAllowed) return invalid("invalid algorithm");
    if (error instanceof errors.JWTExpired) return invalid("jwt expired");
    if (error instanceof errors.JWTClaimValidationFailed) {
      if (error.claim === "nbf")
        return invalid(error.reason === "invalid" ? "invalid nbf value" : "jwt not active");
      if (error.claim === "exp") return invalid("invalid exp value");
      if (error.claim === "iat") return invalid("iat required when maxAge is specified");
    }
    if (error instanceof errors.JWTInvalid) return badToken();
    return invalid("invalid signature");
  }
}

// tokenPermissionCheck plus the Admin Integration role, limited to the
// resources this Worker implements. New endpoints need an explicit grant.
const integrationMethods = new Map<string, string[]>([
  ["site", ["GET"]],
  ["config", ["GET"]],
  ["settings", ["GET"]],
  ["users", ["GET"]],
  ["roles", ["GET"]],
  ["invites", ["POST"]],
  ["webhooks", ["POST", "PUT", "DELETE"]],
  ["posts", ["GET", "POST", "PUT", "DELETE"]],
  ["pages", ["GET", "POST", "PUT", "DELETE"]],
  ["tags", ["GET", "POST", "PUT", "DELETE"]],
  ["members", ["GET", "POST", "PUT", "DELETE"]],
  ["tiers", ["GET", "POST", "PUT"]],
  ["newsletters", ["GET", "POST", "PUT"]],
  ["comments", ["GET", "POST", "PUT"]],
  ["themes", ["POST", "PUT"]],
  ["images", ["POST"]],
  ["media", ["POST"]],
  ["files", ["POST"]],
]);

function permissionError(request: Request, actor: AdminToken) {
  const path = new URL(request.url).pathname.slice("/ghost/api/admin/".length).replace(/\/$/, "");
  const method = request.method;
  const action = method + " " + path.toLowerCase();
  if (actor.kind === "staff") {
    if (["DELETE db", "PUT users/owner", "POST authentication/reset"].includes(action))
      return failure(
        403,
        "NoPermissionError",
        "Staff tokens are not allowed to access this endpoint",
      );
    if (actor.user.role === "Owner" || actor.user.role === "Administrator") return;
  }

  // The integration middleware passes db GET/POST to the role check.
  // Only staff administrators hold these grants on a custom publication.
  if (action === "GET db" || action === "POST db" || action === "POST db/backup") {
    const operation =
      method === "GET"
        ? "export_content"
        : path === "db/backup"
          ? "backup_content"
          : "import_content";
    return failure(403, "NoPermissionError", `You do not have permission to ${operation} db`);
  }
  if (actor.kind === "staff") return;
  const [resource, id] = path.split("/");
  if (!integrationMethods.get(resource)?.includes(method))
    return failure(
      403,
      "NoPermissionError",
      "API tokens do not have permission to access this endpoint",
    );
  if (resource === "users" && id) {
    // Ghost 6.85's permissionOnlySelf has no user for an integration.
    // Reproduce its closed response without ever reading a personal key.
    if (id !== "slug" && id !== "email" && /^users\/[^/]+\/token$/.test(path))
      return failure(
        500,
        "InternalServerError",
        "An unexpected error occurred, please try again.",
        {
          code: "UNEXPECTED_ERROR",
        },
      );
    try {
      if (decodeURIComponent(id) === "me")
        return failure(404, "NotFoundError", "Resource not found error, cannot read user.", {
          context: "User not found.",
        });
    } catch {
      return failure(400, "BadRequestError", "Invalid user identifier.");
    }
  }
}

// Only a request without an Authorization header may try the staff session.
// Lookup on every request so revocation, rotation and role changes take effect.
export async function authenticateAdminToken(
  request: Request,
  env: Pick<StaffEnv, "DB">,
  version?: string,
): Promise<AdminToken | Response | undefined> {
  const authorization = request.headers.get("authorization");
  if (!authorization) return;
  const [scheme, token] = authorization.split(" ");
  if (!/^Ghost$/i.test(scheme) || !token)
    return failure(
      401,
      "UnauthorizedError",
      'Authorization header format is "Authorization: Ghost [token]"',
      { code: "INVALID_AUTH_HEADER" },
    );

  if (!/^[\w-]+\.[\w-]+\.[\w-]*$/.test(token)) return badToken();
  let kid;
  try {
    kid = decodeProtectedHeader(token).kid;
  } catch {
    return badToken();
  }
  if (!kid || typeof kid !== "string")
    return failure(400, "BadRequestError", "Admin API kid missing.", {
      code: "MISSING_ADMIN_API_KID",
    });

  const key = await lookupApiKey(env.DB, kid);
  if (!key) return unknownKey();
  if (key.type !== "admin")
    return failure(401, "UnauthorizedError", "Invalid API Key type", {
      code: "INVALID_API_KEY_TYPE",
    });
  const error = await verify(token, key.secret, version);
  if (error) return error;

  let actor: AdminToken;
  if (key.user_id) {
    if (!key.user || key.user.id !== key.user_id || key.user.status !== "active")
      return unknownKey();
    const { id, name, email, role } = key.user;
    if (!isStaffRole(role)) return unknownKey();
    await recordStaffActivity(env.DB, id, key.user.lastSeen);
    actor = { kind: "staff", user: { id, name, email, role }, keyId: key.id };
  } else {
    if (!key.integration_id) return unknownKey();
    actor = { kind: "integration", integrationId: key.integration_id, keyId: key.id };
  }
  return permissionError(request, actor) ?? actor;
}
