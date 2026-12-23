(function () {
  const dialog = document.querySelector("#access");
  const trigger = document.querySelector("a.access-trigger");
  const closeButton = dialog.querySelector(".close-dialog");
  const code = dialog.querySelector("input");
  if (typeof dialog.showModal === "function") {
    function openDialog() {
      dialog.showModal();
      code.focus();
    }
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      openDialog();
    });
    closeButton.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => trigger.focus());
    if (dialog.hasAttribute("data-auto-open")) openDialog();
  } else {
    dialog.setAttribute("open", "");
    document.body.classList.add("inline-dialog");
  }

  const form = document.querySelector("#subscribe");
  const email = form.querySelector("input");
  const button = form.querySelector("button");
  const feedback = form.querySelector(".subscribe-feedback");
  const invalidEmail = "Please enter a valid email address";
  const genericError = "Something went wrong, please try again.";

  function setState(state) {
    form.dataset.state = state;
    form.setAttribute("aria-busy", String(state === "loading"));
    email.disabled = button.disabled = state !== "idle";
  }

  function notify(message, state = "idle") {
    feedback.dataset.state = state;
    feedback.textContent = message;
  }

  function completed(message, feedbackState) {
    notify(message, feedbackState);
    setState("success");
    window.setTimeout(() => setState("idle"), 1000);
  }

  function history() {
    try {
      const entries = JSON.parse(window.sessionStorage.getItem("ghost-history"));
      return Array.isArray(entries) ? entries : undefined;
    } catch {
      // Unavailable storage does not prevent signup.
      return undefined;
    }
  }

  async function errorMessage(response) {
    const data = await response.json().catch(() => null);
    const error = data?.errors?.[0];
    if (!error?.message) return genericError;
    if (/email is not valid|valid email address/i.test(error.message)) return invalidEmail;
    if (error?.type === "TooManyRequestsError") return "Too many sign-up attempts, try again later";
    if (/restricted/i.test(error.message))
      return "Signups from this email domain are currently restricted.";
    return genericError;
  }

  const page = new URL(window.location.href);
  if (page.searchParams.get("action") === "signup") {
    if (page.searchParams.get("success") === "true") {
      completed("Subscription confirmed!", "success");
    }
    page.searchParams.delete("action");
    page.searchParams.delete("success");
    window.history.replaceState({}, "", page.pathname + page.search + page.hash);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (email.disabled) return;
    email.value = email.value.trim();
    if (!email.checkValidity()) {
      notify(invalidEmail, "error");
      email.focus();
      return;
    }

    notify("");
    setState("loading");
    try {
      const integrity = await fetch("/members/api/integrity-token/");
      if (!integrity.ok) throw new Error("Could not start signup");
      const response = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.value,
          emailType: "subscribe",
          labels: [],
          autoRedirect: true,
          urlHistory: history(),
          integrityToken: await integrity.text(),
        }),
      });
      if (!response.ok) {
        const message = await errorMessage(response);
        setState("idle");
        notify(message, "error");
        return;
      }
      email.value = "";
      completed("Thanks! Now check your email to confirm.");
    } catch {
      setState("idle");
      notify(genericError, "error");
    }
  });
})();
