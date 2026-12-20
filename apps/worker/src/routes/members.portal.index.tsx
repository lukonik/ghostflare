import { createFileRoute } from "@tanstack/react-router";
import { MemberPortal } from "../members/portal";
import "@fontsource-variable/inter/wght.css";

export const Route = createFileRoute("/members/portal/")({
  component: Account,
});

function Account() {
  return (
    <main>
      <a href="/">Return to site</a>
      <MemberPortal />
    </main>
  );
}
