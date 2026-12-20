import start from "@tanstack/react-start/server-entry";
import { handleStaff, type StaffEnv } from "./auth";

export default {
  async fetch(request: Request, env: StaffEnv) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/ghost/api/admin/")) {
      if (!env.BETTER_AUTH_SECRET || !env.ADMIN_ORIGIN) {
        return new Response("Admin is not configured", { status: 503 });
      }
      const response = await handleStaff(request, env);
      if (!response) return new Response(null, { status: 404 });
      return response;
    }
    return start.fetch(request);
  },
};
