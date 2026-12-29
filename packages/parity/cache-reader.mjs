// Opt-in entry for the second disposable reader only. The application still
// renders the response, chooses the revision and uses the real Cache API.
import application from "./index.js";

const events = [];
const revisions = [];
let restore;
let released = false;

function arm(marker) {
  const original = Object.getOwnPropertyDescriptor(caches, "open");
  const open = caches.open.bind(caches);
  const list = (request) => new URL(request.url).pathname.endsWith("/ghost/api/content/posts/");
  Object.defineProperty(caches, "open", {
    configurable: true,
    async value(name) {
      const cache = await open(name);
      if (name !== "ghostflare-public-v7") return cache;
      return {
        async match(key) {
          const result = await cache.match(key);
          if (list(key)) {
            events.push(result ? "hit" : "miss");
            revisions.push(new URL(key.url).pathname.split("/")[2]);
          }
          return result;
        },
        async put(key, entry) {
          if (!list(key)) return cache.put(key, entry);
          const { posts } = await entry.clone().json();
          if (posts.some((post) => post.title === marker)) {
            events.push("entered");
            const deadline = Date.now() + 15000;
            while (!released && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            if (!released) events.push("timeout");
          }
          await cache.put(key, entry);
          events.push("stored");
        },
      };
    },
  });
  restore = () => {
    if (original) Object.defineProperty(caches, "open", original);
    else delete caches.open;
  };
}

export default {
  ...application,
  fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.origin !== "http://cache.invalid") return application.fetch(request, env, context);
    const [, command, marker] = url.pathname.split("/");
    if (command === "arm" && !restore && marker) arm(marker);
    else if (command === "release" && events.includes("entered") && !released) {
      events.push("released");
      released = true;
    } else if (command === "restore") restore?.();
    else if (command !== "state") throw new Error("Unexpected cache control");
    return Response.json({ enabled: Boolean(restore), events, revisions });
  },
};
