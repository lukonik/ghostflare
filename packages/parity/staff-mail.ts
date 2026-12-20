import { createServer } from "node:http";
import { createServer as createSmtpServer, type Server } from "node:net";
import { createInterface } from "node:readline";

type Message = { to: string; subject: string; memberLink?: string; invitationLink?: string };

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
  options: { port?: number; smtp?: boolean; bulk?: boolean } = {},
) {
  const messages: Message[] = [];
  let bulkRequests = 0;
  if (options.smtp) await startSmtpMailbox(messages);
  const server = createServer(async (request, response) => {
    if (options.bulk && request.method === "GET" && request.url === "/bulk-mail/") {
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(bulkRequests));
      return;
    }
    if (options.bulk && request.url?.startsWith("/v3/")) {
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
    const chunks: Buffer[] = [];
    let bytes = 0;
    try {
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > 64_000) throw new Error("Message too long");
        chunks.push(chunk);
      }
      const { to, subject, text } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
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
  await startMailCapture({ port: 1026, smtp: true, bulk: process.env.PARITY_BULK_MAIL === "1" });
}
