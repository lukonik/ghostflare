export class AdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

// Keep session cookies in the browser. Even authenticated screens go through the public API.
export async function adminRequest(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/ghost/api/admin/" + path, {
    method,
    headers: { "Content-Type": "application/json", "Accept-Version": "v6.0" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    const error = result?.errors?.[0];
    throw new AdminError(
      error?.message ?? "There was a problem on the server.",
      response.status,
      error?.code,
    );
  }
  // Drain even the plain-text session response before advancing to the next screen.
  return response.text();
}

export async function getAdmin<T>(path: string): Promise<T> {
  return JSON.parse(await adminRequest(path));
}
