// An in-memory entry point for the disposable Miniflare publication only.
// No clock route, flag or binding is added to the built application.
import application from "./index.js";

export default {
  ...application,
  fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.origin !== "http://clock.invalid") return application.fetch(request, env, context);
    const time = Number(url.pathname.slice(1));
    globalThis.Date = class extends Date {
      constructor(...args) {
        super(...(args.length ? args : [time]));
      }
      static now() {
        return time;
      }
    };
    return new Response(String(Date.now()));
  },
};
