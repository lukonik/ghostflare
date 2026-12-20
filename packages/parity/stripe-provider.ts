import { createServer } from "node:http";

export const ghostStripePort = 1027;

export interface StripeLinks {
  customerId: string;
  memberId: string;
  prices: { tierId: string; productId: string }[];
}

export const stripeEventPath = "/members/webhooks/stripe/";

export async function startStripeProvider(port = 0) {
  const snapshots = new Map<string, object>();
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const write = (status: number, body: object) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

    if (request.method === "GET" && path === "/health") return write(200, {});
    const subscription = /^\/v1\/subscriptions\/(sub_[a-z0-9]+)$/.exec(path);
    if (subscription && request.method === "PUT") {
      try {
        const chunks: Buffer[] = [];
        let bytes = 0;
        for await (const chunk of request) {
          bytes += chunk.length;
          if (bytes > 32_000) throw new Error("Subscription fixture too large");
          chunks.push(chunk);
        }
        const snapshot = JSON.parse(Buffer.concat(chunks).toString());
        if (snapshot.id !== subscription[1]) throw new Error("Subscription fixture ID mismatch");
        snapshots.set(subscription[1], snapshot);
        response.writeHead(204).end();
      } catch {
        write(400, { error: { message: "Invalid subscription fixture" } });
      }
      return;
    }
    if (request.method === "GET") {
      const snapshot = subscription && snapshots.get(subscription[1]);
      if (snapshot) return write(200, snapshot);
      const customer = /^\/v1\/customers\/(cus_[a-z0-9]+)$/.exec(path);
      if (customer) {
        return write(200, {
          id: customer[1],
          object: "customer",
          invoice_settings: {},
          subscriptions: { data: [] },
        });
      }
    }
    // The fake offers no checkout, payment, or customer mutation API.
    return write(404, { error: { type: "invalid_request_error", code: "resource_missing" } });
  });

  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(port, port ? "0.0.0.0" : "127.0.0.1", resolve),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP Stripe fake");
  return {
    origin: "http://127.0.0.1:" + address.port,
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

if (process.env.PARITY_STRIPE_PROVIDER === "1") {
  await startStripeProvider(ghostStripePort);
}
