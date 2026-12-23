import { execFileSync } from "node:child_process";
import { request } from "node:http";
import { createServer } from "node:https";
import { chromium } from "playwright";
import { worker } from "./member-helpers";
import { staffGhostPublication } from "./staff-ghost-target";
import { startMailCapture } from "./staff-mail";

// Terminate TLS on loopback so Chrome can retain Ghost's SameSite=None
// cookie. Forward the original Host and all Set-Cookie headers untouched.
async function secureGhost(port: number) {
  const pem = execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-keyout",
      "-",
      "-out",
      "-",
    ],
    { stdio: ["ignore", "pipe", "ignore"] },
  );
  const proxy = createServer({ key: pem, cert: pem }, (incoming, outgoing) => {
    const forward = request(
      {
        host: "127.0.0.1",
        port,
        method: incoming.method,
        path: incoming.url,
        headers: { ...incoming.headers, "x-forwarded-proto": "https" },
      },
      (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(outgoing);
      },
    );
    forward.on("error", () => outgoing.destroy());
    incoming.pipe(forward);
  });
  await new Promise<void>((resolve, reject) => {
    proxy.once("error", reject).listen(0, "127.0.0.1", resolve);
  });
  const address = proxy.address();
  if (!address || typeof address === "string") throw new Error("Missing HTTPS port");
  const ghost = staffGhostPublication({ port, httpsPort: address.port });
  function stop() {
    proxy.close();
    ghost.stop();
  }
  try {
    ghost.start();
    return { origin: ghost.origin, mailUrl: ghost.mailUrl, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

async function secureWorker() {
  const { workerPublication } = await import("./worker-target");
  const mail = await startMailCapture();
  try {
    const target = await workerPublication({ STAFF_MAIL_URL: mail.url }, false, false, true);
    return {
      origin: target.origin,
      mailUrl: mail.url,
      stop: () => Promise.all([target.stop(), mail.stop()]),
    };
  } catch (error) {
    await mail.stop();
    throw error;
  }
}

export async function securePublication(port: number) {
  const site = worker ? await secureWorker() : await secureGhost(port);
  const { origin } = site;
  const browser = await chromium.launch({ channel: "chrome" }).catch(async (error) => {
    await site.stop();
    throw error;
  });
  async function viewer() {
    const context = await browser.newContext({
      baseURL: origin,
      extraHTTPHeaders: { Origin: origin },
      ignoreHTTPSErrors: true,
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page
      .context()
      .route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      );
    return page;
  }
  return {
    origin,
    viewer,
    mailUrl: site.mailUrl,
    async [Symbol.asyncDispose]() {
      try {
        await browser.close();
      } finally {
        await site.stop();
      }
    },
  };
}
