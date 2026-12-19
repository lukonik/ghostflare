import { preview } from "vite";
import { expect, test } from "vitest";

test("the built Worker renders the smoke page", async () => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });

  try {
    const address = server.httpServer.address();
    if (!address || typeof address === "string") {
      throw new Error("The Worker preview did not open a TCP port");
    }

    const response = await fetch(`http://127.0.0.1:${address.port}/`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("<h1>Ghostflare Worker is running</h1>");
  } finally {
    await server.close();
  }
});
