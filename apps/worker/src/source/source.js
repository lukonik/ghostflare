const signupAccess = document.body.dataset.signupAccess || "all";

function openPortal() {
  // Ghost omits the Portal script when memberships are disabled.
  if (signupAccess === "none") return;
  if (/^#\/portal\/?$/.test(location.hash)) {
    const action = document.querySelector(".gh-account")
      ? "account"
      : signupAccess === "all"
        ? "signup"
        : "signin";
    location.replace("/members/portal/#/portal/" + action);
  } else if (
    /^#\/portal\/signin\?redirect=[^&]+$/.test(location.hash) ||
    (/^#\/portal\/account\/newsletters\/disabled\/?$/.test(location.hash) &&
      document.querySelector(".gh-account")) ||
    /^#\/portal\/(signin|signup(?:\/free)?|account(?:\/(?:plans|profile|newsletters(?:\/help)?))?)\/?$/.test(
      location.hash,
    )
  ) {
    // Portal runs in a separate document. Only carry the public result
    // of a sign-in returning to Account Home, never the original query.
    const params = new URLSearchParams(location.search);
    let result = "";
    if (/^#\/portal\/account\/?$/.test(location.hash) && params.get("action") === "signin") {
      const member = document.querySelector(".gh-account");
      if (member && params.get("success") === "true") {
        result = "?action=signin&success=true";
      } else if (
        !member &&
        params.get("success") === "false" &&
        params.get("errorCode") === "TOKEN_EXPIRED"
      ) {
        result = "?action=signin&errorCode=TOKEN_EXPIRED&success=false";
      }
    }
    location.replace("/members/portal/" + result + location.hash);
  }
}
openPortal();
window.addEventListener("hashchange", openPortal);

// Direct signup, sign-in and email changes return to Source. Account Home
// handles its own sign-in result in the separate Portal document.
function showMemberNotice() {
  const params = new URLSearchParams(location.search);
  const action = params.get("action");
  const success = params.get("success");
  const expired = success === "false" && params.get("errorCode") === "TOKEN_EXPIRED";
  const direct =
    (action === "signin" || action === "signup") && location.pathname === "/" && !location.hash;
  const member = document.querySelector("#gh-navigation .gh-account");
  const signup = action === "signup";
  const retry =
    direct && expired && !member && (signup ? signupAccess === "all" : signupAccess !== "none");
  const welcome = direct && success === "true" && member;
  const emailChange = action === "updateEmail" && (success === "true" || expired) && member;
  if (!retry && !welcome && !emailChange) return;

  const notice = document.createElement("div");
  notice.className = "member-email-notice";
  if (direct) notice.classList.add("member-signin-notice");
  const message = document.createElement("span");
  message.setAttribute("role", retry ? "alert" : "status");
  if (retry) {
    notice.classList.add("error");
    const link = document.createElement("a");
    link.href = signup ? "/#/portal/signup" : "/#/portal/signin";
    link.textContent = "Click here to retry";
    message.append(
      signup ? "Signup error: Invalid link" : "Could not sign in. Login link expired.",
      document.createElement("br"),
      link,
    );
  } else if (welcome && signup) {
    const publication = document.querySelector("#gh-navigation .gh-navigation-logo").textContent;
    message.append("You've successfully subscribed to ", signupTitle(publication));
  } else if (welcome) {
    const title = document.createElement("strong");
    const firstName = member.dataset.welcomeName;
    title.textContent = firstName ? "Welcome back, " + firstName + "!" : "Welcome back!";
    message.append(title, document.createElement("br"), "You've successfully signed in.");
  } else {
    if (expired) notice.classList.add("expired");
    message.textContent = expired
      ? "Could not update email! Invalid link."
      : "Success! Your email is updated.";
  }
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Close notification");
  if (!direct) close.textContent = "×";
  let timer;
  function dismiss() {
    if (!notice.isConnected) return;
    clearTimeout(timer);
    notice.remove();
    if (direct) {
      // Portal clears the result flags but leaves errorCode on a failed return.
      const url = new URL(location.href);
      url.searchParams.delete("action");
      url.searchParams.delete("success");
      history.replaceState(history.state, "", url.href);
    }
  }
  close.addEventListener("click", dismiss);
  notice.append(message, close);
  document.body.append(notice);
  const motion = direct && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (motion) slideMemberNotice(notice, true);
  if (retry) return;
  timer = setTimeout(() => {
    if (!motion) return dismiss();
    slideMemberNotice(notice, false).finished.then(dismiss, dismiss);
  }, 3000);
}

function signupTitle(publication) {
  // Portal falls back to the literal translation, including its emphasis
  // markers, if a tag is unmatched. Never parse the publication as HTML.
  const tags = [];
  for (const [, closing, name] of publication.matchAll(/<(\/?)(\w+)>/g)) {
    if (!closing) tags.push(name);
    else if (tags.pop() !== name) return "<strong>" + publication + "</strong>";
  }
  if (tags.length) return "<strong>" + publication + "</strong>";
  const title = document.createElement("strong");
  title.textContent = publication;
  return title;
}

function slideMemberNotice(notice, entering) {
  const phone = matchMedia("(max-width: 480px)").matches;
  const outside = phone ? "translateY(-150px)" : "translateX(380px)";
  const bounce = phone ? "translateY(6px)" : entering ? "translateX(-6px)" : "translateX(-10px)";
  return notice.animate(
    {
      transform: entering ? [outside, bounce, "none"] : ["none", bounce, outside],
      offset: [0, entering ? (phone ? 0.5 : 0.6) : phone ? 0.35 : 0.3, 1],
      // CSS keyframes apply the easing separately on either side of the bounce.
      easing: entering ? "cubic-bezier(.215,.61,.355,1)" : "cubic-bezier(.55,.055,.675,.19)",
    },
    { duration: entering || phone ? 550 : 400 },
  );
}
showMemberNotice();

const menu = document.querySelector(".gh-burger");
menu.addEventListener("click", () => {
  menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true"));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    menu.setAttribute("aria-expanded", "false");
    menu.focus();
  }
});
document.querySelector("#navigation").addEventListener("click", (event) => {
  if (event.target.closest("a")) menu.setAttribute("aria-expanded", "false");
});

// Source delegates to Sodo Search. Load public titles, excerpts and taxonomy
// names only when opened, using the publication's anonymous Content API.
const dialog = document.querySelector("#search");
const search = dialog.querySelector("input");
const statusMessage = dialog.querySelector("p");
const results = dialog.querySelector("ul");
async function searchEntries(resource, signal) {
  const params = new URLSearchParams({
    key: document.querySelector('meta[name="ghost-content-api"]').dataset.key,
    fields: resource === "posts" ? "title,excerpt,url" : "name,url",
    limit: "100",
  });
  if (resource === "tags") params.set("filter", "visibility:public");
  const entries = [];
  let page = 1;
  do {
    params.set("page", String(page));
    const response = await fetch("/ghost/api/content/" + resource + "/?" + params, {
      credentials: "omit",
      mode: "same-origin",
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new Error("Search unavailable");
    const data = await response.json();
    for (const item of data[resource]) {
      const url = new URL(item.url);
      if (url.origin !== location.origin) continue;
      const label = item.title || item.name;
      entries.push({
        label,
        url: url.href,
        text: (label + " " + (item.excerpt || "")).toLowerCase(),
      });
    }
    page = data.meta.pagination.next;
  } while (page);
  return entries;
}
let searchData;
let load;
function showMatches() {
  if (!searchData) return;
  const query = search.value.trim().toLowerCase();
  const matches = searchData.filter((item) => item.text.includes(query));
  results.replaceChildren(
    ...matches.map(({ label, url }) => {
      const row = document.createElement("li");
      const anchor = document.createElement("a");
      anchor.textContent = label;
      anchor.href = url;
      row.append(anchor);
      return row;
    }),
  );
  statusMessage.textContent = matches.length ? "" : "No results found";
}
search.addEventListener("input", showMatches);
dialog.addEventListener("toggle", async () => {
  load?.abort();
  results.replaceChildren();
  searchData = null;
  if (!dialog.matches(":popover-open")) return;
  load = new AbortController();
  const { signal } = load;
  statusMessage.textContent = "Searching…";
  try {
    const groups = await Promise.all(
      ["posts", "tags", "authors"].map((kind) => searchEntries(kind, signal)),
    );
    if (signal.aborted) return;
    searchData = groups.flat();
    showMatches();
  } catch {
    if (!signal.aborted) statusMessage.textContent = "Search is unavailable. Please try again.";
  }
});
const share = document.querySelector("#share");
if (share) {
  const url = document.head.querySelector('link[rel="canonical"]').href;
  const title = document.head.querySelector('meta[property="og:title"]')?.content || document.title;
  const text = [title, url].filter(Boolean).join(" ");
  const body = [title, url].filter(Boolean).join("\n\n");
  share.querySelector("input").value = url;
  share.querySelector("a").href =
    "mailto:?subject=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body);
  function addNetwork(name, address, values) {
    const link = document.createElement("a");
    link.textContent = name;
    link.href = address + "?" + new URLSearchParams(values);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    share.querySelector(".gh-share-links").append(link);
  }
  addNetwork("X", "https://twitter.com/intent/tweet", { url, text: title });
  addNetwork("Facebook", "https://www.facebook.com/sharer/sharer.php", { u: url });
  addNetwork("Threads", "https://www.threads.net/intent/post", { text });
  addNetwork("LinkedIn", "https://www.linkedin.com/shareArticle", { mini: "true", url, title });
  addNetwork("Bluesky", "https://bsky.app/intent/compose", { text });
  const syncShare = () => {
    if (location.hash === "#/share") share.showPopover();
    else share.hidePopover();
  };
  share.querySelector("input").addEventListener("focus", (event) => event.target.select());
  share.addEventListener("toggle", () => {
    if (!share.matches(":popover-open") && location.hash === "#/share")
      history.replaceState(null, "", location.pathname + location.search);
  });
  window.addEventListener("hashchange", syncShare);
  syncShare();
}

// Source 1.7.7 pagination.js follows the archive's head links, leaving the
// browser URL and the existing cards in place as the footer comes into view.
function paginateArchive() {
  const feed = document.querySelector(":is(.tag-template, .author-template, .paged) .gh-feed");
  const footer = document.querySelector(".gh-footer");
  const next = document.head.querySelector('link[rel="next"]');
  if (!feed || !footer || !next) return;

  const observer = new IntersectionObserver(async (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    try {
      while (footer.getBoundingClientRect().top <= window.innerHeight) {
        const response = await fetch(next.href, { mode: "same-origin", redirect: "error" });
        // Never import markup from an uploaded sandboxed theme into Source.
        if (!response.ok || response.headers.get("X-Ghostflare-Source") !== "archive") {
          next.remove();
          return;
        }
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        const cards = page.querySelectorAll(".gh-feed > article.gh-card");
        feed.append(...cards);
        const following = page.head.querySelector('link[rel="next"]');
        if (!cards.length || !following) {
          next.remove();
          return;
        }
        next.href = following.href;
      }
      observer.observe(footer);
    } catch {
      // A failed request ends this scroll, as in the bundled Source theme.
      next.remove();
    }
  });
  observer.observe(footer);
}
paginateArchive();

for (const form of document.querySelectorAll("form.gh-form")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    const output = form.querySelector("output");
    const email = form.elements.email.value.trim();
    button.disabled = true;
    form.classList.remove("error");
    output.value = "";
    try {
      const token = await fetch("/members/api/integrity-token/");
      if (!token.ok) throw new Error();
      const result = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          emailType: "signup",
          integrityToken: await token.text(),
          autoRedirect: false,
        }),
      });
      if (!result.ok) {
        const body = await result.json().catch(() => null);
        const message = body?.errors?.[0]?.message;
        form.classList.add("error");
        output.value = message || "We couldn't send the link. Please try again.";
        return;
      }
      form.reset();
      output.value = "Check your inbox for a confirmation link.";
    } catch {
      form.classList.add("error");
      output.value = "We couldn't send the link. Please try again.";
    } finally {
      button.disabled = false;
    }
  });
}
