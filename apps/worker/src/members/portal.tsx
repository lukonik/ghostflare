import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ChevronLeft, MailCheck, X } from "lucide-react";
import {
  MemberAccount,
  PreferenceButton,
  type Account,
  type AccountScreen,
  type AccountUpdate,
  type Newsletter,
  type PortalSite,
} from "./account";
import "./portal.css";

type Screen = "signup" | "signin" | AccountScreen;
type SignupDetails = { email: string; name: string };
const memberEndpoint = "/members/api/member/";

function portalScreen(hash: string): Screen | undefined {
  switch (hash.replace(/\/$/, "")) {
    case "#/portal/signup":
    case "#/portal/signup/free":
      return "signup";
    case "#/portal/signin":
      return "signin";
    case "#/portal/account":
      return "account";
    case "#/portal/account/plans":
      return "account/plans";
    case "#/portal/account/profile":
      return "account/profile";
    case "#/portal/account/newsletters":
      return "account/newsletters";
    case "#/portal/account/newsletters/help":
      return "account/newsletters/help";
  }
}

export function MemberPortal() {
  const [screen, setScreen] = useState<Screen>();
  const [member, setMember] = useState<Account | null>();
  const [site, setSite] = useState<PortalSite | null>();
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState("");
  const [signupDetails, setSignupDetails] = useState<SignupDetails | null>(null);
  const [signupNewsletters, setSignupNewsletters] = useState<Newsletter[] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const memberRead = useRef<AbortController>(null);

  useEffect(() => {
    let directoryRead: AbortController | undefined;
    async function readDirectory() {
      directoryRead?.abort();
      const controller = new AbortController();
      directoryRead = controller;
      try {
        const response = await fetch("/members/portal/newsletters/", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Email preferences unavailable");
        const directory: PortalSite = await response.json();
        if (!Array.isArray(directory.newsletters)) throw new Error("Email preferences unavailable");
        if (!controller.signal.aborted) setSite(directory);
      } catch {
        if (!controller.signal.aborted) setSite((previous) => previous ?? null);
      }
    }
    void readDirectory();
    window.addEventListener("focus", readDirectory);
    return () => {
      directoryRead?.abort();
      window.removeEventListener("focus", readDirectory);
    };
  }, [directoryAttempt]);

  useEffect(() => {
    async function refresh() {
      if (pending.current) return;
      memberRead.current?.abort();
      const controller = new AbortController();
      memberRead.current = controller;
      try {
        const response = await fetch(memberEndpoint, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Account unavailable");
        const data: Account | null = response.status === 204 ? null : await response.json();
        if (controller.signal.aborted) return;
        setMember(data);
        setAccountError("");
      } catch {
        if (!controller.signal.aborted) {
          setMember(undefined);
          setAccountError("Your account could not be loaded. Please refresh the page.");
        }
      }
    }
    function navigate() {
      setScreen(portalScreen(location.hash));
      setSent("");
      setSignupDetails(null);
      setSignupNewsletters(null);
      setError("");
      setNotice("");
    }
    navigate();
    void refresh();
    window.addEventListener("hashchange", navigate);
    window.addEventListener("focus", refresh);
    return () => {
      memberRead.current?.abort();
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const loaded = member !== undefined;
  const signedIn = !!member;
  const choosingNewsletters = !!signupNewsletters;
  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    if (screen) {
      if (!modal.open) modal.showModal();
      modal.querySelector<HTMLElement>("#member-title")?.focus();
    } else if (modal.open) {
      modal.close();
    }
  }, [screen, loaded, signedIn, choosingNewsletters, sent]);

  const open = (page: Screen) => {
    location.hash = "/portal/" + page;
  };
  const accountPage = (page: AccountScreen) => {
    history.replaceState(history.state, "", "#/portal/" + page);
    setScreen(page);
    setError("");
    setNotice("");
  };
  const close = () => {
    history.replaceState(history.state, "", location.pathname + location.search);
    setScreen(undefined);
    setSent("");
    setSignupDetails(null);
    setSignupNewsletters(null);
    setError("");
    setNotice("");
  };

  function startAction() {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    return true;
  }

  function finishAction() {
    pending.current = false;
    setBusy(false);
  }

  function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (screen === "signup" && !site) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const name = String(form.get("name") ?? "").trim();
    if (screen === "signup" && site && site.newsletters.length > 1) {
      setSignupDetails({ email, name });
      setSignupNewsletters(
        site.newsletters.filter(({ subscribe_on_signup }) => subscribe_on_signup),
      );
      setError("");
      return;
    }
    void send({ email, name });
  }

  async function send({ email, name }: SignupDetails, newsletters?: Newsletter[]) {
    if (!startAction()) return;
    const requestedPage = location.hash;
    try {
      const integrity = await fetch("/members/api/integrity-token/");
      if (!integrity.ok) throw new Error();
      const response = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          ...(name ? { name } : {}),
          ...(newsletters
            ? { newsletters: newsletters.map(({ id, name }) => ({ id, name })) }
            : {}),
          emailType: screen === "signup" ? "signup" : "signin",
          integrityToken: await integrity.text(),
          autoRedirect: false,
        }),
      });
      if (!response.ok) throw new Error();
      if (location.hash === requestedPage) setSent(email);
    } catch {
      if (location.hash === requestedPage) {
        setError("We couldn't send the link. Please try again.");
      }
    } finally {
      finishAction();
    }
  }

  async function updateAccount(fields: AccountUpdate, message: string) {
    if (!member || !startAction()) return;
    memberRead.current?.abort();
    const editingProfile = fields.name !== undefined;
    const requestedPage = location.hash;
    try {
      if (!editingProfile || fields.name !== (member.name ?? "")) {
        const response = await fetch(memberEndpoint, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-Ghostflare-Member": member.uuid },
          body: JSON.stringify(fields),
        });
        if (response.status === 409) return location.reload();
        if (response.status === 401 || response.status === 204) {
          setMember(null);
          if (location.hash === requestedPage) {
            setScreen("signin");
            history.replaceState(history.state, "", "#/portal/signin");
            setError("Please sign in again to update your account.");
          }
          return;
        }
        if (!response.ok) throw new Error("Update failed");
        setMember(await response.json());
      }
      if (location.hash !== requestedPage) return;
      if (editingProfile) accountPage("account");
      setNotice(message);
    } catch {
      if (location.hash !== requestedPage) return;
      setError(
        editingProfile
          ? "Failed to update account details"
          : "Failed to update newsletter settings",
      );
    } finally {
      finishAction();
    }
  }

  async function logout() {
    if (!member || !startAction()) return;
    memberRead.current?.abort();
    try {
      const response = await fetch("/members/api/session/", {
        method: "DELETE",
        headers: { "X-Ghostflare-Member": member.uuid },
      });
      if (response.status === 409) return location.reload();
      if (response.status !== 204) throw new Error();
      setMember(null);
      location.replace("/");
    } catch {
      setError("We couldn't sign you out. Please try again.");
    } finally {
      finishAction();
    }
  }

  const signup = screen === "signup";
  const action = signup ? "Sign up" : "Sign in";
  const accountScreen =
    screen === "account/plans" ||
    screen === "account/profile" ||
    screen === "account/newsletters" ||
    screen === "account/newsletters/help"
      ? screen
      : "account";
  const showBack = signedIn ? accountScreen !== "account" : signup && choosingNewsletters && !sent;
  function back() {
    if (signedIn)
      accountPage(screen === "account/newsletters/help" ? "account/newsletters" : "account");
    else {
      setSignupNewsletters(null);
      setError("");
    }
  }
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
      <dialog
        ref={dialog}
        aria-labelledby="member-title"
        className={member && accountScreen === "account" ? "member-account-home" : undefined}
        style={
          site?.accent_color
            ? ({ "--member-accent": site.accent_color } as CSSProperties)
            : undefined
        }
        onCancel={(event) => {
          event.preventDefault();
          if (!pending.current) close();
        }}
      >
        {showBack && (
          <button className="member-back" aria-label="Back" onClick={back} disabled={busy}>
            <ChevronLeft aria-hidden size={18} strokeWidth={1.4} /> Back
          </button>
        )}
        <button className="member-close" aria-label="Close" onClick={close} disabled={busy}>
          <X aria-hidden size={24} strokeWidth={1.25} />
        </button>
        {screen && member ? (
          <MemberAccount
            key={member.uuid}
            member={member}
            screen={accountScreen}
            site={site}
            busy={busy}
            navigate={accountPage}
            update={updateAccount}
            logout={logout}
          />
        ) : member === undefined ? (
          <h2 id="member-title" tabIndex={-1}>
            {accountError ? "Account unavailable" : "Loading…"}
          </h2>
        ) : sent ? (
          <>
            <MailCheck aria-hidden size={40} />
            <h2 id="member-title" tabIndex={-1}>
              Check your email
            </h2>
            <p>
              Open the link we sent to <strong>{sent}</strong> to finish{" "}
              {signup ? "subscribing" : "signing in"}.
            </p>
            <button
              onClick={() => {
                setSignupDetails(null);
                setSignupNewsletters(null);
                setSent("");
              }}
            >
              Use another email
            </button>
          </>
        ) : signup && signupDetails && signupNewsletters && site ? (
          <>
            <h2 className="member-auth-title" id="member-title" tabIndex={-1}>
              {site.title || "Sign up"}
            </h2>
            <p className="member-choice-title">Choose your newsletters</p>
            <div className="member-list">
              {site.newsletters.map((newsletter) => {
                const checked = signupNewsletters.some(({ id }) => id === newsletter.id);
                return (
                  <PreferenceButton
                    key={newsletter.id}
                    label={newsletter.name}
                    description={newsletter.description}
                    testId="toggle-wrapper"
                    checked={checked}
                    busy={busy}
                    onClick={() =>
                      setSignupNewsletters(
                        checked
                          ? signupNewsletters.filter(({ id }) => id !== newsletter.id)
                          : [...signupNewsletters, newsletter],
                      )
                    }
                  />
                );
              })}
            </div>
            <button
              className="member-action member-continue"
              disabled={busy}
              onClick={() => {
                const selected = site.newsletters.filter(({ id }) =>
                  signupNewsletters.some((choice) => choice.id === id),
                );
                void send(signupDetails, selected);
              }}
            >
              {busy ? "Sending…" : "Continue"}
            </button>
          </>
        ) : (
          <>
            <h2 className="member-auth-title" id="member-title" tabIndex={-1}>
              {signup ? site?.title || action : action}
            </h2>
            <form className="member-auth" onSubmit={begin}>
              {signup && (
                <label>
                  Name
                  <input
                    type="text"
                    autoComplete="name"
                    name="name"
                    placeholder="Jamie Larson"
                    defaultValue={signupDetails?.name}
                    maxLength={191}
                    readOnly={busy}
                  />
                </label>
              )}
              <label>
                {signup ? "Email" : "Email address"}
                <input
                  type="email"
                  autoComplete="email"
                  name="email"
                  placeholder="you@example.com"
                  defaultValue={signupDetails?.email}
                  required
                  readOnly={busy}
                />
              </label>
              <button className="member-action" type="submit" disabled={busy || (signup && !site)}>
                {busy ? "Sending…" : signup ? action : "Continue"}
              </button>
            </form>
            {signup && site === null && (
              <div>
                <p role="alert">Email preferences could not be loaded.</p>
                <button
                  className="member-secondary"
                  onClick={() => {
                    setSite(undefined);
                    setDirectoryAttempt((attempt) => attempt + 1);
                  }}
                >
                  Retry
                </button>
              </div>
            )}
            <button
              data-testid={signup ? "signin-switch" : undefined}
              disabled={busy}
              onClick={() => open(signup ? "signin" : "signup")}
            >
              {signup ? "Already a member? Sign in" : "No account? Subscribe"}
            </button>
          </>
        )}
        {(error || accountError) && <p role="alert">{error || accountError}</p>}
        {notice && (
          <p role="status" data-testid="popup-notification-success">
            {notice}
          </p>
        )}
      </dialog>
    </div>
  );
}
