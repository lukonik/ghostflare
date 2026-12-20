import { cookieName } from "./staff";

const cacheControl =
  "no-cache, private, no-store, must-revalidate, max-stale=0, post-check=0, pre-check=0";

export function respond(status: number, body: object | string | null, sessionHeaders?: Headers) {
  const headers = new Headers({
    "Cache-Control": cacheControl,
    "Content-Version": "v6.85",
    Vary: "Origin, Accept-Encoding",
  });
  const cookie = sessionHeaders?.get("set-cookie");
  if (cookie?.startsWith(cookieName + "=")) {
    headers.set("set-cookie", cookie.replace(/; Max-Age=\d+/i, ""));
  }
  if (body === null) return new Response(null, { status, headers });
  const text = typeof body === "string";
  headers.set("content-type", (text ? "text/plain" : "application/json") + "; charset=utf-8");
  return new Response(text ? body : JSON.stringify(body), { status, headers });
}

export function failure(
  status: number,
  type: string,
  message: string,
  fields: { code?: string; context?: string; help?: string; property?: string } = {},
  sessionHeaders?: Headers,
) {
  return respond(
    status,
    {
      errors: [
        {
          message,
          context: null,
          type,
          details: null,
          property: null,
          help: null,
          code: null,
          id: crypto.randomUUID(),
          ghostErrorCode: null,
          ...fields,
        },
      ],
    },
    sessionHeaders,
  );
}

export const denied = () =>
  failure(403, "NoPermissionError", "Authorization failed", {
    context:
      "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
  });

// The Admin API wraps model errors and keeps the failed permission as context.
export function forbidden(action: string, resource: string, permission = resource) {
  const context = `You do not have permission to ${action} ${permission}`;
  const verb =
    action === "add"
      ? "save"
      : action === "destroy"
        ? "delete"
        : action === "browse"
          ? "list"
          : action;
  const target = action === "browse" ? resource : resource.slice(0, -1);
  return failure(403, "NoPermissionError", `Permission error, cannot ${verb} ${target}.`, {
    context,
  });
}

export function originError(request: Request, expected: string) {
  const referrer = request.headers.get("referrer") || request.headers.get("referer");
  let actual = request.headers.get("origin");
  if (!actual) {
    try {
      actual = referrer
        ? new URL(referrer).origin
        : request.headers.get("sec-fetch-site") === "cross-site"
          ? null
          : expected;
    } catch {
      actual = null;
    }
  }
  if (actual === expected) return;
  return failure(
    400,
    "BadRequestError",
    !actual || actual === "null"
      ? "Could not determine origin of request. Please ensure an Origin or Referrer header is present."
      : `Request made from incorrect origin. Expected '${expected}' received '${actual}'.`,
  );
}

// Admin key middleware runs before the staff cookie resolver. Tokens have
// their own permission model. Never downgrade them to cookie authentication.
export function authorizationError(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization) return;
  if (!/^Ghost [^ ]/i.test(authorization)) {
    return failure(
      401,
      "UnauthorizedError",
      'Authorization header format is "Authorization: Ghost [token]"',
      { code: "INVALID_AUTH_HEADER" },
    );
  }
  return failure(400, "BadRequestError", "Invalid token", { code: "INVALID_JWT" });
}

const anonymousLimit = 100 * 1024;

export function staffPage(request: Request | URL) {
  const params = request instanceof URL ? request.searchParams : new URL(request.url).searchParams;
  const positive = (value: string | null, fallback: number) =>
    Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
  const page = positive(params.get("page"), 1);
  const limit =
    params.get("limit") === "all" ? 100 : Math.min(100, positive(params.get("limit"), 15));
  return {
    page,
    limit,
    offset: (page - 1) * limit,
    meta(total: number) {
      const pages = Math.max(1, Math.ceil(total / limit));
      return {
        pagination: {
          page,
          limit,
          total,
          pages,
          prev: page > 1 ? page - 1 : null,
          next: page < pages ? page + 1 : null,
        },
      };
    },
  };
}

// Like parseAnonymousBody, check both declared length and streamed bytes
// before credential lookup or consuming the verification budget.
export async function readBody(
  request: Request,
  limit = anonymousLimit,
): Promise<object | Response> {
  if (!request.body) return {};
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const reader = request.body.getReader();
  const length = Number(request.headers.get("content-length"));
  const decoder = new TextDecoder();
  let received = 0;
  let json = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received && type !== "application/json") {
      await reader.cancel();
      return failure(
        415,
        "UnsupportedMediaTypeError",
        "Request body must be JSON, sent with a Content-Type of application/json.",
      );
    }
    if (length > limit || received > limit) {
      await reader.cancel();
      return failure(413, "InternalServerError", "An unexpected error occurred, please try again.");
    }
    json += decoder.decode(value, { stream: true });
  }
  if (!received) return {};
  try {
    const parsed = JSON.parse(json + decoder.decode());
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // Never include fragments of a sign-in payload in a parse error.
  }
  return failure(400, "BadRequestError", "Invalid JSON.");
}
