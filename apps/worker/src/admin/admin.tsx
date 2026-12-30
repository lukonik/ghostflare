import { useQuery } from "@tanstack/react-query";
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
import { usePrivateSiteLogin } from "./publication-query";
import { TagScreen } from "./tags";
import { AdminNavigation, postViews } from "./navigation";
import { SitePreview } from "./site-preview";
import { Members } from "./members";
import { TierSettings } from "./tiers/settings";
import { Comments } from "./comments";
import { Analytics } from "./analytics";
import { postAnalyticsUrl } from "./analytics/newsletter-api";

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
  const [editorReturn, setEditorReturn] = useState<string>();
  const [republished, setRepublished] = useState<{ staffId: string; postId: string }>();
  const beforeLeave = useRef<(() => Promise<unknown>) | null>(null);
  const beforeSettingsLeave = useRef<((next: string) => boolean) | null>(null);
  const [destination, setDestination] = useState("/posts/");
  const [failedLogout, setFailedLogout] = useState(false);
  const [signinError, setSigninError] = useState("");
  const screen = path.split("?")[0].replace(/\/$/, "");
  const editor = /^\/editor\/(post|page)(?:\/([a-z0-9_-]+))?$/i.exec(screen);
  const pagesScreen = screen === "/pages";
  const tagsScreen = screen === "/tags" || screen.startsWith("/tags/");
  const membersScreen = screen === "/members" || screen.startsWith("/members/");
  const commentsScreen = screen === "/comments";
  const postAnalytics = /^\/posts\/analytics\/([a-z0-9_-]+)(?:\/(web|newsletter))?$/i.exec(screen);
  const analyticsScreen = /^\/analytics(?:\/(?:web|newsletters))?$/.test(screen) || !!postAnalytics;
  const signup = /^\/signup(?:\/(.*))?$/.exec(screen);
  const signupScreen = Boolean(signup);
  const staffScreen = screen === "/settings/staff" || screen.startsWith("/settings/staff/");
  const staffProfileScreen = Boolean(staffProfileSlug(screen));
  const myProfile = screen === "/my-profile";
  const designScreen = screen === "/settings/design/edit";
  const themeScreen = screen === "/settings/design/change-theme" || designScreen;
  const tierScreen = screen === "/settings/tiers";
  const publicationScreen =
    tierScreen ||
    /^\/settings(?:\/general|\/members|\/(?:navigation|portal)(?:\/edit)?|\/enable-newsletters|\/emails|\/newsletters(?:\/new)?)?$/.test(
      screen,
    );
  const { data, isError, refetch } = useQuery({
    queryKey: ["session"],
    queryFn: loadSession,
    // A failed background check could unmount an editing screen and discard
    // local edits. Initial entry and every write still check the staff session.
    refetchOnWindowFocus:
      !editor &&
      !publicationScreen &&
      !designScreen &&
      !tagsScreen &&
      !staffProfileScreen &&
      !membersScreen,
    refetchOnReconnect:
      !editor &&
      !publicationScreen &&
      !designScreen &&
      !tagsScreen &&
      !staffProfileScreen &&
      !membersScreen,
  });
  usePrivateSiteLogin(screen === "/signout" ? undefined : data?.staff?.id);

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
          setRepublished(undefined);
          history.replaceState(history.state, "", event.oldURL);
          return;
        }
      }
      const from = new URL(event.oldURL).hash.slice(1);
      const previous = from.split("?")[0];
      const previousSlug = staffProfileSlug(previous);
      const sameProfile = previousSlug && previousSlug === staffProfileSlug(next.split("?")[0]);
      if (
        !sameProfile &&
        (next.startsWith("/editor/") ||
          /^\/(?:settings|tags|members|comments|analytics|posts\/analytics)(?:[/?]|$)/.test(next))
      )
        await refetch();
      if (currentPath() !== next) return;
      // A return visit to the report must not replay the publication dialog.
      setRepublished((prior) =>
        prior && postAnalyticsUrl(prior.postId) === "#" + next ? prior : undefined,
      );
      if (next.startsWith("/editor/")) {
        // Keep the originating list's filter on the editor breadcrumb. A
        // direct visit or switch to the other content type uses its full list.
        const list = next.startsWith("/editor/page") ? "/pages" : "/posts";
        setEditorReturn(previous.replace(/\/$/, "") === list ? from : undefined);
      }
      setPath(next);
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
        screen === "/site" ||
        pagesScreen ||
        tagsScreen ||
        membersScreen ||
        commentsScreen ||
        analyticsScreen ||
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
    membersScreen,
    commentsScreen,
    analyticsScreen,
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
  const siteScreen = screen === "/site" && access.administrator;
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
        returnTo={editorReturn}
        beforeLeave={beforeLeave}
        onRepublished={(postId) => setRepublished({ staffId: staff.id, postId })}
      />
    );
  if (designScreen && access.administrator)
    return <SourceDesign key={staff.id} staffId={staff.id} beforeLeave={beforeSettingsLeave} />;
  const params = new URLSearchParams(path.split("?")[1]);
  const postsTag = screen === "/posts" && !access.ownPostsOnly ? params.get("tag") : null;
  const status =
    !access.ownPostsOnly && !postsTag
      ? postViews.find((view) => view.status === params.get("type"))?.status
      : undefined;
  const postsActive =
    !siteScreen &&
    !pagesScreen &&
    !tagsScreen &&
    !membersScreen &&
    !commentsScreen &&
    !analyticsScreen &&
    !staffScreen &&
    !themeScreen &&
    !publicationScreen;
  return (
    <div className="relative flex min-h-dvh flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:flex-row md:pb-0">
      <AdminNavigation
        staff={staff}
        site={data.site}
        path={path}
        screen={screen}
        postsActive={postsActive}
        activeView={status}
        settingsActive={publicationScreen}
        analyticsActive={analyticsScreen}
      />
      {siteScreen ? (
        <SitePreview key={staff.id} />
      ) : staffScreen && access.staffSettings ? (
        <StaffPanel
          key={staff.id}
          staff={staff}
          path={path}
          baseUrl={data.site?.url ?? location.origin}
          beforeLeave={beforeSettingsLeave}
        />
      ) : membersScreen && access.members ? (
        <Members key={staff.id} screen={screen} />
      ) : commentsScreen && access.members ? (
        <Comments key={staff.id} staffId={staff.id} path={path} />
      ) : analyticsScreen && access.administrator ? (
        <Analytics
          key={`${staff.id}:${postAnalytics?.[1] ?? "publication"}`}
          staffId={staff.id}
          postId={postAnalytics?.[1]}
          republication={
            republished?.staffId === staff.id && republished.postId === postAnalytics?.[1]
              ? { siteTitle: data.site.title, onClose: () => setRepublished(undefined) }
              : undefined
          }
          web={screen.endsWith("/web")}
          newsletter={screen.endsWith("/newsletters") || postAnalytics?.[2] === "newsletter"}
          path={path}
        />
      ) : tagsScreen && access.staffSettings ? (
        <TagScreen
          key={staff.id}
          path={path}
          screen={screen}
          baseUrl={data.site?.url ?? location.origin}
          beforeLeave={beforeSettingsLeave}
        />
      ) : themeScreen && access.administrator ? (
        <ThemePanel />
      ) : tierScreen && access.administrator ? (
        <TierSettings key={staff.id} beforeLeave={beforeSettingsLeave} />
      ) : publicationScreen && access.administrator ? (
        <PublicationSettings
          key={staff.id}
          staffId={staff.id}
          baseUrl={data.site?.url ?? location.origin}
          screen={screen}
          beforeLeave={beforeSettingsLeave}
        />
      ) : staffScreen ||
        themeScreen ||
        publicationScreen ||
        tagsScreen ||
        membersScreen ||
        commentsScreen ||
        analyticsScreen ? (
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
          key={`${staff.id}:${access.ownPostsOnly}:${type}:${postsTag ?? ""}:${status ?? ""}`}
          staff={staff}
          type={type}
          tag={postsTag}
          status={status}
          siteTitle={data?.site?.title ?? ""}
        />
      )}
    </div>
  );
}
