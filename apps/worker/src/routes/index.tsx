import { createFileRoute } from "@tanstack/react-router";
import { MemberPortal } from "../members/portal";

export const Route = createFileRoute("/")({
  component: SmokePage,
});

function SmokePage() {
  return (
    <main>
      <h1>Ghostflare Worker is running</h1>
      <MemberPortal />
    </main>
  );
}
