import { preview } from "vite";
import { expect, test } from "vitest";

test("the unconfigured Worker renders the smoke page and keeps Admin setup closed", async () => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });

  try {
    const address = server.httpServer.address();
    if (!address || typeof address === "string") {
      throw new Error("The Worker preview did not open a TCP port");
    }

    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(origin);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("<h1>Ghostflare Worker is running</h1>");
    const setup = await fetch(origin + "/ghost/api/admin/authentication/setup/");
    expect(setup.status).toBe(503);
    expect(await setup.text()).toBe("Admin is not configured");
  } finally {
    await server.close();
  }
});
