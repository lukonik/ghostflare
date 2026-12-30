import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type InvalidEvent,
} from "react";
import { ChevronLeft, Mail, MailCheck, X } from "lucide-react";
import { plansSource } from "./plans-source";
import {
  MemberAccount,
  PreferenceButton,
  commentNotice,
  newsletterNotice,
  profileNotice,
  unsubscribeNotice,
  type Account,
  type AccountScreen,
  type AccountUpdate,
  type Newsletter,
  type PortalSite,
} from "./account";
import "./portal.css";
import "./email-notice.css";

type Screen = "portal" | "signup" | "signup/free" | "signin" | AccountScreen;
type SignupDetails = { email: string; name: string };
type SentMail = { email: string; codeRef?: string; redirect?: string };
const memberEndpoint = "/members/api/member/";
const inboxNotice = "Check your inbox to verify email update";
const restoredNotice = "You have been successfully resubscribed";
const restoreError = "Your email has failed to resubscribe, please try again";
const newsletterError = "Failed to update newsletter settings";
const signInNotice = "You've successfully signed in.";
const expiredSignIn = "Could not sign in. Login link expired.";
const signupError = "Failed to sign up, please try again";

async function requestEmailChange(uuid: string, email: string) {
  const session = await fetch("/members/api/session/", { cache: "no-store" });
  if (session.status !== 200) return session;
  const identity = await session.text();
  return fetch(memberEndpoint + "email/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Ghostflare-Member": uuid },
    body: JSON.stringify({ email, identity }),
  });
}

function portalScreen(hash: string): Screen | undefined {
  // The return address belongs to the sign-in request. Never navigate to it here.
  if (/^#\/portal\/signin\?redirect=[^&]+$/.test(hash)) return "signin";
  switch (hash.replace(/\/$/, "")) {
    case "#/portal":
      return "portal";
    case "#/portal/signup":
      return "signup";
    case "#/portal/signup/free":
      return "signup/free";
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
    case "#/portal/account/newsletters/disabled":
      return "account/newsletters/disabled";
  }
}

export function MemberPortal() {
  const [screen, setScreen] = useState<Screen>();
  const [directHelp, setDirectHelp] = useState(false);
  const [member, setMember] = useState<Account | null>();
  const [site, setSite] = useState<PortalSite | null>();
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState<SentMail>();
  const [{ missingName, signupEmailError }, setSignupErrors] = useState<{
    missingName?: boolean;
    signupEmailError?: string;
  }>({});
  const [signupDetails, setSignupDetails] = useState<SignupDetails | null>(null);
  const [signupNewsletters, setSignupNewsletters] = useState<Newsletter[] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const autoLogoutAttempted = useRef(false);
  const memberRead = useRef<AbortController>(null);
  const sourceReturn = useRef<string | null>(null);
  const accountBack = useRef<AccountScreen>("account");
  const deliveryClickReturn = useRef(false);

  const emailError = notice === newsletterError || notice === restoreError;
  const accountNotice =
    notice === inboxNotice ||
    notice === profileNotice ||
    notice === restoredNotice ||
    emailError ||
    (screen === "account/newsletters" &&
      (notice === newsletterNotice || notice === commentNotice || notice === unsubscribeNotice));
  useEffect(() => {
    if (!accountNotice && notice !== signInNotice && notice !== expiredSignIn) return;
    // Keep the retry link available until the reader acts or closes the warning.
    const timer =
      notice === expiredSignIn ? undefined : window.setTimeout(() => setNotice(""), 3000);
    return () => {
      window.clearTimeout(timer);
      if (notice === signInNotice || notice === expiredSignIn) {
        const url = new URL(location.href);
        url.searchParams.delete("action");
        url.searchParams.delete("success");
        if (notice === expiredSignIn) url.searchParams.delete("errorCode");
        history.replaceState(history.state, "", url.href);
      }
    };
  }, [accountNotice, notice]);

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

  const showRefreshedAccount = useEffectEvent((next: Account | null) => {
    // Account Home notices do not identify the reader.
    const changedReader = next?.uuid !== member?.uuid || next?.email !== member?.email;
    if (changedReader && (notice === restoredNotice || emailError)) setNotice("");
    if (screen === "email-suppressed" && (!next?.email_suppression.suppressed || changedReader)) {
      setScreen("account");
    }
    setMember(next);
    setAccountError("");
  });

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
        showRefreshedAccount(data);
      } catch {
        if (!controller.signal.aborted) {
          setMember(undefined);
          setAccountError("Your account could not be loaded. Please refresh the page.");
        }
      }
    }
    function navigate(event?: HashChangeEvent) {
      const next = portalScreen(location.hash);
      // The Account link and plans prompt both leave Source. Only the
      // initial navigation can supply a return path for this visit.
      sourceReturn.current =
        !event && (next === "account/plans" || next === "account")
          ? plansSource(document.referrer, location.origin)
          : null;
      setDirectHelp(next === "account/newsletters/help");
      accountBack.current = "account";
      setScreen(next);
      setSent(undefined);
      setSignupErrors({});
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
  const policy = site?.members_signup_access;
  const signinAllowed = policy !== undefined && policy !== "none";
  useEffect(() => {
    if (screen !== "account" || !loaded || !signinAllowed) return;
    const params = new URLSearchParams(location.search);
    if (params.get("action") !== "signin") return;
    if (signedIn && params.get("success") === "true") setNotice(signInNotice);
    if (
      !signedIn &&
      params.get("success") === "false" &&
      params.get("errorCode") === "TOKEN_EXPIRED"
    )
      setNotice(expiredSignIn);
  }, [screen, loaded, signedIn, signinAllowed]);
  const freeSignupAllowed = policy === "all";
  const guestAccount = screen === "account" && member === null && signinAllowed;
  const expired = guestAccount && notice === expiredSignIn;
  const resolvedScreen = screen === "portal" ? (freeSignupAllowed ? "signup" : "signin") : screen;
  const signup = resolvedScreen === "signup" || resolvedScreen === "signup/free";
  const emailWarning = signup && signupEmailError;
  const signupConfirmation = member === null && signup && signinAllowed && !!sent;
  const choosingNewsletters = !!signupNewsletters;
  const retrySignup =
    signup &&
    member === null &&
    freeSignupAllowed &&
    !choosingNewsletters &&
    notice === signupError;
  const errorNotice = expired || emailError || retrySignup;
  const focusDialog =
    signedIn &&
    (screen === "account/plans" ||
      screen === "account/profile" ||
      screen === "email-suppressed" ||
      screen === "account/newsletters/disabled" ||
      screen === "account/newsletters/help");
  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    const afterClick = deliveryClickReturn.current;
    deliveryClickReturn.current = false;
    if (screen) {
      if (!modal.open) modal.showModal();
      // Removing the clicked Re-enable button leaves focus on the document.
      // Keyboard activation still moves focus to the Account Home heading.
      else if (afterClick && screen === "account") return;
      else if (signupConfirmation) return;
      // Leave the first action to Tab, including support on the disabled email FAQ.
      if (focusDialog && policy && policy !== "none") modal.focus();
      else
        (
          modal.querySelector<HTMLInputElement>(
            signup ? ".member-auth input" : ".member-code input",
          ) ?? modal.querySelector<HTMLElement>("#member-title")
        )?.focus();
    } else if (modal.open) {
      modal.close();
    }
  }, [
    screen,
    signup,
    signupConfirmation,
    loaded,
    signedIn,
    focusDialog,
    policy,
    choosingNewsletters,
    sent,
  ]);

  useEffect(() => {
    if (!screen || !signedIn || policy !== "none") {
      autoLogoutAttempted.current = false;
      return;
    }
    if (!busy && !autoLogoutAttempted.current) {
      autoLogoutAttempted.current = true;
      void logout();
    }
  }, [screen, signedIn, member?.uuid, policy, busy]);

  const open = (page: Screen) => {
    location.hash = "/portal/" + page;
  };
  const accountPage = (page: AccountScreen) => {
    // A profile opened from help returns there. Internal help offers Back,
    // while a direct link has no previous account page.
    const help = "account/newsletters/help";
    // An internal shortcut has a return destination even if an earlier visit used a link.
    if (page === help && screen !== "account/profile") setDirectHelp(false);
    if (page === "account/profile" && screen === help) accountBack.current = help;
    else if (page === help && screen === "account/newsletters") accountBack.current = screen;
    else accountBack.current = "account";
    // Both the delivery warning and the shortcut keep the Account Home fragment.
    if (page !== "email-suppressed" && !(page === help && screen === "account"))
      history.replaceState(history.state, "", "#/portal/" + page);
    setScreen(page);
    setError("");
    setNotice("");
  };
  const close = () => {
    // Portal adds a history entry when dismissing the prompt on Source.
    if (signupConfirmation && plansSource(document.referrer, location.origin) === "/") {
      location.assign("/");
      return;
    }
    // Account Home also opens for guests, who can dismiss sign-in before
    // they have a session. Return only to the validated Source path.
    if (sourceReturn.current && (signedIn || guestAccount)) {
      location.replace(sourceReturn.current);
      return;
    }
    history.replaceState(history.state, "", location.pathname + location.search);
    setScreen(undefined);
    setSent(undefined);
    setSignupErrors({});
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

  function invalidEmail(event: InvalidEvent<HTMLInputElement>) {
    const { form, validity } = event.currentTarget;
    if (!signup || !form) return;
    // Native validation blocks begin(), so check the raw Name here too when present.
    event.preventDefault();
    setSignupErrors({
      missingName: new FormData(form).get("name") === "",
      signupEmailError: validity.valueMissing
        ? "Enter your email address"
        : "Invalid email address",
    });
  }

  function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!site || !signinAllowed || (signup && !freeSignupAllowed)) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    // Portal validates the raw field on submit and keeps the error while the reader edits.
    const enteredName = String(form.get("name") ?? "");
    if (signup && site.portal_name && !enteredName) {
      setSignupErrors({ missingName: true });
      return;
    }
    setSignupErrors({});
    const name = enteredName.trim();
    if (signup && site.newsletters.length > 1) {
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
    const redirect = screen === "account" ? location.origin + "/#/portal/account/" : undefined;
    try {
      const integrity = await fetch("/members/api/integrity-token/");
      if (!integrity.ok) throw new Error();
      const response = await fetch("/members/api/send-magic-link/", {
        method: "POST",
        // Keep the standalone form out of the signup link. Without a referrer it returns to Source.
        referrerPolicy: signup ? "no-referrer" : undefined,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          ...(signup && { name, requestSrc: "portal" }),
          ...(newsletters
            ? { newsletters: newsletters.map(({ id, name }) => ({ id, name })) }
            : {}),
          emailType: signup ? "signup" : "signin",
          integrityToken: await integrity.text(),
          ...(!signup && { includeOTC: true }),
          autoRedirect: signup || !!redirect,
          redirect,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const message = body?.errors?.[0]?.message;
        if (location.hash !== requestedPage) return;
        if (typeof message === "string" && message) return setError(message);
        // Only the signup form offers Retry. The newsletter picker has a separate action.
        if (signup && !newsletters && response.status === 500) return setNotice(signupError);
        return setError("We couldn't send the link. Please try again.");
      }
      const body = signup ? null : await response.json().catch(() => null);
      const codeRef = typeof body?.otc_ref === "string" ? body.otc_ref : undefined;
      if (location.hash === requestedPage) setSent({ email, codeRef, redirect });
    } catch {
      if (location.hash === requestedPage) {
        setError("We couldn't send the link. Please try again.");
      }
    } finally {
      finishAction();
    }
  }

  async function verifyCode(otc: string) {
    if (!sent?.codeRef || !signinAllowed || member || !startAction()) return;
    const requestedPage = location.hash;
    try {
      if (!otc) return setError("Enter code above");
      const integrity = await fetch("/members/api/integrity-token/");
      if (!integrity.ok) throw new Error();
      const response = await fetch("/members/api/verify-otc/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otc,
          otcRef: sent.codeRef,
          // A direct sign-in returns to Source, never the standalone form's referrer.
          redirect: sent.redirect ?? location.origin + "/",
          integrityToken: await integrity.text(),
        }),
      });
      if (location.hash !== requestedPage) return;
      if (response.status === 409) return location.reload();
      const body = await response.json();
      if (!response.ok || typeof body.redirectUrl !== "string") throw new Error();
      const url = new URL(body.redirectUrl);
      if (
        url.origin !== location.origin ||
        url.pathname !== "/members/" ||
        url.username ||
        url.password
      )
        throw new Error();
      if (location.hash === requestedPage) location.assign(url.href);
    } catch {
      if (location.hash === requestedPage) setError("Failed to verify code, please try again");
    } finally {
      finishAction();
    }
  }

  async function updateAccount(fields: AccountUpdate, message: string, newEmail?: string) {
    if (!member || !startAction()) return;
    memberRead.current?.abort();
    const editingProfile = fields.name !== undefined;
    const requestedPage = location.hash;
    let requestingEmail = false;
    try {
      // Portal sends an empty profile update for a blank, previously null name.
      // Keep the pending email out of this write and wait for it to finish.
      const blank = newEmail && member.name === null && fields.name === "";
      if (!editingProfile || blank || fields.name !== (member.name ?? "")) {
        const response = await fetch(memberEndpoint, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-Ghostflare-Member": member.uuid },
          body: JSON.stringify(blank ? {} : fields),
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
      if (newEmail) {
        requestingEmail = true;
        const result = await requestEmailChange(member.uuid, newEmail);
        if (result.status === 409) return location.reload();
        if (result.status !== 201) throw new Error("Verification request failed");
      }
      if (location.hash !== requestedPage) return;
      if (editingProfile) accountPage("account");
      setNotice(newEmail ? inboxNotice : message);
    } catch {
      if (location.hash !== requestedPage) return;
      if (requestingEmail) return setError("Failed to send verification email");
      if (accountScreen === "account" && fields.newsletters) return setNotice(newsletterError);
      setError(editingProfile ? "Failed to update account details" : newsletterError);
    } finally {
      finishAction();
    }
  }

  function returnFromDelivery(pointerClick: boolean) {
    deliveryClickReturn.current = pointerClick;
    setScreen("account");
  }

  async function restoreEmail(showPreferences: boolean, pointerClick: boolean) {
    if (!member || !startAction()) return;
    memberRead.current?.abort();
    const requestedPage = location.hash;
    let removed = false;
    try {
      // Clearing the delivery flag must never send a new set of preferences.
      const response = await fetch(memberEndpoint + "suppression/", {
        method: "DELETE",
        headers: { "X-Ghostflare-Member": member.uuid },
      });
      if (response.status === 409 || response.status === 401) return location.reload();
      if (response.status !== 204) throw new Error("Delivery unavailable");
      removed = true;
      // Back to Account Home retains the DELETE notice. Switching to
      // preferences creates a new notice after the profile refresh instead.
      if (!showPreferences && location.hash === requestedPage) setNotice(restoredNotice);
      const refreshed = await fetch(memberEndpoint, { cache: "no-store" }).catch(() => null);
      if (!refreshed) {
        // A rejected profile request sends Portal back with the original
        // confirmation and the previous profile. The DELETE already succeeded.
        if (showPreferences) throw new Error("Account unavailable");
        if (location.hash === requestedPage) returnFromDelivery(pointerClick);
        return;
      }
      if (refreshed.status === 204) return location.reload();
      // The DELETE already succeeded. On a server error Portal has no
      // refreshed profile, so it keeps the explanation and confirmation.
      if (!showPreferences && refreshed.status >= 500) return;
      if (refreshed.status !== 200) throw new Error("Account unavailable");
      const account: Account = await refreshed.json();
      if (account.uuid !== member.uuid || account.email !== member.email) return location.reload();
      setMember(account);
      if (location.hash !== requestedPage) return;
      if (account.email_suppression.suppressed) throw new Error("Delivery still disabled");
      // Portal keeps the Account Home fragment during this internal transition.
      if (showPreferences) {
        setScreen("account/newsletters");
        setNotice(restoredNotice);
      } else {
        returnFromDelivery(pointerClick);
      }
    } catch {
      if (location.hash !== requestedPage) return;
      // A refused removal can be retried from Manage. A failed refresh
      // after a 204 is a separate outcome, since delivery already changed.
      if (!removed && !showPreferences) {
        returnFromDelivery(pointerClick);
        return setNotice(restoreError);
      }
      setScreen("account");
      setNotice("");
      setError(restoreError);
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
        headers: { "Content-Type": "application/json", "X-Ghostflare-Member": member.uuid },
        body: JSON.stringify({ all: false }),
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

  const action = signup ? "Sign up" : "Sign in";
  const submitLabel = retrySignup ? "Retry" : signup ? action : "Continue";
  const accountScreen =
    resolvedScreen === "account/plans" ||
    resolvedScreen === "account/profile" ||
    (resolvedScreen === "email-suppressed" && member?.email_suppression.suppressed) ||
    resolvedScreen === "account/newsletters" ||
    resolvedScreen === "account/newsletters/disabled" ||
    resolvedScreen === "account/newsletters/help"
      ? resolvedScreen
      : "account";
  const accountHome = signedIn && policy !== "none" && accountScreen === "account";
  // The direct explanation has no header. Manage is a separate screen with a delivery action.
  const disabledHelp =
    signedIn && signinAllowed && accountScreen === "account/newsletters/disabled";
  const showBack = signedIn
    ? policy !== "none" &&
      !disabledHelp &&
      accountScreen !== "account" &&
      !(accountScreen === "account/newsletters/help" && directHelp)
    : signup && freeSignupAllowed && choosingNewsletters && !sent;
  const blockedPaidFree = policy === "paid" && resolvedScreen === "signup/free";
  const codeForm = member === null && signinAllowed && sent?.codeRef ? sent : undefined;
  const dialogError = (codeForm ? "" : error) || accountError;
  function back(pointerClick: boolean) {
    if (accountScreen === "email-suppressed" && notice === restoredNotice) {
      // After a failed read, Back keeps the original confirmation and timer.
      returnFromDelivery(pointerClick);
    } else if (signedIn) {
      accountPage(accountBack.current);
    } else {
      setSignupNewsletters(null);
      setError("");
    }
  }
  return (
    <div className="member-portal">
      {member === undefined || site === undefined || policy === "none" ? null : member ? (
        <button className="member-action" onClick={() => open("account")}>
          Account
        </button>
      ) : policy === "invite" ? (
        <button className="member-action" onClick={() => open("signin")}>
          Sign in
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
        closedby={disabledHelp ? "any" : undefined}
        className={accountHome ? "member-account-home" : undefined}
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
          <button
            className="member-back"
            aria-label="Back"
            onClick={(event) => back(event.detail > 0)}
            disabled={busy}
          >
            <ChevronLeft aria-hidden size={18} strokeWidth={1.4} /> Back
          </button>
        )}
        {!disabledHelp && (
          <button
            // Remount with the new prompt so Tab starts here after Sign up is removed.
            key={signupConfirmation ? "signup-close" : "close"}
            className={
              guestAccount || signupConfirmation
                ? "member-close member-guest-close"
                : "member-close"
            }
            aria-label={
              focusDialog || guestAccount || accountHome || signupConfirmation
                ? "Close popup"
                : "Close"
            }
            onClick={close}
            disabled={busy}
          >
            <X aria-hidden size={24} strokeWidth={1.25} />
          </button>
        )}
        {screen && member && policy === "none" ? (
          <>
            <h2 id="member-title" tabIndex={-1}>
              {busy ? "Signing out…" : "Memberships unavailable"}
            </h2>
            {!busy && (
              <button className="member-secondary" onClick={() => void logout()}>
                Sign out
              </button>
            )}
          </>
        ) : screen && member && site !== undefined ? (
          <MemberAccount
            key={member.uuid}
            member={member}
            screen={accountScreen}
            site={site}
            // The confirmation keeps only Re-enable busy after a failed read.
            // Back, Close and session refresh are available again.
            busy={busy || (accountScreen === "email-suppressed" && notice === restoredNotice)}
            navigate={accountPage}
            update={updateAccount}
            restoreEmail={restoreEmail}
            logout={logout}
          />
        ) : member === undefined || site === undefined ? (
          <h2 id="member-title" tabIndex={-1}>
            {accountError ? "Account unavailable" : "Loading…"}
          </h2>
        ) : site === null ? (
          <>
            <h2 className="member-auth-title" id="member-title" tabIndex={-1}>
              {action}
            </h2>
            <div>
              <p role="alert">
                {signup
                  ? "Email preferences could not be loaded."
                  : "Publication settings could not be loaded."}
              </p>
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
          </>
        ) : !signinAllowed ? (
          <>
            <Mail className="member-invite-icon" aria-hidden size={44} strokeWidth={1.3} />
            <h2 className="member-auth-title" id="member-title" tabIndex={-1}>
              {site.title || action}
            </h2>
            <p className="member-policy-notice" data-testid="members-disabled-notification-text">
              Memberships unavailable, contact the owner for access.
            </p>
          </>
        ) : codeForm ? (
          <SignInCode email={codeForm.email} busy={busy} error={error} verify={verifyCode} />
        ) : signupConfirmation ? (
          <div className="member-signup-confirmation">
            <Mail aria-hidden size={24} />
            <h2 id="member-title">Now check your email!</h2>
            <p>
              To complete signup, click the confirmation link in your inbox. If it doesn't arrive
              within 3 minutes, check your spam folder!
            </p>
            <button className="member-action" onClick={close}>
              Close
            </button>
          </div>
        ) : sent ? (
          <>
            <MailCheck aria-hidden size={40} />
            <h2 id="member-title" tabIndex={-1}>
              Check your email
            </h2>
            <p>
              Open the link we sent to <strong>{sent.email}</strong> to finish signing in.
            </p>
            <button
              onClick={() => {
                setSignupDetails(null);
                setSignupNewsletters(null);
                setSent(undefined);
              }}
            >
              Use another email
            </button>
          </>
        ) : signup && !freeSignupAllowed ? (
          <>
            <Mail className="member-invite-icon" aria-hidden size={44} strokeWidth={1.3} />
            <h2 className="member-auth-title" id="member-title" tabIndex={-1}>
              {site.title || action}
            </h2>
            <p
              className="member-policy-notice"
              data-testid={
                blockedPaidFree
                  ? "paid-members-only-notification-text"
                  : "invite-only-notification-text"
              }
            >
              {blockedPaidFree
                ? "This site only accepts paid members."
                : "This site is invite-only, contact the owner for access."}
            </p>
            <div className="member-switch-row">
              <span>Already a member?</span>
              <button
                type="button"
                className="member-switch-link"
                data-test-button="signin-switch"
                data-testid="signin-switch"
                disabled={busy}
                onClick={() => open("signin")}
              >
                Sign in
              </button>
            </div>
          </>
        ) : signup && signupDetails && signupNewsletters ? (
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
              {signup ? site.title || action : action}
            </h2>
            <form className="member-auth" onSubmit={begin}>
              {signup && site.portal_name && (
                <label>
                  Name
                  {missingName && (
                    <span id="member-name-error" role="alert">
                      Enter your name
                    </span>
                  )}
                  <input
                    type="text"
                    aria-label="Name"
                    aria-invalid={missingName || undefined}
                    aria-describedby={missingName ? "member-name-error" : undefined}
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
                {emailWarning && (
                  <span id="member-email-error" role="alert">
                    {emailWarning}
                  </span>
                )}
                <input
                  type="email"
                  aria-label={signup ? "Email" : undefined}
                  aria-invalid={emailWarning ? true : undefined}
                  aria-describedby={emailWarning ? "member-email-error" : undefined}
                  onInvalid={invalidEmail}
                  autoComplete="email"
                  name="email"
                  placeholder="you@example.com"
                  defaultValue={signupDetails?.email}
                  required
                  readOnly={busy}
                />
              </label>
              <button className="member-action" type="submit" disabled={busy}>
                {busy ? "Sending…" : submitLabel}
              </button>
            </form>
            {signup ? (
              <div className="member-switch-row">
                <span>Already a member?</span>
                <button
                  type="button"
                  className="member-switch-link"
                  data-test-button="signin-switch"
                  data-testid="signin-switch"
                  disabled={busy}
                  onClick={() => open("signin")}
                >
                  Sign in
                </button>
              </div>
            ) : (
              freeSignupAllowed && (
                <div className="member-switch-row">
                  <span>Don&apos;t have an account?</span>
                  <button
                    type="button"
                    className="member-switch-link"
                    data-test-button="signup-switch"
                    disabled={busy}
                    onClick={() => open("signup")}
                  >
                    Sign up
                  </button>
                </div>
              )
            )}
          </>
        )}
        {dialogError && <p role="alert">{dialogError}</p>}
        {accountNotice || (notice === signInNotice && member) || expired || retrySignup ? (
          <div
            className={
              retrySignup
                ? "member-email-notice member-signin-notice error"
                : errorNotice
                  ? "member-email-notice error"
                  : "member-email-notice"
            }
            data-testid={errorNotice ? "popup-notification-error" : "popup-notification-success"}
          >
            <span
              role={errorNotice ? "alert" : "status"}
              className={notice === restoredNotice ? "member-restored" : undefined}
            >
              {notice === signInNotice && (
                <>
                  <strong>
                    Welcome back{member?.name ? ", " + member.name.split(" ")[0] : ""}!
                  </strong>
                  <br />
                </>
              )}
              {notice}
              {expired && (
                <>
                  <br />
                  <a href="/#/portal/signin">Click here to retry</a>
                </>
              )}
            </span>
            <button type="button" aria-label="Close notification" onClick={() => setNotice("")}>
              {!retrySignup && <X aria-hidden size={16} strokeWidth={1.5} />}
            </button>
          </div>
        ) : (
          notice &&
          notice !== signupError &&
          notice !== signInNotice &&
          notice !== expiredSignIn && (
            <p role="status" data-testid="popup-notification-success">
              {notice}
            </p>
          )
        )}
      </dialog>
    </div>
  );
}

function SignInCode({
  email,
  busy,
  error,
  verify,
}: {
  email: string;
  busy: boolean;
  error: string;
  verify: (code: string) => Promise<void>;
}) {
  const [code, setCode] = useState("");
  return (
    <form
      className="member-code"
      onSubmit={(event) => {
        event.preventDefault();
        void verify(code);
      }}
    >
      <Mail aria-hidden size={24} strokeWidth={1.5} />
      <h2 id="member-title">Now check your email!</h2>
      <p>
        If you have an account, an email has been sent to {email}. Click the link inside or enter
        your code below.
      </p>
      <input
        aria-label="Code"
        aria-invalid={!!error}
        aria-describedby={error ? "member-code-error" : undefined}
        name="otc"
        type="text"
        placeholder="––––––"
        inputMode="numeric"
        maxLength={6}
        pattern="[0-9]*"
        autoComplete="one-time-code"
        value={code}
        readOnly={busy}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, "");
          setCode(digits);
          if (digits.length === 6) void verify(digits);
        }}
      />
      {error && (
        <div id="member-code-error" role="alert">
          {error}
        </div>
      )}
      <button type="submit" className="member-action" disabled={busy}>
        {busy ? "Verifying..." : "Continue"}
      </button>
    </form>
  );
}
