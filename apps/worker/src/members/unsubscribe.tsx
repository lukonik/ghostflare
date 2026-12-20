import { useEffect, useRef, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { EmailPreferences, type Account, type AccountUpdate, type PortalSite } from "./account";

type LinkAccount = Omit<Account, "newsletters"> & {
  newsletters: { id: string; uuid: string; name: string; description: string | null }[];
};
type LinkState = { site: PortalSite; member: LinkAccount };

async function preferences(
  endpoint: string,
  signal: AbortSignal | undefined,
  changes?: AccountUpdate,
): Promise<LinkAccount> {
  const response = await fetch(endpoint, {
    method: changes ? "PUT" : "GET",
    signal,
    headers: { "Content-Type": "application/json" },
    body: changes ? JSON.stringify(changes) : undefined,
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("Email preferences unavailable");
  return response.json();
}

export function Unsubscribe({ link }: { link: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<LinkState>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams(link);
  const uuid = params.get("uuid") ?? "";
  const newsletter = params.get("newsletter");
  const comments = !!params.get("comments");
  const endpoint =
    "/members/api/member/newsletters/?" +
    new URLSearchParams({ uuid, key: params.get("key") ?? "" });

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const [current, directory] = await Promise.all([
        fetch("/members/api/member/", { cache: "no-store", signal }),
        fetch("/members/portal/newsletters/", { cache: "no-store", signal }),
      ]);
      if (!current.ok || !directory.ok) throw new Error();
      if (current.status !== 204 && (await current.json()).uuid !== uuid) {
        setError(
          "This unsubscribe link belongs to a different email address than the one you are signed in with.",
        );
        return;
      }
      const site: PortalSite = await directory.json();
      let member = await preferences(endpoint, signal);
      // The GET redirect alone is inert. Portal applies a category-specific
      // opt-out only after checking both the viewer and signed link.
      if (newsletter) {
        const remaining = member.newsletters.filter((item) => item.uuid !== newsletter);
        if (remaining.length !== member.newsletters.length) {
          member = await preferences(endpoint, signal, {
            newsletters: remaining.map(({ id }) => ({ id })),
          });
          setMessage("Email preferences updated.");
        }
      } else if (comments) {
        member = await preferences(endpoint, signal, { enable_comment_notifications: false });
        setMessage("Comment preferences updated.");
      }
      if (!signal.aborted) setData({ member, site });
    }
    void load().catch(() => {
      if (!signal.aborted)
        setError(
          "We couldn't unsubscribe you as the email address was not found. Please contact the site owner.",
        );
    });
    return () => controller.abort();
  }, [uuid, endpoint, newsletter, comments]);

  async function update(fields: AccountUpdate, notice: string) {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const changes =
        fields.newsletters?.length === 0 && fields.enable_comment_notifications === false
          ? { ...fields, enable_updates_and_announcements: false }
          : fields;
      const member = await preferences(endpoint, undefined, changes);
      setData({ ...data, member });
      setMessage(notice);
    } catch {
      setError("Failed to update newsletter settings");
    } finally {
      setBusy(false);
    }
  }
  function close() {
    location.replace("/");
  }
  return (
    <div className="member-portal">
      <dialog
        ref={dialog}
        aria-labelledby="member-title"
        style={{ "--member-accent": data?.site.accent_color } as CSSProperties}
        onCancel={(event) => {
          event.preventDefault();
          if (!busy) close();
        }}
      >
        <button className="member-close" aria-label="Close" onClick={close} disabled={busy}>
          <X aria-hidden size={24} strokeWidth={1.25} />
        </button>
        <h2 id="member-title">{!data && error ? "That didn't go to plan" : "Email preferences"}</h2>
        {data ? (
          <EmailPreferences member={data.member} site={data.site} busy={busy} update={update} />
        ) : (
          !error && <p role="status">Loading…</p>
        )}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </dialog>
    </div>
  );
}
