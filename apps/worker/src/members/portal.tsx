import { useEffect, useRef, useState, type FormEvent } from "react";
import { MailCheck, X } from "lucide-react";
import "./portal.css";

type Account = { email: string; name: string | null };
type Screen = "signup" | "signin" | "account";

export function MemberPortal() {
  const [screen, setScreen] = useState<Screen>();
  const [member, setMember] = useState<Account | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/members/api/member/", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Account unavailable");
        setMember(response.status === 204 ? null : await response.json());
      } catch {
        if (!controller.signal.aborted)
          setError("Your account could not be loaded. Please refresh the page.");
      }
    }
    function navigate() {
      const page = location.hash.replace(/\/$/, "").split("/")[2];
      setScreen(page === "signup" || page === "signin" || page === "account" ? page : undefined);
      setSent("");
      setError("");
    }
    navigate();
    void refresh();
    window.addEventListener("hashchange", navigate);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    if (screen) dialog.current?.showModal();
    else dialog.current?.close();
  }, [screen]);

  const open = (page: Screen) => {
    location.hash = "/portal/" + page;
  };
  const close = () => {
    history.replaceState(history.state, "", location.pathname + location.search);
    setScreen(undefined);
  };

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    setBusy(true);
    setError("");
    try {
      const integrity = await fetch("/members/api/integrity-token/");
      if (!integrity.ok) throw new Error();
      const response = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          emailType: screen === "signup" ? "signup" : "signin",
          integrityToken: await integrity.text(),
          autoRedirect: false,
        }),
      });
      if (!response.ok) throw new Error();
      setSent(email);
    } catch {
      setError("We couldn't send the link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      const response = await fetch("/members/api/session/", { method: "DELETE" });
      if (response.status !== 204) throw new Error();
      setMember(null);
      close();
    } catch {
      setError("We couldn't sign you out. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const signup = screen === "signup";
  const action = signup ? "Subscribe" : "Sign in";
  return (
    <div className="member-portal">
      {member ? (
        <button className="member-action" onClick={() => open("account")}>
          Account
        </button>
      ) : (
        <>
          <button onClick={() => open("signin")}>Sign in</button>
          <button className="member-action" onClick={() => open("signup")}>
            Subscribe
          </button>
        </>
      )}
      <dialog ref={dialog} aria-labelledby="member-title" onCancel={close}>
        <button className="member-close" aria-label="Close" onClick={close}>
          <X size={21} />
        </button>
        {member ? (
          <>
            <h2 id="member-title">Your account</h2>
            <p>{member.email}</p>
            <button disabled={busy} className="member-action" onClick={logout}>
              Sign out
            </button>
          </>
        ) : sent ? (
          <>
            <MailCheck aria-hidden size={40} />
            <h2 id="member-title">Check your email</h2>
            <p>
              Open the link we sent to <strong>{sent}</strong> to finish{" "}
              {signup ? "subscribing" : "signing in"}.
            </p>
            <button onClick={() => setSent("")}>Use another email</button>
          </>
        ) : (
          <>
            <h2 id="member-title">{action}</h2>
            <form onSubmit={send}>
              <label>
                Email address
                <input
                  type="email"
                  autoComplete="email"
                  name="email"
                  placeholder="you@example.com"
                  required
                />
              </label>
              <button className="member-action" type="submit" disabled={busy}>
                {busy ? "Sending…" : action}
              </button>
            </form>
            <button onClick={() => open(signup ? "signin" : "signup")}>
              {signup ? "Already a member? Sign in" : "No account? Subscribe"}
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
    </div>
  );
}
