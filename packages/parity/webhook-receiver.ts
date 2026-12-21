import { createServer, type IncomingHttpHeaders } from "node:http";

export type Delivery = {
  path: string;
  body: string;
  headers: IncomingHttpHeaders;
  status: number;
  receivedAt: number;
};

const outcomes = new Map([
  ["/publish", 204],
  ["/update", 204],
  ["/withdraw", 204],
  ["/delete", 204],
  ["/unavailable", 503],
  ["/gone", 410],
  ["/removed", 204],
  ["/recover", 204],
  ["/slow", 204],
  ["/slow-body", 200],
]);

async function listen(port: number, host: string) {
  const deliveries: Delivery[] = [];
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    if (request.method === "GET" && path === "/deliveries") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(deliveries));
      return;
    }
    const status = outcomes.get(path);
    if (request.method !== "POST" || status === undefined) {
      response.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      deliveries.push({
        path,
        body: Buffer.concat(chunks).toString("utf8"),
        headers: request.headers,
        status,
        receivedAt: Date.now(),
      });
      if (path === "/slow") {
        setTimeout(() => response.writeHead(status).end(), 2500);
      } else if (path === "/slow-body") {
        response.writeHead(status).write("a");
        const timer = setTimeout(() => response.end("b"), 2500);
        response.once("close", () => clearTimeout(timer));
      } else {
        response.writeHead(status).end();
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, host, resolve);
  });
  return server;
}

export async function webhookReceiver() {
  const server = await listen(0, "127.0.0.1");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing receiver port");
  return {
    origin: "http://127.0.0.1:" + address.port,
    async stop() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

if (process.env.PARITY_WEBHOOK_RECEIVER === "1") {
  // Only Compose publishes this socket, bound to host loopback.
  await listen(8080, "0.0.0.0");
}
