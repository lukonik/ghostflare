import { createFileRoute } from "@tanstack/react-router";
import { MemberPortal } from "../members/portal";
import { Unsubscribe } from "../members/unsubscribe";
import { useEffect, useState } from "react";
import "@fontsource-variable/inter/wght.css";

export const Route = createFileRoute("/members/portal/")({
  component: Account,
});

function Account() {
  const [link, setLink] = useState<string | null>();
  useEffect(() => {
    const prefix = "#/portal/unsubscribe?";
    if (!location.hash.startsWith(prefix)) return setLink(null);
    setLink(location.hash.slice(prefix.length));
    history.replaceState(history.state, "", location.pathname);
  }, []);
  return (
    <main>
      <a href="/">Return to site</a>
      {link === null ? <MemberPortal /> : link !== undefined && <Unsubscribe link={link} />}
    </main>
  );
}
