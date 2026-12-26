// Loaded only in the disposable reference. Drive the real scheduler callbacks
// via a container-local socket so signed URLs never leave the Ghost process.
const http = require("node:http");
const { isMainThread } = require("node:worker_threads");
const socketPath = "/tmp/parity-clock.sock";

if (require.main === module) {
  const path = "/" + process.argv.slice(2).join("/");
  http.get({ socketPath, path }, (response) => {
    if (response.statusCode !== 200) throw new Error("Ghost clock failed");
    response.pipe(process.stdout);
  });
} else if (isMainThread) {
  const { timers } = require("node:test").mock;
  timers.enable({ apis: ["Date"], now: Date.now() });

  // Pick slots more than ten minutes out so SchedulingDefault holds the
  // original jobs, including stale ones, until its next five-minute sweep.
  async function deliver(job, now) {
    const url = new URL(job.url);
    if (!/^\/ghost\/api\/admin\/schedules\/(posts|pages)\/[a-f0-9]+\/$/.test(url.pathname))
      throw new Error("Expected an editorial callback");
    const response = await fetch("http://127.0.0.1:2368" + url.pathname + url.search, {
      method: "PUT",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: now > job.time }),
    });
    if (!response.ok) throw new Error("Ghost callback failed");
    const { posts, pages } = await response.json();
    return (posts ?? pages).length;
  }

  http
    .createServer(async (request, response) => {
      try {
        // The Admin post embeds a single email. Check all editions as in
        // Ghost's schedules API test, without advancing the controlled clock.
        const postId = request.url.match(/^\/editions\/([a-f0-9]{24})$/)?.[1];
        if (postId) {
          const { Email } = require("/var/lib/ghost/current/core/server/models");
          const { parseCondition } = require("/var/lib/ghost/current/core/server/lib/filters");
          const emails = await Email.findAll({
            filter: parseCondition(`post_id:'${postId}'`),
            context: { internal: true },
          });
          response.end(JSON.stringify(emails.models.map((email) => email.id)));
          return;
        }
        const {
          getAdapterManager,
        } = require("/var/lib/ghost/current/core/legacy-registry/adapter-manager");
        const scheduler = getAdapterManager().getAdapter("scheduling");
        // The timer skips a deleted job even when it is still in allJobs.
        // Check the boot registration without consuming it or exposing its URL.
        const registration = request.url.match(/^\/registered\/([a-f0-9]{24})\/(\d+)$/);
        if (registration) {
          const [, id, deadline] = registration;
          const jobs = scheduler.allJobs[deadline] ?? [];
          const [job] = jobs;
          const active =
            jobs.length === 1 &&
            Number(job.time) === Number(deadline) &&
            new URL(job.url).pathname === `/ghost/api/admin/schedules/posts/${id}/` &&
            !scheduler.deletedJobs[`${job.url}_${deadline}`];
          response.end(JSON.stringify(active));
          return;
        }
        const [, time, slot, copies] = request.url.split("/").map(Number);
        timers.setTime(time);
        const jobs = scheduler.allJobs[slot] ?? [];
        const results = await Promise.all(
          jobs.flatMap((job) => Array.from({ length: copies }, () => deliver(job, time))),
        );
        response.end(JSON.stringify(results));
      } catch {
        response.writeHead(500).end();
      }
    })
    .listen(socketPath);
}
