import type { StaffContext } from "./staff";

type StaffMail = { to: string; subject: string; text: string; replyTo?: string };

// Verification codes and invitation links must only go to the isolated sink.
// Do not follow redirects or expose the provider response or payload in errors.
export async function sendStaffMail(ctx: StaffContext, message: StaffMail) {
  try {
    const sink = new URL(ctx.env.STAFF_MAIL_URL || "");
    if (sink.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(sink.hostname)) {
      return false;
    }
    const receipt = await fetch(sink, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(message),
    });
    return receipt.ok;
  } catch {
    return false;
  }
}
