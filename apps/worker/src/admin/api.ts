export class AdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly context?: string,
  ) {
    super(message);
  }
}

// Keep session cookies in the browser. Even authenticated screens go through the public API.
export async function adminRequest(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
  expectedWriter?: string,
) {
  const headers = new Headers({ "Accept-Version": "v6.0" });
  if (expectedWriter !== undefined) headers.set("X-Ghostflare-Draft-Writer", expectedWriter);
  if (!(body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch("/ghost/api/admin/" + path, {
    method,
    headers,
    body: body instanceof FormData ? body : JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    const error = result?.errors?.[0];
    throw new AdminError(
      error?.message ?? "There was a problem on the server.",
      response.status,
      error?.code,
      typeof error?.context === "string" ? error.context : undefined,
    );
  }
  // Drain even the plain-text session response before advancing to the next screen.
  return response.text();
}

export async function getAdmin<T>(path: string, signal?: AbortSignal): Promise<T> {
  return JSON.parse(await adminRequest(path, "GET", undefined, signal));
}
