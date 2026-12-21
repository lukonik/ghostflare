// Run the installed publication's fetch wrappers on demand in the disposable
// container. The test still submits mail and serves events over HTTP.
const http = require("node:http");
const { isMainThread } = require("node:worker_threads");
const socketPath = "/tmp/parity-newsletter-analytics.sock";

if (require.main === module) {
  http.get({ socketPath }, (response) => {
    if (response.statusCode !== 200) throw new Error("Newsletter analytics fetch failed");
    response.pipe(process.stdout);
  });
} else if (isMainThread) {
  http
    .createServer(async (_request, response) => {
      try {
        const {
          getNewsletters,
        } = require("/var/lib/ghost/current/core/server/services/email-analytics");
        const analytics = getNewsletters();
        const deliveredAndFailed = await analytics.fetchLatestNonOpenedEvents();
        const opened = await analytics.fetchLatestOpenedEvents();
        response.end(JSON.stringify({ deliveredAndFailed, opened }));
      } catch {
        response.writeHead(500).end();
      }
    })
    .listen(socketPath);
}
