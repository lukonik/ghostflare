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
