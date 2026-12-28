// Self-hosted Ghost stores "noreply" separately from the default mail sender.
// Both settings APIs and the Source discussion use the same resolved address.
export function supportAddress(value: string, origin: string) {
  if (value !== "noreply") return value;
  return "noreply@" + new URL(origin).hostname.replace(/^www\./, "");
}
