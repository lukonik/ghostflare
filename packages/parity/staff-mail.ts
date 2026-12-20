import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createSmtpServer, type Server } from "node:net";
import { createInterface } from "node:readline";

type Message = { to: string; subject: string; memberLink?: string; invitationLink?: string };

type Outcome = "accepted" | "rejected" | "throttled" | "disconnected";
export interface BulkAttempt {
  to: string;
  subject: string;
  html: string;
  plaintext: string;
  unsubscribeUrl: string;
  messageId?: string;
  outcome: Outcome;
}

function syntheticAddress(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9._+-]+@example\.test$/i.test(value);
}

async function requestBody(request: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error("Message too long");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function replyJson(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
}

// Capture the request sent to Mailgun's actual HTTP boundary. The fixture does
// not prepare the audience or generate unsubscribe credentials.
async function mailgunEnvelope(request: IncomingMessage): Promise<Omit<BulkAttempt, "outcome">> {
  const form = await new Response(await requestBody(request, 1_000_000), {
    headers: { "content-type": request.headers["content-type"] ?? "" },
  }).formData();
  const [to, ...otherRecipients] = form.getAll("to");
  if (!syntheticAddress(to) || otherRecipients.length)
    throw new Error("Expected one test recipient");
  const variables = JSON.parse(String(form.get("recipient-variables")));
  if (Object.keys(variables).length !== 1 || !Object.hasOwn(variables, to)) {
    throw new Error("Envelope differs from Mailgun recipient variables");
  }
  const values = variables[to];
  const substitute = (value: string) =>
    value.replace(/%recipient\.([^%]+)%/g, (token, name: string) => values[name] ?? token);
  const oneClick = String(form.get("h:List-Unsubscribe"));
  const unsubscribeUrl = substitute(oneClick).match(/<([^<>]+)>/)?.[1];
  if (!unsubscribeUrl || form.get("h:List-Unsubscribe-Post") !== "List-Unsubscribe=One-Click") {
    throw new Error("Missing one-click unsubscribe headers");
  }
  return {
    to,
    subject: substitute(String(form.get("subject"))),
    html: substitute(String(form.get("html"))),
    plaintext: substitute(String(form.get("text"))),
    unsubscribeUrl,
    messageId: substitute(String(form.get("h:Message-Id"))),
  };
}

function bulkMailbox() {
  const attempts: BulkAttempt[] = [];
  const outcomes = new Map<string, Outcome>();
  const held = new Map<string, { promise: Promise<void>; release: () => void }>();
  const waiting = new Set<string>();

  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (request.url === "/bulk-mail/control/" && request.method === "PUT") {
        const { to, outcome, hold } = JSON.parse((await requestBody(request, 4096)).toString());
        if (
          !syntheticAddress(to) ||
          !["accepted", "rejected", "throttled", "disconnected"].includes(outcome)
        ) {
          throw new Error("Invalid provider control");
        }
        outcomes.set(to, outcome);
        if (hold && !held.has(to)) {
          let release = () => {};
          const promise = new Promise<void>((resolve) => (release = resolve));
          held.set(to, { promise, release });
        }
        if (!hold) {
          held.get(to)?.release();
          held.delete(to);
        }
        response.writeHead(204).end();
        return;
      }
      if (request.url === "/bulk-mail/attempts/" && request.method === "GET") {
        replyJson(response, 200, { attempts, waiting: [...waiting] });
        return;
      }
      if (request.method !== "POST") {
        response.writeHead(405).end();
        return;
      }
      let envelope: Omit<BulkAttempt, "outcome">;
      if (request.url?.endsWith("/messages")) {
        envelope = await mailgunEnvelope(request);
      } else {
        const { to, subject, html, plaintext, unsubscribeUrl, headers } = JSON.parse(
          (await requestBody(request, 1_000_000)).toString(),
        );
        const messageId = request.headers["idempotency-key"];
        if (
          !syntheticAddress(to) ||
          [subject, html, plaintext, unsubscribeUrl, messageId].some(
            (field) => typeof field !== "string" || field === "",
          ) ||
          typeof messageId !== "string" ||
          headers?.["List-Unsubscribe"] !== `<${unsubscribeUrl}>` ||
          headers?.["List-Unsubscribe-Post"] !== "List-Unsubscribe=One-Click"
        ) {
          throw new Error("Invalid Worker envelope");
        }
        envelope = { to, subject, html, plaintext, unsubscribeUrl, messageId };
      }
      const gate = held.get(envelope.to);
      if (gate) {
        waiting.add(envelope.to);
        await gate.promise;
        waiting.delete(envelope.to);
      }
      const outcome = outcomes.get(envelope.to) ?? "accepted";
      // Do not deduplicate at the fixture. Duplicate submissions must appear in the evidence.
      attempts.push({ ...envelope, outcome });
      if (outcome === "disconnected") {
        response.destroy();
      } else if (outcome === "rejected") {
        replyJson(response, 400, { message: "Synthetic provider rejection" });
      } else if (outcome === "throttled") {
        replyJson(response, 429, { message: "Synthetic provider throttling" });
      } else {
        replyJson(response, 200, {
          id: `<parity-${attempts.length}@example.test>`,
          message: "Queued",
        });
      }
    } catch {
      replyJson(response, 422, { message: "Invalid synthetic mail request" });
    }
  };
}

// Retain only action links from the disposable publication. SMTP may split
// a quoted-printable URL across lines or encode a text part in base64.
function actionLinks(body: string) {
  const decoded = body
    .replace(
      /content-transfer-encoding: base64\r?\n(?:[^\n]+\n)*?\r?\n([a-z0-9+/=\r\n]+)/gi,
      (_, value: string) => Buffer.from(value, "base64").toString("utf8"),
    )
    .replace(/=\r?\n/g, "")
    .replace(/=3D/g, "=")
    .replaceAll("&amp;", "&");
  return {
    memberLink: decoded.match(/http:\/\/127\.0\.0\.1:\d+\/members\/\?token=[^\s"'<>]+/)?.[0],
    invitationLink: decoded.match(/http:\/\/127\.0\.0\.1:\d+\/ghost\/signup\/[\w%-]+\//)?.[0],
  };
}

function listen(server: Server, port: number, host: string) {
  return new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

// The SMTP endpoint is only reachable by the disposable Ghost container. It
// accepts the Nodemailer envelope and discards the body after extracting a link.
function startSmtpMailbox(messages: Message[]) {
  const server = createSmtpServer((socket) => {
    const input = createInterface({ input: socket, crlfDelay: Infinity });
    const reply = (line: string) => socket.write(`${line}\r\n`);
    let to: string | undefined;
    let headers: string[] | undefined;
    let body = "";
    let inHeaders = false;

    socket.on("error", () => socket.destroy());
    reply("220 parity.test SMTP ready");
    input.on("line", (line) => {
      if (headers) {
        if (line === ".") {
          const subject = headers
            .find((header) => /^subject:/i.test(header))
            ?.slice(8)
            .trim();
          if (to && subject) messages.push({ to, subject, ...actionLinks(body) });
          body = "";
          headers = undefined;
          to = undefined;
          reply("250 Accepted");
        } else if (inHeaders) {
          inHeaders = line !== "";
          if (inHeaders) headers.push(line);
        } else if (body.length < 64_000) {
          body += line + "\n";
        }
        return;
      }

      const command = line.split(/[ :]/, 1)[0].toUpperCase();
      switch (command) {
        case "EHLO":
        case "HELO":
        case "MAIL":
          reply("250 OK");
          break;
        case "RCPT":
          to = /^RCPT TO:<([^>]+)>$/i.exec(line)?.[1];
          reply(to?.endsWith("@example.test") ? "250 OK" : "550 Synthetic addresses only");
          break;
        case "DATA":
          headers = [];
          inHeaders = true;
          reply("354 End with <CRLF>.<CRLF>");
          break;
        case "QUIT":
          socket.end("221 Closing\r\n");
          break;
        default:
          reply("502 Command not supported");
      }
    });
  });

  return listen(server, 1025, "127.0.0.1");
}

// This server never delivers messages. The Worker uses a loopback POST while
// the test reads the same mailbox shape for both publications.
export async function startMailCapture(
  options: { port?: number; smtp?: boolean; bulk?: boolean; acceptBulk?: boolean } = {},
) {
  const messages: Message[] = [];
  let bulkRequests = 0;
  const captureBulk = options.acceptBulk ? bulkMailbox() : undefined;
  if (options.smtp) await startSmtpMailbox(messages);
  const server = createServer(async (request, response) => {
    if (
      (options.bulk || captureBulk) &&
      request.method === "GET" &&
      request.url === "/bulk-mail/"
    ) {
      replyJson(response, 200, bulkRequests);
      return;
    }
    if (
      captureBulk &&
      (request.url?.startsWith("/bulk-mail/") || request.url?.endsWith("/messages"))
    ) {
      if (request.method === "POST") bulkRequests++;
      await captureBulk(request, response);
      return;
    }
    if ((options.bulk || captureBulk) && request.url?.startsWith("/v3/")) {
      bulkRequests++;
      // The newsletter parity fixture checks that even attempts to deliver are absent.
      request.resume();
      response.writeHead(405).end();
      return;
    }
    if (request.url !== "/mail/") {
      response.writeHead(404).end();
      return;
    }
    if (request.method === "GET") {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(messages));
      return;
    }
    if (request.method !== "POST" || options.smtp) {
      response.writeHead(405).end();
      return;
    }
    try {
      const { to, subject, text } = JSON.parse((await requestBody(request, 64_000)).toString());
      if (typeof to !== "string" || !to.endsWith("@example.test") || typeof subject !== "string") {
        throw new Error("Invalid mailbox message");
      }
      messages.push({
        to,
        subject,
        ...(typeof text === "string" ? actionLinks(text) : {}),
      });
      response.writeHead(204).end();
    } catch {
      response.writeHead(400).end();
    }
  });
  await listen(server, options.port ?? 0, options.smtp ? "0.0.0.0" : "127.0.0.1");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP mailbox address");
  return {
    url: `http://127.0.0.1:${address.port}/mail/`,
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

if (process.env.PARITY_STAFF_SMTP === "1") {
  await startMailCapture({
    port: 1026,
    smtp: true,
    bulk: process.env.PARITY_BULK_MAIL === "1",
    acceptBulk: process.env.PARITY_ACCEPT_BULK === "1",
  });
}
