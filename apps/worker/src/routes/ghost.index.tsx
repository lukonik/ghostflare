import { createFileRoute } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Admin } from "../admin/admin";
import styles from "../admin/admin.css?url";

export const Route = createFileRoute("/ghost/")({
  ssr: false,
  head: () => ({ links: [{ rel: "stylesheet", href: styles }] }),
  component: AdminRoute,
});

function AdminRoute() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Admin />
    </QueryClientProvider>
  );
}
