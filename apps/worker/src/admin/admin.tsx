import { useQuery } from "@tanstack/react-query";
import { LogOut, Newspaper } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AdminError, adminRequest, getAdmin } from "./api";
import { SignIn, Verify } from "./sign-in";
import { Editor, Posts } from "./editor";
import { ThemePanel } from "../themes/panel";

interface Owner {
  id: string;
  name: string;
  email: string;
}

async function loadSession() {
  const { setup } = await getAdmin<{ setup: [{ status: boolean }] }>("authentication/setup/");
  if (!setup[0].status) return { setup: true };
  const { site } = await getAdmin<{ site: { title: string } }>("site/");
  try {
    const { users } = await getAdmin<{ users: [Owner] }>("users/me/");
    return { owner: users[0], site };
  } catch (error) {
    if (error instanceof AdminError && error.status === 403) return { site };
    throw error;
  }
}

function currentPath() {
  return location.hash.slice(1) || "/";
}

export function Admin() {
  const [path, setPath] = useState(currentPath);
  const beforeLeave = useRef<(() => Promise<unknown>) | null>(null);
  const [destination, setDestination] = useState("/posts/");
  const [failedLogout, setFailedLogout] = useState(false);
  const screen = path.split("?")[0].replace(/\/$/, "");
  const post = /^\/editor\/post(?:\/([a-z0-9_-]+))?$/i.exec(screen);
  const { data, isError, refetch } = useQuery({
    queryKey: ["session"],
    queryFn: loadSession,
    // A failed background check would unmount the editor and discard local
    // edits. Initial entry and every API action still require a staff session.
    refetchOnWindowFocus: !post,
    refetchOnReconnect: !post,
  });

  useEffect(() => {
    const navigate = async (event: HashChangeEvent) => {
      const next = currentPath();
      try {
        await beforeLeave.current?.();
      } catch {
        if (currentPath() !== next) return;
        if (!window.confirm("Saving failed. Leave the editor and discard your unsaved changes?")) {
          history.replaceState(history.state, "", event.oldURL);
          return;
        }
      }
      if (currentPath() === next) setPath(next);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    if (screen === "/signout") {
      void adminRequest("session/", "DELETE")
        .then(() => location.replace("/ghost/#/signin"))
        .then(() => location.reload())
        .catch(() => setFailedLogout(true));
    }
  }, [screen]);

  useEffect(() => {
    if (!data || screen === "/signout") return;
    if (data.setup) {
      if (screen !== "/setup") location.replace("#/setup");
    } else if (!data.owner && !["/signin", "/signin/verify"].includes(screen)) {
      if (screen.startsWith("/posts") || screen.startsWith("/editor/")) setDestination(path);
      location.replace("#/signin");
    }
  }, [data, path, screen]);

  async function signedIn(created: boolean) {
    const result = await refetch();
    if (!result.data?.owner) throw new Error("Unable to load the staff session.");
    location.replace(created ? "#/setup/onboarding" : "#" + destination);
  }

  if (isError || failedLogout)
    return (
      <main role="alert" className="p-8">
        Admin could not complete this request.{" "}
        <button className="underline" onClick={() => location.reload()}>
          Retry
        </button>
      </main>
    );
  if (!data || screen === "/signout") return null;
  if (!data.owner) {
    if (screen === "/signin/verify") return <Verify signedIn={signedIn} />;
    return <SignIn setup={!!data.setup} title={data.site?.title} signedIn={signedIn} />;
  }

  if (post) return <Editor postId={post[1]} beforeLeave={beforeLeave} />;
  return (
    <div className="flex min-h-screen">
      <aside className="flex flex-col gap-8 w-64 bg-[#f9fafb] p-5">
        <strong className="truncate text-lg">{data.site?.title}</strong>
        <a
          className="flex items-center gap-3 bg-black/5 rounded-md p-2 font-medium"
          href="#/posts/"
        >
          <Newspaper size={17} /> Posts
        </a>
        <a className="px-2 font-medium" href="#/settings/design/change-theme">
          Change theme
        </a>
        <div className="mt-auto">
          <div className="font-semibold truncate">{data.owner.name}</div>
          <a
            href="#/signout"
            className="flex gap-2 items-center text-sm text-gray-600 mt-2 hover:text-black"
          >
            <LogOut size={15} />
            Sign out
          </a>
        </div>
      </aside>
      {screen === "/settings/design/change-theme" ? <ThemePanel /> : <Posts />}
    </div>
  );
}
