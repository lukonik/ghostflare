import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createSmtpServer, type Server } from "node:net";
import { createInterface } from "node:readline";

type Message = {
  to: string;
  subject: string;
  memberCode?: string;
  memberLink?: string;
  invitationLink?: string;
};

type Outcome = "accepted" | "accepted-null-id" | "rejected" | "throttled" | "disconnected";
export interface BulkAttempt {
  to: string;
  subject: string;
  html: string;
  plaintext: string;
  unsubscribeUrl: string;
  messageId?: string;
  emailId?: string;
  testDelivery?: { openTracking: boolean; clickTracking: boolean };
  outcome: Outcome;
}

export interface MailgunEvent {
  id: string;
  event: "delivered" | "opened" | "failed";
  timestamp: number;
  recipient: string;
  severity?: "permanent" | "temporary";
  "delivery-status"?: { code: number; message: string };
  "user-variables": { "email-id": string };
  message: { headers: { "message-id": string } };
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
async function mailgunEnvelope(
  request: IncomingMessage,
  newsletterAnalytics: boolean,
  onEmpty: () => void,
): Promise<Omit<BulkAttempt, "outcome">> {
  const form = await new Response(await requestBody(request, 1_000_000), {
    headers: { "content-type": request.headers["content-type"] ?? "" },
  }).formData();
  const [to, ...otherRecipients] = form.getAll("to");
  // Count the pinned empty multipart submission before the existing single-recipient
  // guard rejects it. Retain no fields from a refused envelope.
  if (
    to === undefined &&
    form.getAll("recipient-variables").length === 1 &&
    form.get("recipient-variables") === "{}" &&
    !form.has("cc") &&
    !form.has("bcc")
  ) {
    onEmpty();
  }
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
  // Mailgun omits the edition ID on a test send. Observe tracking requests
  // on the wire, independently of the links in the rendered body.
  const tracking = (option: string) =>
    form.getAll(option).some((value) => value !== "no" && value !== "false");
  return {
    to,
    subject: substitute(String(form.get("subject"))),
    html: substitute(String(form.get("html"))),
    plaintext: substitute(String(form.get("text"))),
    unsubscribeUrl,
    messageId: substitute(String(form.get("h:Message-Id"))),
    ...(!form.has("v:email-id") && {
      testDelivery: {
        openTracking: tracking("o:tracking") || tracking("o:tracking-opens"),
        clickTracking: tracking("o:tracking") || tracking("o:tracking-clicks"),
      },
    }),
    ...(newsletterAnalytics && typeof form.get("v:email-id") === "string"
      ? { emailId: String(form.get("v:email-id")) }
      : {}),
  };
}

function methodCounts() {
  return { POST: 0, GET: 0, other: 0 };
}

function requestCounts() {
  return {
    worker: methodCounts(),
    mailgun: methodCounts(),
    events: methodCounts(),
    other: methodCounts(),
    parsed: 0,
  };
}

export type BulkRequestCounts = ReturnType<typeof requestCounts>;

// Mirror the raw counter at ingress, including traffic that will be refused.
// Only fixed buckets survive the request, never a URL, query or header.
function countRequest(counts: BulkRequestCounts, request: IncomingMessage) {
  const path = request.url?.split("?", 1)[0];
  const bucket =
    path === "/bulk-mail/"
      ? counts.worker
      : path?.endsWith("/messages")
        ? counts.mailgun
        : path === "/v3/parity.example.test/events" ||
            path === "/v3/parity.example.test/events/empty"
          ? counts.events
          : counts.other;
  const method = request.method;
  bucket[method === "POST" || method === "GET" ? method : "other"]++;
}

function bulkMailbox(newsletterAnalytics: boolean, counts: BulkRequestCounts) {
  let emptyEnvelopes = 0;
  const attempts: BulkAttempt[] = [];
  const acceptances: { to: string; subject: string; receipt: boolean }[] = [];
  let events: MailgunEvent[] = [];
  const outcomes = new Map<string, Outcome>();
  const held = new Map<string, { promise: Promise<void>; release: () => void }>();
  const waiting = new Set<string>();

  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (newsletterAnalytics && request.url === "/bulk-mail/events/" && request.method === "PUT") {
        const input = JSON.parse((await requestBody(request, 64_000)).toString());
        if (
          !Array.isArray(input) ||
          !input.every(
            (event: MailgunEvent) =>
              syntheticAddress(event.recipient) &&
              attempts.some(
                (attempt) =>
                  attempt.outcome === "accepted" &&
                  attempt.to === event.recipient &&
                  !!attempt.emailId &&
                  attempt.emailId === event["user-variables"]?.["email-id"] &&
                  attempt.messageId === event.message?.headers?.["message-id"],
              ),
          )
        ) {
          throw new Error("Events must match a captured synthetic submission");
        }
        events = input;
        response.writeHead(204).end();
        return;
      }
      const url = new URL(request.url ?? "/", "http://127.0.0.1:1026");
      const eventPath = "/v3/parity.example.test/events";
      if (
        newsletterAnalytics &&
        request.method === "GET" &&
        (url.pathname === eventPath || url.pathname === eventPath + "/empty")
      ) {
        const begin = Number(url.searchParams.get("begin") ?? 0);
        const end = Number(url.searchParams.get("end") ?? Infinity);
        const kinds = url.searchParams.get("event")?.split(" OR ");
        const items =
          url.pathname === eventPath && url.searchParams.get("tags") === "bulk-email"
            ? events
                .filter(
                  ({ event, timestamp }) =>
                    timestamp >= begin && timestamp <= end && kinds?.includes(event),
                )
                .sort((a, b) => a.timestamp - b.timestamp)
            : [];
        replyJson(response, 200, {
          items,
          paging: { next: url.origin + eventPath + "/empty" },
        });
        return;
      }
      if (request.url === "/bulk-mail/control/" && request.method === "PUT") {
        const { to, outcome, hold } = JSON.parse((await requestBody(request, 4096)).toString());
        if (
          !syntheticAddress(to) ||
          !["accepted", "accepted-null-id", "rejected", "throttled", "disconnected"].includes(
            outcome,
          )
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
        replyJson(response, 200, { attempts, acceptances, waiting: [...waiting], emptyEnvelopes });
        return;
      }
      if (request.method !== "POST") {
        response.writeHead(405).end();
        return;
      }
      let envelope: Omit<BulkAttempt, "outcome">;
      if (request.url?.endsWith("/messages")) {
        envelope = await mailgunEnvelope(request, newsletterAnalytics, () => emptyEnvelopes++);
      } else {
        const data = JSON.parse((await requestBody(request, 1_000_000)).toString());
        const { to, subject, html, plaintext, unsubscribeUrl, headers } = data;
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
        if (data.test === true) {
          if (typeof data.trackOpens !== "boolean" || typeof data.trackClicks !== "boolean") {
            throw new Error("Missing test tracking options");
          }
          envelope.testDelivery = {
            openTracking: data.trackOpens,
            clickTracking: data.trackClicks,
          };
          envelope.emailId = data.emailId;
        }
      }
      counts.parsed++;
      const gate = held.get(envelope.to);
      if (gate) {
        waiting.add(envelope.to);
        await gate.promise;
        waiting.delete(envelope.to);
      }
      const outcome = outcomes.get(envelope.to) ?? "accepted";
      // Do not deduplicate at the fixture. Duplicate submissions must appear in the evidence.
      attempts.push({ ...envelope, outcome });
      if (outcome === "accepted" || outcome === "accepted-null-id") {
        acceptances.push({
          to: envelope.to,
          subject: envelope.subject,
          receipt: outcome === "accepted",
        });
      }
      if (outcome === "disconnected") {
        response.destroy();
      } else if (outcome === "accepted-null-id") {
        replyJson(response, 200, { id: null, message: "Queued" });
      } else if (outcome === "rejected") {
        replyJson(response, 400, { message: "Synthetic provider rejection" });
      } else if (outcome === "throttled") {
        replyJson(response, 429, { message: "Synthetic provider throttling" });
      } else {
        replyJson(response, 200, {
          id:
            envelope.emailId && envelope.messageId !== "null"
              ? "<%recipient.message_id%>"
              : `<parity-${attempts.length}@example.test>`,
          message: "Queued",
        });
      }
    } catch {
      replyJson(response, 422, { message: "Invalid synthetic mail request" });
    }
  };
}

// Ghost sends Nodemailer text and HTML parts. Split the SMTP lines before decoding:
// a base64 part need not end in a newline and a boundary is never part of a link.
function* smtpText(headers: string, body: string, depth = 0): Generator<string> {
  const fields = headers.replace(/\n[ \t]+/g, " ").split("\n");
  const field = (name: string) =>
    fields
      .find((line) => line.toLowerCase().startsWith(name + ":"))
      ?.slice(name.length + 1)
      .trim();
  const type = field("content-type") ?? "text/plain";
  const media = type.split(";", 1)[0].trim().toLowerCase();
  if (/^attachment\b/i.test(field("content-disposition") ?? "")) return;

  if (media.startsWith("multipart/")) {
    const match = /;\s*boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(type);
    if (!match || depth >= 8) return;
    const marker = "--" + (match[1] ?? match[2]);
    const lines = body.split("\n");
    let start = -1;
    for (const [index, line] of lines.entries()) {
      const delimiter = line.trimEnd();
      if (delimiter !== marker && delimiter !== marker + "--") continue;
      if (start >= 0) {
        const part = lines.slice(start, index);
        const blank = part.indexOf("");
        if (blank >= 0) {
          yield* smtpText(
            part.slice(0, blank).join("\n"),
            part.slice(blank + 1).join("\n"),
            depth + 1,
          );
        }
      }
      if (delimiter === marker + "--") break;
      start = index + 1;
    }
    return;
  }

  if (media !== "text/plain" && media !== "text/html") return;
  switch (field("content-transfer-encoding")?.toLowerCase()) {
    case "base64":
      body = Buffer.from(body, "base64").toString("utf8");
      break;
    case "quoted-printable":
      body = body
        .replace(/=\n/g, "")
        .replace(/(?:=[\da-f]{2})+/gi, (bytes) =>
          Buffer.from(bytes.replaceAll("=", ""), "hex").toString("utf8"),
        );
      break;
    case undefined:
    case "7bit":
    case "8bit":
      break;
    default:
      return;
  }
  yield media === "text/html" ? body.replaceAll("&amp;", "&") : body;
}

// Worker JSON is already plain text. Never apply MIME decoding to opaque values.
function actionLinks(text: string) {
  return {
    memberCode: text.match(/Your verification code for [^\r\n]+: (\d{6})\b/)?.[1],
    memberLink: text.match(/https?:\/\/127\.0\.0\.1:\d+\/members\/\?token=[^\s"'<>]+/)?.[0],
    invitationLink: text.match(/https?:\/\/127\.0\.0\.1:\d+\/ghost\/signup\/[\w%-]+\//)?.[0],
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
export function createSmtpMailbox(messages: Message[]) {
  return createSmtpServer((socket) => {
    const input = createInterface({ input: socket, crlfDelay: Infinity });
    const reply = (line: string) => socket.write(`${line}\r\n`);
    let to: string | undefined;
    let headers: string[] | undefined;
    let body: string | undefined = "";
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
          if (to && subject) {
            const text =
              body === undefined ? "" : [...smtpText(headers.join("\n"), body)].join("\n");
            messages.push({ to, subject, ...actionLinks(text) });
          }
          body = "";
          headers = undefined;
          to = undefined;
          reply("250 Accepted");
        } else if (inHeaders) {
          inHeaders = line !== "";
          if (inHeaders) headers.push(line);
        } else if (body !== undefined) {
          // SMTP doubles a leading dot, including on a soft-wrapped URL.
          const text = line.startsWith("..") ? line.slice(1) : line;
          // A truncated URL can still look valid. Discard all actions on overflow.
          body = body.length + text.length + 1 <= 64_000 ? body + text + "\n" : undefined;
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
}

// This server never delivers messages. The Worker uses a loopback POST while
// the test reads the same mailbox shape for both publications.
export async function startMailCapture(
  options: {
    port?: number;
    smtp?: boolean;
    bulk?: boolean;
    acceptBulk?: boolean;
    newsletterAnalytics?: boolean;
  } = {},
) {
  const messages: Message[] = [];
  let bulkRequests = 0;
  const counts = requestCounts();
  const captureBulk = options.acceptBulk
    ? bulkMailbox(!!options.newsletterAnalytics, counts)
    : undefined;
  if (options.smtp) await listen(createSmtpMailbox(messages), 1025, "127.0.0.1");
  const server = createServer(async (request, response) => {
    if (captureBulk && request.method === "GET" && request.url === "/bulk-mail/request-counts/") {
      replyJson(response, 200, counts);
      return;
    }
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
      (request.url?.startsWith("/bulk-mail/") ||
        request.url?.endsWith("/messages") ||
        (options.newsletterAnalytics && request.url?.startsWith("/v3/parity.example.test/events")))
    ) {
      if (request.method === "POST") {
        bulkRequests++;
        countRequest(counts, request);
      }
      await captureBulk(request, response);
      return;
    }
    if ((options.bulk || captureBulk) && request.url?.startsWith("/v3/")) {
      bulkRequests++;
      countRequest(counts, request);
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
    newsletterAnalytics: process.env.PARITY_NEWSLETTER_ANALYTICS === "1",
  });
}
