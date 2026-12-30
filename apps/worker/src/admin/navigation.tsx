import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useQuery } from "@tanstack/react-query";
import {
  AppWindow,
  Ellipsis,
  ExternalLink,
  File,
  Globe,
  LogOut,
  MessagesSquare,
  PenLine,
  Plus,
  Settings,
  Tag,
  TrendingUp,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getAdmin } from "./api";
import { editorUrl, type Post } from "./editor/content";
import { staffAccess, type StaffUser } from "./staff-access";

export const postViews = [
  { status: "draft", name: "Drafts" },
  { status: "scheduled", name: "Scheduled" },
  { status: "published", name: "Published" },
] as const satisfies readonly { status: Post["status"]; name: string }[];

const mobileLayout = "(max-width: 767px)";
const sidebarAction =
  "flex min-h-8 items-center gap-2 rounded-md px-3 font-medium hover:bg-black/5 aria-[current=page]:bg-black/[.07] [&_svg]:shrink-0 [&_svg]:text-[#6b7280] aria-[current=page]:[&_svg]:text-inherit";

function NavLink({
  href,
  current,
  children,
}: {
  href: string;
  current?: boolean;
  children: ReactNode;
}) {
  return (
    <a href={href} aria-current={current ? "page" : undefined} className={sidebarAction}>
      {children}
    </a>
  );
}

interface NavigationProps {
  staff: StaffUser;
  site?: { title: string; url?: string };
  path: string;
  screen: string;
  postsActive: boolean;
  activeView?: Post["status"];
  settingsActive: boolean;
  analyticsActive: boolean;
}

interface SidebarProps extends NavigationProps {
  showComments: boolean;
}

function SidebarLinks({
  staff,
  site,
  screen,
  postsActive,
  activeView,
  settingsActive,
  analyticsActive,
  showComments,
}: SidebarProps) {
  const access = staffAccess(staff);
  const iconSize = 16;
  return (
    <nav aria-label="Admin navigation" className="flex min-h-full flex-col text-[13px]">
      <div className="flex min-h-8 items-center gap-2.5 pr-8">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-black/10 bg-white">
          <PenLine size={17} strokeWidth={1.5} aria-hidden />
        </span>
        <strong className="truncate text-[15px] font-semibold">{site?.title}</strong>
      </div>
      {access.administrator && (
        <div className="mt-5">
          <NavLink href="#/analytics" current={analyticsActive}>
            <TrendingUp size={iconSize} strokeWidth={1.5} aria-hidden /> Analytics
          </NavLink>
        </div>
      )}
      {site?.url && access.administrator && (
        <div className="group/site relative">
          <a
            href="#/site"
            aria-current={screen === "/site" ? "page" : undefined}
            className={sidebarAction + " pr-10"}
          >
            <AppWindow size={iconSize} strokeWidth={1.5} aria-hidden /> View site
          </a>
          <a
            href="/?admin=1"
            aria-label="View site in new tab"
            target="_blank"
            rel="noopener noreferrer"
            className="absolute top-0 right-0 grid size-8 place-items-center rounded-full text-[#6b7280] opacity-0 group-hover/site:opacity-100 hover:bg-black/5 focus-visible:opacity-100"
          >
            <ExternalLink size={iconSize} strokeWidth={1.5} aria-hidden />
          </a>
        </div>
      )}
      {site?.url && !access.administrator && (
        <a
          href={site.url}
          target="_blank"
          rel="noopener noreferrer"
          className={sidebarAction + " mt-5"}
        >
          <Globe size={iconSize} strokeWidth={1.5} aria-hidden /> View site
        </a>
      )}
      <div className="mt-7">
        <div className="relative">
          <a
            className={sidebarAction + " pr-10"}
            href="#/posts/"
            aria-current={postsActive && !activeView ? "page" : undefined}
          >
            <PenLine size={iconSize} strokeWidth={1.5} aria-hidden /> Posts
          </a>
          <a
            href={editorUrl("post")}
            aria-label="Create new post"
            className="absolute top-0 right-0 grid size-8 place-items-center rounded-full text-[#6b7280] hover:bg-black/5 hover:text-inherit"
          >
            <Plus size={18} strokeWidth={1.5} aria-hidden />
          </a>
        </div>
        {!access.ownPostsOnly && (
          <div className="ml-5 border-l border-black/[.06] pl-0.5">
            {postViews.map(({ status, name }) => (
              <NavLink
                key={status}
                href={`#/posts?type=${status}`}
                current={postsActive && activeView === status}
              >
                {name}
              </NavLink>
            ))}
          </div>
        )}
        {!access.contributor && (
          <NavLink href="#/pages/" current={screen === "/pages"}>
            <File size={iconSize} strokeWidth={1.5} aria-hidden /> Pages
          </NavLink>
        )}
        {access.staffSettings && (
          <NavLink href="#/tags" current={screen === "/tags" || screen.startsWith("/tags/")}>
            <Tag size={iconSize} strokeWidth={1.5} aria-hidden /> Tags
          </NavLink>
        )}
        {access.members && (
          <NavLink
            href="#/members"
            current={screen === "/members" || screen.startsWith("/members/")}
          >
            <UsersRound size={iconSize} strokeWidth={1.5} aria-hidden /> Members
          </NavLink>
        )}
        {showComments && (
          <NavLink href="#/comments/" current={screen === "/comments"}>
            <MessagesSquare size={iconSize} strokeWidth={1.5} aria-hidden /> Comments
          </NavLink>
        )}
      </div>
      <div className="mt-auto pt-6">
        {access.staffSettings && (
          <NavLink href="#/settings/staff" current={screen.startsWith("/settings/staff")}>
            <UsersRound size={iconSize} strokeWidth={1.5} aria-hidden /> Staff
          </NavLink>
        )}
        {access.administrator && (
          <>
            <NavLink href="#/settings" current={settingsActive}>
              <Settings size={iconSize} strokeWidth={1.5} aria-hidden /> Settings
            </NavLink>
            <NavLink
              href="#/settings/design/change-theme"
              current={screen === "/settings/design/change-theme"}
            >
              <span className="ml-6">Change theme</span>
            </NavLink>
          </>
        )}
        <div className="mt-5 border-t border-black/[.06] pt-3">
          <a href="#/my-profile" aria-label="Your profile" className={sidebarAction}>
            <UserRound size={iconSize} strokeWidth={1.5} aria-hidden />
            <span className="truncate">{staff.name}</span>
          </a>
          <NavLink href="#/signout">
            <LogOut size={iconSize} strokeWidth={1.5} aria-hidden /> Sign out
          </NavLink>
        </div>
      </div>
    </nav>
  );
}

export function AdminNavigation(props: NavigationProps) {
  const [open, setOpen] = useState(false);
  const sidebarId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { path, screen, staff, postsActive, settingsActive, analyticsActive } = props;
  const { administrator, members } = staffAccess(staff);
  const { data: commentsMode } = useQuery({
    queryKey: ["admin", "comments-mode", staff.id],
    queryFn: async () => {
      const { settings } = await getAdmin<{ settings: { key: string; value: string }[] }>(
        "settings/?group=comments",
      );
      return settings.find(({ key }) => key === "comments_enabled")?.value;
    },
    enabled: members,
  });
  const showComments = members && commentsMode !== "off";

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    const mobile = window.matchMedia(mobileLayout);
    const onResize = () => {
      if (!mobile.matches) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        event.metaKey === event.ctrlKey
      )
        return;
      const modifier = navigator.userAgent.includes("Mac") ? event.metaKey : event.ctrlKey;
      const key = event.key?.toLowerCase() ?? "";
      const physical = !/^[ -~]$/.test(key);
      if (modifier && (key === "s" || (physical && event.code === "KeyS"))) {
        // Suppress Save Page. The active form still handles this key on window.
        event.preventDefault();
        return;
      }
      if (event.repeat || document.querySelector('[role="dialog"]:not([data-admin-sidebar])'))
        return;
      const editing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.matches("input, textarea, select"));
      if (mobile.matches && !editing && key === "b") {
        event.preventDefault();
        setOpen((previous) => !previous);
      }
      if (modifier && (key === "," || (physical && event.code === "Comma"))) {
        event.preventDefault();
        if (
          administrator &&
          !settingsActive &&
          !(mobile.matches && screen.startsWith("/settings/"))
        )
          location.hash = "#/settings";
      }
    };
    mobile.addEventListener("change", onResize);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      mobile.removeEventListener("change", onResize);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [administrator, screen, settingsActive]);

  return (
    <>
      <aside className="sticky top-2 m-2 hidden h-[calc(100dvh-1rem)] w-60 shrink-0 self-start overflow-y-auto rounded-xl border border-black/[.07] bg-[#f8f9f9] p-5 md:block lg:w-[300px]">
        <SidebarLinks {...props} showComments={showComments} />
      </aside>
      <nav
        aria-label="Admin shortcuts"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-black/[.07] bg-[#f8f9f9]/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex h-16 max-w-56 items-center justify-around">
          {administrator && (
            <a
              href="#/analytics"
              aria-current={analyticsActive ? "page" : undefined}
              className="grid h-9 w-16 place-items-center rounded-full hover:bg-black/5 aria-[current=page]:bg-black/[.07]"
            >
              <TrendingUp size={18} strokeWidth={1.5} aria-hidden />
              <span className="sr-only">Analytics</span>
            </a>
          )}
          <a
            href="#/posts/"
            aria-current={postsActive ? "page" : undefined}
            className="grid h-9 w-16 place-items-center rounded-full hover:bg-black/5 aria-[current=page]:bg-black/[.07]"
          >
            <PenLine size={18} strokeWidth={1.5} aria-hidden />
            <span className="sr-only">Posts</span>
          </a>
          <button
            ref={toggle}
            type="button"
            aria-label="Toggle Sidebar"
            aria-keyshortcuts="Control+B Meta+B"
            aria-controls={open ? sidebarId : undefined}
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => setOpen((previous) => !previous)}
            className="grid h-9 w-16 place-items-center rounded-full hover:bg-black/5"
          >
            <Ellipsis size={20} strokeWidth={1.5} aria-hidden />
          </button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogBackdrop className="fixed inset-0 z-30 bg-black/10 md:hidden" />
            <DialogContent
              id={sidebarId}
              data-admin-sidebar=""
              initialFocus={() => close.current}
              finalFocus={administrator && screen === "/site" ? "none" : () => toggle.current}
              className="fixed inset-y-0 left-0 z-40 w-[min(85vw,280px)] overflow-y-auto bg-[#f8f9f9] p-5 shadow-xl md:hidden"
              onClick={(event) => {
                // Activating a link to the current route has no hash change.
                if (event.target instanceof Element) {
                  const link = event.target.closest<HTMLAnchorElement>("a");
                  if (link?.hash && link.hash === location.hash) setOpen(false);
                }
              }}
            >
              <DialogTitle className="sr-only">Admin navigation</DialogTitle>
              <DialogClose
                ref={close}
                type="button"
                aria-label="Close Sidebar"
                className="absolute top-5 right-5 grid size-8 place-items-center rounded-full hover:bg-black/5"
              >
                <X size={17} strokeWidth={1.5} aria-hidden />
              </DialogClose>
              <SidebarLinks {...props} showComments={showComments} />
            </DialogContent>
          </Dialog>
        </div>
      </nav>
    </>
  );
}
