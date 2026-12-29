import { CircleUserRound, Send, X } from "lucide-react";
import type { FormEvent } from "react";

export const newsletterNotice = "Email preferences updated.";
export const commentNotice = "Comment preferences updated.";
export const unsubscribeNotice = "Unsubscribed from all emails.";
export const profileNotice = "Account details updated successfully";

export type AccountScreen =
  | "account"
  | "account/plans"
  | "account/profile"
  | "email-suppressed"
  | "account/newsletters"
  | "account/newsletters/disabled"
  | "account/newsletters/help";

export type Newsletter = {
  id: string;
  name: string;
  description: string | null;
  subscribe_on_signup?: boolean;
};

export type PortalSite = {
  title: string;
  comments_enabled: string;
  members_signup_access: "all" | "paid" | "invite" | "none";
  portal_name: boolean;
  accent_color?: string;
  support_email_address: string;
  default_email_address?: string;
  newsletters: Newsletter[];
};

export type Account = {
  subscriptions: {
    id: string;
    status: string;
    tier?: { name: string };
    price: { amount: number | null; currency: string; interval: string };
    cancel_at_period_end: boolean;
    current_period_end: string | null;
  }[];
  uuid: string;
  status: "free" | "comped" | "paid";
  email: string;
  email_suppression: { suppressed: boolean };
  name: string | null;
  newsletters: Newsletter[];
  enable_comment_notifications: boolean;
};

export type AccountUpdate = {
  name?: string;
  newsletters?: { id: string }[];
  enable_comment_notifications?: boolean;
  enable_updates_and_announcements?: boolean;
};

type MemberAccountProps = {
  member: Account;
  screen: AccountScreen;
  site: PortalSite | null | undefined;
  busy: boolean;
  navigate: (screen: AccountScreen) => void;
  update: (fields: AccountUpdate, message: string, newEmail?: string) => void;
  restoreEmail: (showPreferences: boolean, pointerClick: boolean) => void;
  logout: () => void;
};

function DeliveryWarning() {
  return (
    <span className="member-delivery-warning" aria-hidden>
      <Send strokeWidth={1.7} />
      <X strokeWidth={4} />
    </span>
  );
}

function PortalCredit() {
  return (
    <a className="member-credit" href="https://ghost.org" target="_blank" rel="noopener noreferrer">
      Powered by Ghost
    </a>
  );
}

function DisabledEmailHelp({ supportAddress }: { supportAddress: string }) {
  return (
    <>
      <div className="member-help member-disabled-help">
        <h2 id="member-title" tabIndex={-1}>
          Why has my email been disabled?
        </h2>
        <p>
          Newsletters can be disabled on your account for two reasons: A previous email was marked
          as spam, or attempting to send an email resulted in a permanent failure (bounce).
        </p>
        <h3>Spam complaints</h3>
        <p>
          If a newsletter is flagged as spam, emails are automatically disabled for that address to
          make sure you no longer receive any unwanted messages.
        </p>
        <p>
          If the spam complaint was accidental, or you would like to begin receiving emails again,
          you can resubscribe to emails by clicking the button on the previous screen.
        </p>
        <p>
          Once resubscribed, if you still don't see emails in your inbox, check your spam folder.
          Some inbox providers keep a record of previous spam complaints and will continue to flag
          emails. If this happens, mark the latest newsletter as 'Not spam' to move it back to your
          primary inbox.
        </p>
        <h3>Permanent failure (bounce)</h3>
        <p>
          When an inbox fails to accept an email it is commonly called a bounce. In many cases, this
          can be temporary. However, in some cases, a bounced email can be returned as a permanent
          failure when an email address is invalid or non-existent.
        </p>
        <p>
          In the event a permanent failure is received when attempting to send a newsletter, emails
          will be disabled on the account.
        </p>
        <p>
          If you would like to start receiving emails again, the best next steps are to check your
          email address on file for any issues and then click resubscribe on the previous screen.
        </p>
        <p>
          <a href={`mailto:${supportAddress}`}>Need more help? Contact support</a>
        </p>
      </div>
      <PortalCredit />
    </>
  );
}

export function MemberAccount({
  member,
  screen,
  site,
  busy,
  navigate,
  update,
  restoreEmail,
  logout,
}: MemberAccountProps) {
  const subscribed = member.newsletters.length > 0;
  // Portal shows the first live subscription. Ended subscriptions remain
  // available to Admin, including when a later grant uses the same tier.
  const subscription = member.subscriptions.find((sub) =>
    ["active", "trialing", "past_due", "unpaid"].includes(sub.status),
  );
  const commentsEnabled = !!site?.comments_enabled && site.comments_enabled !== "off";
  const newsletters = site?.newsletters ?? [];
  const suppressed = member.email_suppression.suppressed;
  const hasPreferences = newsletters.length > 1 || commentsEnabled;
  const fallback = `noreply@${location.hostname}`;
  const supportAddress = site?.support_email_address || fallback;
  const sender = site?.default_email_address || fallback;
  const canChangeEmail = member.status === "free" && member.subscriptions.length === 0;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    const email = String(form.get("email")).trim();
    const newEmail = canChangeEmail && email !== member.email ? email : undefined;
    update({ name }, profileNotice, newEmail);
  }

  if (screen === "account/plans") {
    // Portal's NoPlansAvailableMessage. A complimentary tier grants
    // access but is not itself a purchasable Stripe plan.
    return (
      <>
        <h2 id="member-title" tabIndex={-1}>
          Choose a plan
        </h2>
        <p data-testid="no-plans-available-notification-text">
          Sorry, no paid plans are available.
        </p>
        <PortalCredit />
      </>
    );
  }

  if (screen === "account/profile") {
    return (
      <>
        <h2 id="member-title" tabIndex={-1}>
          Account settings
        </h2>
        <form onSubmit={save} className="member-profile">
          <label>
            Name
            <input
              name="name"
              autoComplete="name"
              defaultValue={member.name ?? ""}
              placeholder="Jamie Larson"
              maxLength={191}
              readOnly={busy}
            />
          </label>
          <label>
            Email
            <input
              key={member.email}
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={member.email}
              placeholder="jamie@example.com"
              required
              readOnly={!canChangeEmail || busy}
            />
          </label>
          <button className="member-action" type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </form>
      </>
    );
  }

  if (screen === "account/newsletters/disabled") {
    return <DisabledEmailHelp supportAddress={supportAddress} />;
  }

  if (screen === "account/newsletters/help") {
    return (
      <div className="member-help">
        <h2 id="member-title" tabIndex={-1}>
          Help! I'm not receiving emails
        </h2>
        <p>
          If you're not receiving the email newsletter you've subscribed to, here are a few things
          to check.
        </p>
        <h3>Verify your email address is correct</h3>
        <p>
          The email address we have for you is <strong>{member.email}</strong>
          {canChangeEmail
            ? " — if that's not correct, you can update it in your "
            : ". You can check it in your "}
          <button type="button" onClick={() => navigate("account/profile")} disabled={busy}>
            account settings area
          </button>
          .
        </p>
        <h3>Check spam &amp; promotions folders</h3>
        <p>
          Make sure emails aren't accidentally ending up in the Spam or Promotions folders of your
          inbox. If they are, click on "Mark as not spam" and/or "Move to inbox".
        </p>
        <h3>Create a new contact</h3>
        <p>
          In your email client add <strong>{sender}</strong> to your contacts list. This signals to
          your mail provider that emails sent from this address should be trusted.
        </p>
        <h3>Check with your mail provider</h3>
        <p>
          If you have a corporate or government email account, reach out to your IT department and
          ask them to allow emails to be received from <strong>{sender}</strong>
        </p>
        <h3>Get in touch for help</h3>
        <p>
          If you've completed all these checks and you're still not receiving emails, you can reach
          out to get support by contacting <a href={`mailto:${supportAddress}`}>{supportAddress}</a>
          .
        </p>
      </div>
    );
  }

  if (screen === "email-suppressed") {
    return (
      <div className="member-disabled-email">
        <DeliveryWarning />
        <h2 id="member-title" tabIndex={-1}>
          Emails disabled
        </h2>
        <p>
          You're not receiving emails because you either marked a recent message as spam, or because
          messages could not be delivered to your provided email address.
        </p>
        <button
          type="button"
          className="member-action"
          disabled={busy || !site}
          aria-label={busy ? "Re-enabling emails" : undefined}
          onClick={(event) => restoreEmail(hasPreferences, event.detail > 0)}
        >
          {busy ? (
            <svg
              aria-hidden
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <circle cx="12" cy="12" r="10" opacity=".2" />
              <path d="M12 2a10 10 0 0 1 5 1.34">
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from="0 12 12"
                  to="360 12 12"
                  dur=".5s"
                  repeatCount="indefinite"
                />
              </path>
            </svg>
          ) : (
            "Re-enable emails"
          )}
        </button>
      </div>
    );
  }

  if (screen === "account/newsletters") {
    return (
      <>
        <h2 id="member-title" tabIndex={-1}>
          Email preferences
        </h2>
        {site ? (
          <EmailPreferences
            member={member}
            site={site}
            busy={busy}
            update={update}
            openHelp={() => navigate("account/newsletters/help")}
          />
        ) : (
          <DirectoryStatus site={site} />
        )}
      </>
    );
  }

  return (
    <>
      <CircleUserRound className="member-avatar" aria-hidden size={56} strokeWidth={0.85} />
      <h2 id="member-title" tabIndex={-1}>
        Your account
      </h2>
      {subscription?.cancel_at_period_end && subscription.current_period_end && (
        <p className="member-expiry">
          Your subscription has been canceled and will expire on{" "}
          <strong>
            {new Date(subscription.current_period_end).toLocaleDateString("en-GB", {
              dateStyle: "medium",
            })}
          </strong>
          .
        </p>
      )}
      <div className="member-list">
        <button
          className="member-row"
          data-test-button="edit-profile"
          aria-label="Edit account"
          aria-describedby="member-email"
          onClick={() => navigate("account/profile")}
          disabled={busy}
        >
          <span>
            <span className="member-row-label">{member.name || "Account"}</span>
            <span className="member-row-description" id="member-email">
              {member.email}
            </span>
          </span>
          <span className="member-row-action" aria-hidden>
            Edit
          </span>
        </button>
        {subscription && (
          <div className="member-row">
            <span>
              <span className="member-row-label">
                {subscription.tier?.name || "Plan"}
                {subscription.cancel_at_period_end && (
                  <span className="member-canceled">Canceled</span>
                )}
              </span>
              <span className="member-row-description">
                {subscription.price.amount === null
                  ? "Variable price"
                  : subscription.price.amount > 0
                    ? new Intl.NumberFormat("en", {
                        style: "currency",
                        currency: subscription.price.currency,
                      }).format(subscription.price.amount / 100) +
                      "/" +
                      subscription.price.interval
                    : "Complimentary"}
              </span>
            </span>
          </div>
        )}
        {(suppressed || hasPreferences) && (
          <button
            className="member-row"
            data-test-button="manage-newsletters"
            aria-label="Manage email preferences"
            aria-describedby={suppressed ? "member-email-warning" : undefined}
            onClick={() => navigate(suppressed ? "email-suppressed" : "account/newsletters")}
            disabled={busy}
          >
            <span>
              <span className="member-row-label">Emails</span>
              {suppressed ? (
                <span className="member-delivery-description" id="member-email-warning">
                  <DeliveryWarning />
                  <span>
                    You're <span className="member-desktop-word">currently </span>not receiving
                    emails
                  </span>
                </span>
              ) : (
                <span className="member-row-description">Update your preferences</span>
              )}
            </span>
            <span className="member-row-action" aria-hidden>
              Manage
            </span>
          </button>
        )}
        {newsletters.length === 1 && !commentsEnabled && (
          <div className="member-row member-newsletter">
            <button
              type="button"
              aria-pressed={subscribed}
              data-testid="default-newsletter-toggle"
              aria-disabled={busy}
              onClick={() => {
                // Native disabled drops keyboard focus while the selection saves.
                if (!busy) update({ newsletters: subscribed ? [] : newsletters }, "");
              }}
            >
              <span className="member-row-label">Email newsletter</span>
              <span className="member-row-description">
                {subscribed ? "Subscribed" : "Unsubscribed"}
              </span>
              <span className="member-toggle" aria-hidden />
            </button>
            {/* Portal offers help whenever the subscriber has suppression data,
                even when delivery is working. Only the warning uses suppressed. */}
            {subscribed && member.email_suppression && (
              <button
                type="button"
                className="member-newsletter-help"
                disabled={busy}
                onClick={() => navigate("account/newsletters/help")}
              >
                Not receiving emails?
              </button>
            )}
          </div>
        )}
      </div>
      {!site && <DirectoryStatus site={site} />}
      <footer className="member-footer">
        <button
          className="member-secondary"
          data-test-button="footer-signout"
          disabled={busy}
          onClick={logout}
        >
          Sign out
        </button>
        <a
          className="member-secondary member-support"
          data-test-link="footer-support"
          href={`mailto:${supportAddress}`}
        >
          Contact support
        </a>
      </footer>
    </>
  );
}

export function EmailPreferences({
  member,
  site,
  busy,
  update,
  openHelp,
}: {
  member: Pick<Account, "newsletters" | "enable_comment_notifications">;
  site: PortalSite;
  busy: boolean;
  update: MemberAccountProps["update"];
  openHelp?: () => void;
}) {
  const commentsEnabled = !!site.comments_enabled && site.comments_enabled !== "off";
  const commentSubscription = commentsEnabled && member.enable_comment_notifications;
  const hasSubscription = member.newsletters.length > 0 || commentSubscription;

  function toggleNewsletter(newsletter: Newsletter, subscribed: boolean) {
    const selection = subscribed
      ? member.newsletters.filter(({ id }) => id !== newsletter.id)
      : [...member.newsletters, newsletter];
    update({ newsletters: selection.map(({ id }) => ({ id })) }, newsletterNotice);
  }

  return (
    <>
      <div className="member-list">
        {site.newsletters.map((newsletter) => {
          const subscribed = member.newsletters.some(({ id }) => id === newsletter.id);
          return (
            <PreferenceButton
              key={newsletter.id}
              label={newsletter.name}
              description={newsletter.description}
              testId="newsletter-toggle"
              checked={subscribed}
              busy={busy}
              onClick={() => toggleNewsletter(newsletter, subscribed)}
            />
          );
        })}
        {commentsEnabled && (
          <PreferenceButton
            label="Comments"
            description="Get notified when someone replies to your comment"
            testId="comment-toggle"
            checked={commentSubscription}
            busy={busy}
            onClick={() =>
              update({ enable_comment_notifications: !commentSubscription }, commentNotice)
            }
          />
        )}
        {openHelp && hasSubscription && (
          <div className="member-list-help">
            <span>Not receiving emails?</span>
            <button type="button" disabled={busy} onClick={openHelp}>
              Get help <span aria-hidden>→</span>
            </button>
          </div>
        )}
      </div>
      <button
        className="member-secondary member-unsubscribe"
        data-test-button="unsubscribe-from-all-emails"
        disabled={busy || !hasSubscription}
        onClick={() =>
          update(
            {
              newsletters: [],
              ...(commentsEnabled ? { enable_comment_notifications: false } : {}),
            },
            unsubscribeNotice,
          )
        }
      >
        Unsubscribe from all emails
      </button>
    </>
  );
}

function DirectoryStatus({ site }: { site: null | undefined }) {
  return site === null ? (
    <p role="alert">Email preferences could not be loaded. Please refresh the page.</p>
  ) : (
    <p role="status">Loading email preferences…</p>
  );
}

export function PreferenceButton({
  label,
  description,
  testId,
  checked,
  busy,
  onClick,
}: {
  label: string;
  description: string | null;
  testId: string;
  checked: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="member-row member-preference"
      aria-pressed={checked}
      disabled={busy}
      data-testid={testId}
      onClick={onClick}
    >
      <span>
        <span className="member-row-label">{label}</span>
        {description && <span className="member-row-description">{description}</span>}
      </span>
      <span className="member-toggle" aria-hidden />
    </button>
  );
}
