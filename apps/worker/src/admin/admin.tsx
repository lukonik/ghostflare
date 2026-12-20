import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { File, LogOut, Menu, Newspaper, Settings, Tags, UsersRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminError, adminRequest, getAdmin } from "./api";
import { SignIn, Verify } from "./sign-in";
import { Editor, Posts } from "./editor";
import { ThemePanel } from "../themes/panel";
import { SourceDesign } from "../themes/design";
import { Signup } from "./signup";
import { isOwnStaffProfile, StaffPanel, staffProfilePath, staffProfileSlug } from "./staff";
import { staffAccess, type StaffUser } from "./staff-access";
import { PublicationSettings } from "./publication-settings";
import { TagScreen } from "./tags";

async function loadSession() {
  const { setup } = await getAdmin<{ setup: [{ status: boolean }] }>("authentication/setup/");
  if (!setup[0].status) return { setup: true };
  const { site } = await getAdmin<{ site: { title: string; url?: string } }>("site/");
  try {
    const { users } = await getAdmin<{ users: [StaffUser] }>("users/me/?include=roles");
    return { staff: users[0], site };
  } catch (error) {
    if (error instanceof AdminError && [401, 403].includes(error.status)) return { site };
    throw error;
  }
}

function currentPath() {
  return location.hash.slice(1) || "/";
}

export function Admin() {
  const [path, setPath] = useState(currentPath);
  const beforeLeave = useRef<(() => Promise<unknown>) | null>(null);
  const beforeSettingsLeave = useRef<((next: string) => boolean) | null>(null);
  const [destination, setDestination] = useState("/posts/");
  const [failedLogout, setFailedLogout] = useState(false);
  const [signinError, setSigninError] = useState("");
  const [pagesMenuOpen, setPagesMenuOpen] = useState(false);
  const pagesMenuButton = useRef<HTMLButtonElement>(null);
  const screen = path.split("?")[0].replace(/\/$/, "");
  const editor = /^\/editor\/(post|page)(?:\/([a-z0-9_-]+))?$/i.exec(screen);
  const pagesScreen = screen === "/pages";
  const tagsScreen = screen === "/tags" || screen.startsWith("/tags/");
  const postsTag = screen === "/posts" ? new URLSearchParams(path.split("?")[1]).get("tag") : null;
  const signup = /^\/signup(?:\/(.*))?$/.exec(screen);
  const signupScreen = Boolean(signup);
  const staffScreen = screen === "/settings/staff" || screen.startsWith("/settings/staff/");
  const staffProfileScreen = Boolean(staffProfileSlug(screen));
  const myProfile = screen === "/my-profile";
  const designScreen = screen === "/settings/design/edit";
  const themeScreen = screen === "/settings/design/change-theme" || designScreen;
  const publicationScreen = /^\/settings(?:\/general|\/navigation(?:\/edit)?)?$/.test(screen);
  const { data, isError, refetch } = useQuery({
    queryKey: ["session"],
    queryFn: loadSession,
    // A failed background check could unmount an editing screen and discard
    // local edits. Initial entry and every write still check the staff session.
    refetchOnWindowFocus:
      !editor && !publicationScreen && !designScreen && !tagsScreen && !staffProfileScreen,
    refetchOnReconnect:
      !editor && !publicationScreen && !designScreen && !tagsScreen && !staffProfileScreen,
  });

  useEffect(() => {
    const navigate = async (event: HashChangeEvent) => {
      const next = currentPath();
      if (beforeSettingsLeave.current && !beforeSettingsLeave.current(next)) {
        history.replaceState(history.state, "", event.oldURL);
        return;
      }
      try {
        await beforeLeave.current?.();
      } catch {
        if (currentPath() !== next) return;
        if (!window.confirm("Saving failed. Leave the editor and discard your unsaved changes?")) {
          history.replaceState(history.state, "", event.oldURL);
          return;
        }
      }
      const previous = new URL(event.oldURL).hash.slice(1).split("?")[0];
      const previousSlug = staffProfileSlug(previous);
      const sameProfile = previousSlug && previousSlug === staffProfileSlug(next.split("?")[0]);
      if (
        !sameProfile &&
        (next.startsWith("/editor/") || /^\/(?:settings|tags)(?:[/?]|$)/.test(next))
      )
        await refetch();
      if (currentPath() === next) {
        setPagesMenuOpen(false);
        setPath(next);
      }
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [refetch]);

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
    if (myProfile && data.staff) {
      location.replace("#" + staffProfilePath(data.staff.slug || data.staff.id));
      return;
    }
    if (data.setup) {
      if (screen !== "/setup") location.replace("#/setup");
    } else if (!data.staff && !signupScreen && !["/signin", "/signin/verify"].includes(screen)) {
      if (
        screen.startsWith("/posts") ||
        pagesScreen ||
        tagsScreen ||
        screen.startsWith("/editor/") ||
        staffScreen ||
        myProfile ||
        themeScreen ||
        publicationScreen
      )
        setDestination(path);
      location.replace("#/signin");
    }
  }, [
    data,
    path,
    screen,
    signupScreen,
    staffScreen,
    myProfile,
    themeScreen,
    publicationScreen,
    pagesScreen,
    tagsScreen,
  ]);

  async function signedIn(created: boolean) {
    const result = await refetch();
    if (!result.data?.staff) throw new Error("Unable to load the staff session.");
    location.replace(created ? "#/setup/onboarding" : "#" + destination);
  }

  const returnToSignin = useCallback((message: string) => {
    setSigninError(message);
    location.replace("#/signin");
  }, []);

  if ((!data && isError) || failedLogout)
    return (
      <main role="alert" className="p-8">
        Admin could not complete this request.{" "}
        <button className="underline" onClick={() => location.reload()}>
          Retry
        </button>
      </main>
    );
  if (!data || screen === "/signout") return null;
  if (signup && !data.setup)
    return <Signup token={signup[1] ?? ""} signedIn={signedIn} returnToSignin={returnToSignin} />;
  if (!data.staff) {
    if (screen === "/signin/verify") return <Verify signedIn={signedIn} />;
    return (
      <SignIn
        setup={!!data.setup}
        title={data.site?.title}
        signedIn={signedIn}
        initialError={signinError}
      />
    );
  }

  const staff = data.staff;
  const access = staffAccess(staff);
  const ownStaffProfile = staffScreen && isOwnStaffProfile(staff, screen);
  const type = editor?.[1].toLowerCase() === "page" || pagesScreen ? "page" : "post";
  if (ownStaffProfile && !access.staffSettings) {
    return (
      <StaffPanel
        key={staff.id}
        staff={staff}
        path={path}
        baseUrl={data.site?.url ?? location.origin}
        beforeLeave={beforeSettingsLeave}
      />
    );
  }
  if (editor)
    return (
      <Editor
        key={staff.id + ":" + type}
        staff={staff}
        type={type}
        postId={editor[2]}
        beforeLeave={beforeLeave}
      />
    );
  if (designScreen && access.administrator)
    return <SourceDesign key={staff.id} staffId={staff.id} beforeLeave={beforeSettingsLeave} />;
  const compactNavigation = pagesScreen || (tagsScreen && access.staffSettings);
  const navigationToggle = compactNavigation && (
    <Button
      ref={pagesMenuButton}
      type="button"
      aria-label="Admin navigation"
      aria-expanded={pagesMenuOpen}
      aria-controls="admin-navigation"
      onClick={() => setPagesMenuOpen((open) => !open)}
      className="rounded p-1.5 hover:bg-gray-100 sm:hidden"
    >
      <Menu size={17} aria-hidden />
    </Button>
  );
  return (
    <div
      className="relative flex min-h-screen flex-col sm:flex-row"
      onKeyDown={(event) => {
        if (event.key === "Escape" && pagesMenuOpen) {
          setPagesMenuOpen(false);
          pagesMenuButton.current?.focus();
        }
      }}
    >
      <aside
        id={compactNavigation ? "admin-navigation" : undefined}
        className={
          compactNavigation
            ? `${pagesMenuOpen ? "flex" : "hidden"} absolute inset-x-3 top-16 z-20 flex-col gap-4 rounded-xl border border-[#e5e7eb] bg-[#f9fafb] p-5 shadow-lg sm:static sm:flex sm:w-64 sm:rounded-none sm:border-0 sm:shadow-none lg:m-2 lg:w-[300px] lg:rounded-xl lg:border`
            : publicationScreen
              ? "flex shrink-0 flex-col gap-4 bg-[#f9fafb] p-5 sm:w-64 lg:m-2 lg:w-[300px] lg:rounded-xl lg:border lg:border-[#e5e7eb]"
              : "flex shrink-0 flex-col gap-4 bg-[#f9fafb] p-5 sm:w-64"
        }
      >
        <strong className="truncate text-lg">{data.site?.title}</strong>
        <a
          className="flex items-center gap-3 rounded-md p-2 font-medium aria-[current=page]:bg-black/5"
          href="#/posts/"
          aria-current={
            !pagesScreen && !tagsScreen && !staffScreen && !themeScreen && !publicationScreen
              ? "page"
              : undefined
          }
        >
          <Newspaper size={17} aria-hidden /> Posts
        </a>
        {!access.contributor && (
          <a
            className="flex items-center gap-3 rounded-md p-2 font-medium aria-[current=page]:bg-black/5"
            href="#/pages/"
            aria-current={pagesScreen ? "page" : undefined}
          >
            <File size={17} aria-hidden /> Pages
          </a>
        )}
        {access.staffSettings && (
          <a
            className="flex items-center gap-3 rounded-md p-2 font-medium aria-[current=page]:bg-black/5"
            href="#/tags"
            aria-current={tagsScreen ? "page" : undefined}
          >
            <Tags size={17} aria-hidden /> Tags
          </a>
        )}
        {access.staffSettings && (
          <a
            className="flex items-center gap-3 rounded-md p-2 font-medium aria-[current=page]:bg-black/5"
            href="#/settings/staff"
            aria-current={staffScreen ? "page" : undefined}
          >
            <UsersRound size={17} aria-hidden /> Staff
          </a>
        )}
        {access.administrator && (
          <>
            <a
              className="flex items-center gap-3 rounded-md p-2 font-medium aria-[current=page]:bg-black/5"
              href="#/settings"
              aria-current={publicationScreen ? "page" : undefined}
            >
              <Settings size={17} aria-hidden /> Settings
            </a>
            <a
              className="px-2 font-medium"
              href="#/settings/design/change-theme"
              aria-current={themeScreen ? "page" : undefined}
            >
              Change theme
            </a>
          </>
        )}
        <div className="mt-auto">
          <a
            href="#/my-profile"
            aria-label="Your profile"
            className="block truncate font-semibold hover:underline"
          >
            {staff.name}
          </a>
          <a
            href="#/signout"
            className="flex gap-2 items-center text-sm text-gray-600 mt-2 hover:text-black"
          >
            <LogOut size={15} />
            Sign out
          </a>
        </div>
      </aside>
      {staffScreen && access.staffSettings ? (
        <StaffPanel
          key={staff.id}
          staff={staff}
          path={path}
          baseUrl={data.site?.url ?? location.origin}
          beforeLeave={beforeSettingsLeave}
        />
      ) : tagsScreen && access.staffSettings ? (
        <TagScreen
          key={staff.id}
          path={path}
          screen={screen}
          baseUrl={data.site?.url ?? location.origin}
          beforeLeave={beforeSettingsLeave}
          navigationToggle={navigationToggle}
        />
      ) : themeScreen && access.administrator ? (
        <ThemePanel />
      ) : publicationScreen && access.administrator ? (
        <PublicationSettings
          key={staff.id}
          staffId={staff.id}
          baseUrl={data.site?.url ?? location.origin}
          screen={screen}
          beforeLeave={beforeSettingsLeave}
        />
      ) : staffScreen || themeScreen || publicationScreen || tagsScreen ? (
        <main className="p-8">
          <h1 className="mb-2 text-xl font-semibold">Access denied</h1>
          <p role="alert" className="mb-4">
            You don’t have permission to open this page.
          </p>
          <a className="underline" href="#/posts/">
            Go to Posts
          </a>
        </main>
      ) : (
        <Posts
          key={`${staff.id}:${access.ownPostsOnly}:${type}:${postsTag ?? ""}`}
          staff={staff}
          type={type}
          tag={postsTag}
          siteTitle={data?.site?.title ?? ""}
          navigationToggle={navigationToggle}
        />
      )}
    </div>
  );
}
