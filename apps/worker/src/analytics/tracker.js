// Source calls this once, from a deferred script. Keep query strings, hashes
// and referrer credentials out of analytics, especially magic links.
(function recordTraffic(countries) {
  const script = document.currentScript;
  const synthetic = window.__GHOST_SYNTHETIC_MONITORING__ === true;
  if (!script || window.self !== window.top) return;
  if (!synthetic && (navigator.webdriver || window.__nightmare || window.Cypress)) return;

  const endpoint = new URL(script.dataset.host);
  endpoint.searchParams.set("name", "analytics_events");
  const attributes = {};
  for (const { name, value } of script.attributes) {
    if (name.startsWith("tb_")) attributes[name.slice(3)] = value;
  }
  const params = new URLSearchParams(location.search);
  const source = params.get("ref") || params.get("source") || params.get("utm_source") || null;
  const medium = params.get("utm_medium") || null;
  const referrer = document.referrer ? new URL(document.referrer) : null;
  const url = source || medium || referrer?.origin || null;
  const pathname = location.pathname;

  async function trackPageHit() {
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const payload = {
        ...attributes,
        event_id: crypto.randomUUID(),
        "user-agent": navigator.userAgent,
        locale: navigator.languages?.[0] || navigator.language || "en",
        location: countries[zone] || null,
        parsedReferrer: { url, source, medium },
        pathname,
        href: location.origin + pathname,
        utm_source: params.get("utm_source") || null,
        utm_medium: medium,
        utm_campaign: params.get("utm_campaign") || null,
        utm_term: params.get("utm_term") || null,
        utm_content: params.get("utm_content") || null,
      };
      await fetch(endpoint, {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json", "x-site-uuid": attributes.site_uuid },
        body: JSON.stringify({
          timestamp: new Date().toISOString(),
          action: "page_hit",
          version: "1",
          payload,
        }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // A blocked tracker must never interrupt reading or navigation.
    }
  }
  function visible() {
    if (document.visibilityState === "hidden") return;
    document.removeEventListener("visibilitychange", visible);
    setTimeout(trackPageHit, 300);
  }
  document.addEventListener("visibilitychange", visible);
  visible();
})(/* timezone map */);
