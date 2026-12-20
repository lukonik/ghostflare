import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: SmokePage,
});

function SmokePage() {
  return (
    <main>
      <h1>Ghostflare Worker is running</h1>
    </main>
  );
}
