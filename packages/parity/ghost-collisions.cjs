// Observe the same metric as Ghost's Admin tests. Only this disposable
// container has the preload and its private, short-lived output file.
const { isMainThread } = require("node:worker_threads");
const { appendFileSync, writeFileSync } = require("node:fs");

if (isMainThread) {
  const path = require.resolve("@tryghost/metrics", { paths: ["/var/lib/ghost/current"] });
  const attach = setInterval(() => {
    if (!require.cache[path]?.loaded) return;
    clearInterval(attach);
    const metrics = require.cache[path].exports;
    const original = metrics.metric;
    const file = "/tmp/parity-collisions.jsonl";
    writeFileSync(file, "", { mode: 0o600 });
    metrics.metric = function (name, data, ...rest) {
      if (name === "post-save-collision") appendFileSync(file, JSON.stringify(data) + "\n");
      return original.call(this, name, data, ...rest);
    };
  }, 10).unref();
}
