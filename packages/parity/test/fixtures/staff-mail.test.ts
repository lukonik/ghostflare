import { once } from "node:events";
import { connect } from "node:net";
import { expect, test } from "vitest";
import { createSmtpMailbox, startMailCapture } from "../../staff-mail";

const envelope = { to: "fixture@example.test", subject: "Synthetic actions" };
const origin = "http://127.0.0.1:2372";
const signup = origin + "/members/?token=3Ddummy_1&action=signup&r=%2F";
const change = origin + "/members/?token=3Ddummy-2&action=updateEmail";
const signin = origin + "/members/?token=3Ddummy&action=signin&otc_verification=3Dmore";
const invitationLink = origin + "/ghost/signup/dummy_3D-%2B/";
const code = "Your verification code for Example: 001234";
const base64 = (text: string) => Buffer.from(text).toString("base64");

// Exercise DATA framing and both outer and part headers on an ephemeral loopback port.
async function smtp(data: string[]) {
  const messages: Parameters<typeof createSmtpMailbox>[0] = [];
  const server = createSmtpMailbox(messages);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a local TCP port");
    const socket = connect(address.port, "127.0.0.1");
    socket.end(
      [
        "EHLO example.test",
        "MAIL FROM:<sender@example.test>",
        "RCPT TO:<" + envelope.to + ">",
        "DATA",
        "Subject: " + envelope.subject,
        ...data,
        ".",
        "QUIT",
        "",
      ].join("\r\n"),
    );
    let replies = "";
    for await (const chunk of socket) replies += chunk;
    expect(replies).toContain("250 Accepted");
    expect(messages).toHaveLength(1);
    return messages[0];
  } finally {
    server.close();
  }
}

test("Worker JSON leaves plain text and trailing equals signs alone", async () => {
  const mailbox = await startMailCapture();
  try {
    const memberLink = signin + "&amp;literal=3D=";
    const text = [memberLink, code, invitationLink].join("\n");
    const result = await fetch(mailbox.url, {
      method: "POST",
      body: JSON.stringify({ ...envelope, text }),
    });
    expect(result.status).toBe(204);
    expect(await (await fetch(mailbox.url)).json()).toEqual([
      { ...envelope, memberLink, memberCode: "001234", invitationLink },
    ]);
  } finally {
    await mailbox.stop();
  }
});

test.each(["7bit", "8bit", "base64"])("SMTP %s keeps the full signup query", async (encoding) => {
  const text = [signup, code, invitationLink].join("\r\n");
  const message = await smtp([
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: " + encoding,
    "",
    ...(encoding === "base64" ? base64(text).match(/.{1,48}/g)! : text.split("\r\n")),
  ]);
  expect(message).toEqual({
    ...envelope,
    memberLink: signup,
    memberCode: "001234",
    invitationLink,
  });
});

test("SMTP ends a base64 link at the part boundary even without a decoded newline", async () => {
  const memberLink = origin + "/members/?token=dummy&action=updateEmail";
  const message = await smtp([
    'Content-Type: multipart/alternative; boundary="alt"',
    "",
    "--alt",
    "Content-Type: text/plain",
    "Content-Transfer-Encoding: base64",
    "",
    base64(memberLink),
    "--alt--",
  ]);
  expect(message).toEqual({ ...envelope, memberLink });
});

test("SMTP reverses dot stuffing before joining quoted-printable lines", async () => {
  const message = await smtp([
    "Content-Transfer-Encoding: quoted-printable",
    "",
    origin + "/members/?token=3D3Ddummy&action=3Dsignup&r=3D%2Fpage=",
    "..html",
  ]);
  expect(message).toEqual({
    ...envelope,
    memberLink: origin + "/members/?token=3Ddummy&action=signup&r=%2Fpage.html",
  });
});

test("SMTP preserves a plain link without transfer headers", async () => {
  const memberLink = change + "&amp;literal=3D=";
  const message = await smtp(["", memberLink, code]);
  expect(message).toEqual({ ...envelope, memberLink, memberCode: "001234" });
});

test("SMTP never publishes a partial action when a message exceeds the capture limit", async () => {
  // The fixture stores one newline per SMTP line after DATA headers.
  const filler = Array<string>(79).fill("x".repeat(799));
  const last = "x".repeat(800 - signup.length - 2);
  const atLimit = await smtp(["", ...filler, last, signup]);
  expect(atLimit).toEqual({ ...envelope, memberLink: signup });
  const overLimit = await smtp(["", ...filler, last + "xxx", signup]);
  expect(overLimit).toEqual(envelope);
});

test("SMTP decodes each part once and ignores framing, headers and non-text attachments", async () => {
  const message = await smtp([
    "Content-Type: multipart/mixed;",
    ' boundary="outer.+"',
    "",
    signup,
    "--outer.+",
    "Content-Type: application/octet-stream",
    "Content-Transfer-Encoding: base64",
    "",
    base64(signup),
    "--outer.+",
    "Content-Type: multipart/alternative; boundary=inner",
    "",
    "--inner",
    "Content-Transfer-Encoding: BASE64",
    "Content-Type: text/plain",
    "X-Example: " + signup,
    "",
    base64(change),
    "--inner",
    "Content-Type: text/html",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    '<a href=3D"' + origin + "/ghost/sign=",
    'up/dummy_3D-%2B/">Join</a>',
    "--inner--",
    "--outer.+",
    "Content-Type: text/plain",
    "",
    code,
    "--outer.+--",
    signin,
  ]);
  expect(message).toEqual({
    ...envelope,
    memberLink: change,
    memberCode: "001234",
    invitationLink,
  });
});

test("SMTP quoted-printable decodes soft wraps and hex before HTML entities", async () => {
  const message = await smtp([
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    '<a href=3D"' + origin + "/members/?token=3d3Ddum=",
    'my=26amp;action=3Dsignin&amp;otc_verification=3D3Dmore">Sign in</a>',
  ]);
  expect(message).toEqual({ ...envelope, memberLink: signin });
});
