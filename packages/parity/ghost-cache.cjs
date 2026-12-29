// Only the disposable comparison mounts this file. Never expose cache keys,
// credentials or bodies through the container-local control socket.
const http = require("node:http");
const { isMainThread } = require("node:worker_threads");
const socketPath = "/tmp/parity-posts-cache.sock";

if (require.main === module) {
  http
    .get({ socketPath, path: "/" + process.argv[2] }, (response) => {
      if (response.statusCode !== 200) throw new Error("Ghost cache control failed");
      response.pipe(process.stdout);
    })
    .setTimeout(4000, function () {
      this.destroy(new Error("Ghost cache control timed out"));
    });
} else if (isMainThread) {
  const events = [];
  let enabled;
  let release;
  let restore;

  function arm(marker) {
    const endpoint = require("/var/lib/ghost/current/core/server/api/endpoints/posts-public");
    const config = require("/var/lib/ghost/current/core/shared/config");
    const MemoryCache = require("/var/lib/ghost/current/core/server/adapters/cache/MemoryCache");
    const { cache } = endpoint.browse;
    enabled = Boolean(config.get("hostSettings:postsPublicCache:enabled"));
    if (!enabled && cache === undefined) return;
    if (!enabled || !(cache instanceof MemoryCache)) throw new Error("Unexpected posts cache");

    // The pipeline retains this exact adapter when it clones the controller.
    const { get, set, reset } = cache;
    let key;
    cache.get = function (candidate, ...args) {
      const value = get.call(this, candidate, ...args);
      if (key === undefined && JSON.parse(candidate).method === "browse") key = candidate;
      if (candidate === key) events.push(value === undefined ? "miss" : "hit");
      return value;
    };
    cache.reset = function () {
      const value = reset.call(this);
      events.push("reset");
      return value;
    };
    cache.set = async function (candidate, value) {
      if (candidate !== key) return set.call(this, candidate, value);
      if (value.posts?.some((post) => post.title === marker)) {
        events.push("entered");
        if (!release) {
          await new Promise((resolve) => {
            const timer = setTimeout(() => {
              events.push("timeout");
              resolve();
            }, 15000);
            release = () => {
              clearTimeout(timer);
              events.push("released");
              resolve();
            };
          });
        }
      }
      set.call(this, candidate, value);
      events.push("stored");
    };
    restore = () => {
      delete cache.get;
      delete cache.reset;
      delete cache.set;
    };
  }

  http
    .createServer((request, response) => {
      try {
        const [, command, marker] = request.url.split("/");
        if (command === "arm" && enabled === undefined && marker) arm(marker);
        else if (command === "release" && release && !events.includes("released")) release();
        else if (command === "restore") restore?.();
        else if (command !== "state") throw new Error("Unexpected cache control");
        response.end(JSON.stringify({ enabled, events }));
      } catch {
        response.writeHead(500).end();
      }
    })
    .listen(socketPath);
}
