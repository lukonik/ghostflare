function openPortal() {
  if (/^#\/portal\/?$/.test(location.hash)) {
    const action = document.querySelector(".gh-account") ? "account" : "signup";
    location.replace("/members/portal/#/portal/" + action);
  } else if (/^#\/portal\/(signin|signup(?:\/free)?|account)\/?$/.test(location.hash)) {
    location.replace("/members/portal/" + location.hash);
  }
}
openPortal();
window.addEventListener("hashchange", openPortal);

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

const search = document.querySelector("#search input");
search.addEventListener("input", () => {
  for (const item of document.querySelectorAll("#search li")) {
    item.hidden = !item.textContent.toLowerCase().includes(search.value.trim().toLowerCase());
  }
});
document.querySelector("#share input")?.addEventListener("focus", (event) => event.target.select());

// Source 1.7.7 pagination.js follows the archive's head links, leaving the
// browser URL and the existing cards in place as the footer comes into view.
function paginateArchive() {
  const feed = document.querySelector(":is(.tag-template, .author-template) .gh-feed");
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

for (const form of document.querySelectorAll(".gh-form")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    const output = form.querySelector("output");
    const email = form.elements.email.value.trim();
    button.disabled = true;
    output.value = "";
    try {
      const token = await fetch("/members/api/integrity-token/");
      if (!token.ok) throw new Error();
      const result = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          emailType: "subscribe",
          integrityToken: await token.text(),
          autoRedirect: false,
        }),
      });
      if (!result.ok) throw new Error();
      form.reset();
      output.value = "Check your inbox for a confirmation link.";
    } catch {
      output.value = "We couldn't send the link. Please try again.";
    } finally {
      button.disabled = false;
    }
  });
}
