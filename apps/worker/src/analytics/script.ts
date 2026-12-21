import { getAllTimezones, getCountryForTimezone } from "countries-and-timezones";
import tracker from "./tracker.js?raw";

let script: string | undefined;

// Reuse Ghost's timezone mapping without sending the timezone itself. The
// script is identical for every visitor and has no publication credentials.
export function trackerScript(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response(null, { status: 405 });
  if (!script) {
    const countries = Object.fromEntries(
      Object.keys(getAllTimezones()).map((name) => [name, getCountryForTimezone(name)?.id]),
    );
    script = tracker.replace("/* timezone map */", JSON.stringify(countries));
  }
  return new Response(request.method === "HEAD" ? null : script, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
