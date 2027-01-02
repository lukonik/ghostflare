import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogViewport,
} from "@ui-sdk/react/dialog";
import { Input } from "@ui-sdk/react/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ChevronDown, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { z } from "zod";
import { AdminError, adminRequest, getAdmin } from "./api";
import { staffAccess, type StaffRole, type StaffUser } from "./staff-access";
import {
  profileChanges,
  profileFields,
  profileSection,
  ProfileImage,
  PublicProfileFields,
  readProfile,
  type ProfileErrors,
  type ProfileField,
  type ProfileImageField,
} from "./staff-profile-fields";

interface Invite {
  id: string;
  email: string;
  role_id: string;
}

type StaffCollections = {
  users: StaffUser;
  invites: Invite;
};

async function loadDirectory<K extends keyof StaffCollections>(
  collection: K,
  parameters: Record<string, string>,
  signal: AbortSignal,
) {
  const records = new Map<string, StaffCollections[K]>();
  let page = 1;
  while (true) {
    signal.throwIfAborted();
    const params = new URLSearchParams({ ...parameters, limit: "100", page: String(page) });
    const result = await getAdmin<
      Record<K, StaffCollections[K][]> & { meta: { pagination: { next: number | null } } }
    >(collection + "/?" + params);
    for (const record of result[collection]) records.set(record.id, record);
    const { next } = result.meta.pagination;
    if (next === null) return Array.from(records.values());
    if (next !== page + 1) throw new Error("The staff directory returned an invalid page.");
    page = next;
  }
}

const staffKey = ["admin", "staff"];
const invitesKey = ["admin", "invites"];
const roleOptions = [
  [
    "Contributor",
    "Can create and edit their own posts, but cannot publish. An Editor needs to approve and publish for them.",
  ],
  [
    "Author",
    "A trusted user who can create, edit and publish their own posts, but can’t modify others.",
  ],
  [
    "Editor",
    "Can invite and manage other Authors and Contributors, as well as edit and publish any posts on the site.",
  ],
  [
    "Administrator",
    "Trusted staff user who should be able to manage all content and users, as well as site settings and options.",
  ],
] as const;
const staffTabs = [
  ["administrators", "Administrators", "Administrator"],
  ["editors", "Editors", "Editor", "Super Editor"],
  ["authors", "Authors", "Author"],
  ["contributors", "Contributors", "Contributor"],
  ["invited", "Invited"],
] as const;

type ProfileTab = "profile" | "social-links" | "email-notifications";

function staffPath(tab: string, detail?: "invite" | { slug: string; section?: ProfileTab }) {
  const route =
    detail === "invite"
      ? "/invite"
      : detail?.slug === "invite"
        ? "/profile/invite"
        : detail
          ? "/" + encodeURIComponent(detail.slug)
          : "";
  const section =
    detail && detail !== "invite" && detail.section && detail.section !== "profile"
      ? "/" + detail.section
      : "";
  return (
    "/settings/staff" +
    route +
    section +
    (tab === "administrators" ? "" : "?tab=" + encodeURIComponent(tab))
  );
}

export function staffProfilePath(slug: string) {
  return staffPath("administrators", { slug });
}

export function staffProfileSlug(path: string) {
  if (!path.startsWith("/settings/staff/")) return;
  const detail = path.slice("/settings/staff".length).replace(/^\/|\/$/g, "");
  const slug = detail.replace(/\/(?:edit|social-links|email-notifications)$/, "");
  if (!slug || slug === "invite") return;
  return slug === "profile/invite" ? "invite" : slug;
}

export function isOwnStaffProfile(staff: StaffUser, path: string) {
  return staffProfileSlug(path) === encodeURIComponent(staff.slug || staff.id);
}

function mayOpenProfile(staff: StaffUser, user: StaffUser) {
  const access = staffAccess(staff);
  return (
    staff.id === user.id ||
    access.administrator ||
    (access.staffSettings && user.roles.some(({ name }) => name === "Contributor"))
  );
}

function useAssignableRoles(enabled = true) {
  return useQuery({
    queryKey: ["admin", "roles", "assign"],
    queryFn: () => getAdmin<{ roles: StaffRole[] }>("roles/?limit=100&permissions=assign"),
    enabled,
  });
}

function QueryError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <p role="alert" className="py-3 text-sm text-red-700">
      {error.message}{" "}
      <Button type="button" className="underline" onClick={retry}>
        Retry
      </Button>
    </p>
  );
}

function StaffDialog({
  title,
  description,
  testId,
  close,
  finalFocus,
  standalone,
  children,
}: {
  title: string;
  description?: string;
  testId: string;
  close: () => void;
  finalFocus: () => HTMLElement | null;
  standalone?: boolean;
  children: ReactNode;
}) {
  const profile = testId === "user-detail-modal";
  if (standalone) {
    return (
      <main data-testid={testId} className="mx-auto min-h-screen w-full max-w-[600px] px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
        {children}
      </main>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogBackdrop
        className={
          profile ? "fixed inset-0 bg-black/12 backdrop-blur-[2px]" : "fixed inset-0 bg-black/30"
        }
      />
      <DialogViewport className="fixed inset-0 grid justify-items-center overflow-y-auto px-4 pt-4 sm:pt-[8dvh]">
        <DialogContent
          data-testid={testId}
          finalFocus={finalFocus}
          className={
            profile
              ? "max-h-[85dvh] w-full max-w-[600px] self-start overflow-y-auto rounded-lg bg-white p-6 shadow-xl sm:p-8"
              : "max-h-[85dvh] w-full max-w-lg self-start overflow-y-auto rounded-lg bg-white p-6 shadow-xl"
          }
        >
          <DialogTitle
            className={
              profile
                ? "text-[22px] font-semibold tracking-tight"
                : "text-[17px] font-semibold tracking-tight"
            }
          >
            {title}
          </DialogTitle>
          {description && (
            <DialogDescription className="mt-1 text-[13px] leading-[19px] text-gray-500">
              {description}
            </DialogDescription>
          )}
          {children}
        </DialogContent>
      </DialogViewport>
    </Dialog>
  );
}

export function StaffPanel({
  staff,
  path,
  baseUrl,
  beforeLeave,
}: {
  staff: StaffUser;
  path: string;
  baseUrl: string;
  beforeLeave: RefObject<((next: string) => boolean) | null>;
}) {
  const [pathname, search] = path.split("?");
  const requested = new URLSearchParams(search).get("tab");
  const { administrator, staffSettings } = staffAccess(staff);
  const tabs = staffTabs.filter(([key]) => administrator || key !== "invited");
  const tab = tabs.some(([key]) => key === requested) ? requested! : "administrators";
  const detail = pathname.slice("/settings/staff".length).replace(/^\/|\/$/g, "");
  const showInvite = detail === "invite";
  const [notice, setNotice] = useState<{ title: string; detail?: string }>();
  const [slugChange, setSlugChange] = useState<{
    previous: string;
    next: string;
    user: StaffUser;
  }>();
  const inviteButton = useRef<HTMLButtonElement>(null);
  const usersQuery = useQuery({
    queryKey: [...staffKey, staff.id],
    queryFn: ({ signal }) => loadDirectory("users", { include: "roles" }, signal),
    enabled: staffSettings,
  });
  const invitesQuery = useQuery({
    queryKey: [...invitesKey, staff.id],
    queryFn: ({ signal }) => loadDirectory("invites", {}, signal),
    enabled: administrator || showInvite,
  });
  const rolesQuery = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: () => getAdmin<{ roles: StaffRole[] }>("roles/?limit=100"),
    enabled: administrator,
  });
  const assignableRoles = useAssignableRoles(administrator || showInvite);
  const users = usersQuery.data ?? [];
  const invites = invitesQuery.data ?? [];
  const owner = users.find((user) => user.roles.some((role) => role.name === "Owner"));
  const slug = staffProfileSlug(pathname);
  const section = detail.endsWith("/social-links")
    ? "social-links"
    : detail.endsWith("/email-notifications")
      ? "email-notifications"
      : "profile";
  const selected =
    slugChange?.previous === path && location.hash === "#" + slugChange.next
      ? slugChange.user
      : isOwnStaffProfile(staff, pathname)
        ? (users.find(({ id }) => id === staff.id) ?? staff)
        : users.find((user) => encodeURIComponent(user.slug || user.id) === slug);
  const close = () => {
    location.hash = staffSettings ? staffPath(tab) : "/posts/";
  };
  const finalFocus = () =>
    document.getElementById("staff-user-" + selected?.id) ?? inviteButton.current;
  const profile = selected && mayOpenProfile(staff, selected) && (
    <ProfileDialog
      key={selected.id}
      user={selected}
      staff={staff}
      baseUrl={baseUrl}
      section={section}
      standalone={!staffSettings}
      beforeLeave={beforeLeave}
      close={close}
      finalFocus={finalFocus}
      onSection={(next) => {
        location.hash = staffPath(tab, { slug: selected.slug || selected.id, section: next });
      }}
      onSlugChange={(updated) => {
        const next = staffPath(tab, { slug: updated.slug, section });
        setSlugChange({ previous: path, next, user: updated });
        location.replace("#" + next);
      }}
    />
  );

  if (!staffSettings) return profile || null;

  return (
    <main className="min-w-0 flex-1 px-6 py-8 sm:px-10" data-testid="users">
      <div className="mx-auto max-w-[850px]">
        <header className="mb-6 flex items-center justify-between gap-4 border-b border-gray-200 pb-4">
          <h1 className="text-3xl font-bold tracking-tight">Staff</h1>
          <Button
            type="button"
            ref={inviteButton}
            className="staff-button-outline"
            onClick={() => {
              location.hash = staffPath(tab, "invite");
            }}
          >
            Invite people
          </Button>
        </header>
        {notice && (
          <p role="status" className="mb-4 text-sm text-green-800">
            <span>{notice.title}</span>
            {notice.detail && <span className="block">{notice.detail}</span>}
          </p>
        )}
        {usersQuery.isPending && (
          <p role="status" className="text-sm text-gray-500">
            Loading staff…
          </p>
        )}
        {usersQuery.error && (
          <QueryError error={usersQuery.error} retry={() => void usersQuery.refetch()} />
        )}
        {owner && <StaffRow user={owner} owner edit={mayOpenProfile(staff, owner)} tab={tab} />}
        {(users.length > 1 || (administrator && invites.length > 0) || tab === "invited") && (
          <Tabs
            value={tab}
            onValueChange={(next) => {
              if (next) location.hash = staffPath(next);
            }}
            className="mt-5"
            data-testid="user-tabview"
          >
            <TabsList
              aria-label="Staff roles"
              className="flex gap-5 overflow-x-auto border-b border-gray-200"
            >
              {tabs.map(([key, label, ...roles]) => {
                const count =
                  key === "invited"
                    ? invites.length
                    : users.filter((user) =>
                        user.roles.some((role) => roles.some((name) => name === role.name)),
                      ).length;
                return (
                  <TabsTab key={key} value={key} aria-label={label} className="staff-tab">
                    {label}
                    {count > 0 && (
                      <span aria-hidden className="ml-1 rounded-full bg-gray-100 px-1.5 text-xs">
                        {count}
                      </span>
                    )}
                  </TabsTab>
                );
              })}
            </TabsList>
            {tabs.map(([key, label, ...roles]) => {
              const group = users.filter((user) =>
                user.roles.some((role) => roles.some((name) => name === role.name)),
              );
              return (
                <TabsPanel value={key} key={key} className="divide-y divide-gray-200">
                  {key === "invited" ? (
                    <>
                      {invitesQuery.isPending && (
                        <p role="status" className="py-4 text-sm text-gray-500">
                          Loading invitations…
                        </p>
                      )}
                      {invitesQuery.error && (
                        <QueryError
                          error={invitesQuery.error}
                          retry={() => void invitesQuery.refetch()}
                        />
                      )}
                      {rolesQuery.error && (
                        <QueryError
                          error={rolesQuery.error}
                          retry={() => void rolesQuery.refetch()}
                        />
                      )}
                      {assignableRoles.error && (
                        <QueryError
                          error={assignableRoles.error}
                          retry={() => void assignableRoles.refetch()}
                        />
                      )}
                      {invitesQuery.data && invites.length === 0 && (
                        <p className="py-4 text-sm text-gray-500">No invitations found.</p>
                      )}
                      {invites.map((invite) => (
                        <InviteRow
                          key={invite.id}
                          invite={invite}
                          role={
                            rolesQuery.data?.roles.find((role) => role.id === invite.role_id)?.name
                          }
                          canResend={
                            assignableRoles.isSuccess &&
                            assignableRoles.data.roles.some((role) => role.id === invite.role_id)
                          }
                          notify={(title) => setNotice({ title })}
                        />
                      ))}
                    </>
                  ) : group.length ? (
                    group.map((user) => (
                      <StaffRow
                        key={user.id}
                        user={user}
                        edit={mayOpenProfile(staff, user)}
                        tab={tab}
                      />
                    ))
                  ) : (
                    <p className="py-4 text-sm text-gray-500">No {label.toLowerCase()} found.</p>
                  )}
                </TabsPanel>
              );
            })}
          </Tabs>
        )}
      </div>
      {showInvite && (
        <InviteDialog
          directoryReady={usersQuery.isSuccess && invitesQuery.isSuccess}
          directoryError={usersQuery.error ?? invitesQuery.error}
          retryDirectory={() => {
            void usersQuery.refetch();
            void invitesQuery.refetch();
          }}
          refreshDirectory={async () => {
            const [freshUsers, freshInvites] = await Promise.all([
              usersQuery.refetch({ throwOnError: true }),
              invitesQuery.refetch({ throwOnError: true }),
            ]);
            return { users: freshUsers.data!, invites: freshInvites.data! };
          }}
          close={close}
          finalFocus={() => inviteButton.current}
          onSent={(email) => {
            setNotice({ title: "Invitation sent", detail: email });
            location.hash = staffPath(administrator ? "invited" : tab);
          }}
        />
      )}
      {profile ||
        (detail && !showInvite && !usersQuery.isPending && !usersQuery.error && (
          <StaffDialog
            title="Staff profile"
            testId="user-detail-modal"
            close={close}
            finalFocus={finalFocus}
          >
            <p role="alert" className="my-4 text-sm text-gray-600">
              This staff profile isn’t available.
            </p>
            <DialogClose type="button" className="staff-button-outline">
              Close
            </DialogClose>
          </StaffDialog>
        ))}
    </main>
  );
}

function StaffRow({
  user,
  owner,
  edit,
  tab,
}: {
  user: StaffUser;
  owner?: boolean;
  edit: boolean;
  tab: string;
}) {
  const name = user.name + (user.status === "inactive" ? " (Suspended)" : "");
  const href = "#" + staffPath(tab, { slug: user.slug || user.id });
  const identity = (
    <>
      <Avatar src={user.profile_image} />
      <span className="min-w-0">
        <span className="block truncate font-medium">{name}</span>
        <span className="block truncate text-sm text-gray-500">{user.email}</span>
      </span>
    </>
  );
  return (
    <div
      className="flex min-h-16 items-center gap-4 py-2"
      data-testid={owner ? "owner-user" : "user-list-item"}
    >
      {edit ? (
        <a
          id={"staff-user-" + user.id}
          href={href}
          className="flex min-w-0 flex-1 items-center gap-3 py-1"
        >
          {identity}
        </a>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{identity}</div>
      )}
      {owner && <span className="text-sm text-gray-500">Owner</span>}
      {edit && (
        <a href={href} className="staff-button-outline" aria-label={"Edit " + user.name}>
          Edit
        </a>
      )}
    </div>
  );
}

function Avatar({ src }: { src?: string | null }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-gray-100 text-gray-500">
      {src ? (
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <UserRound size={19} aria-hidden />
      )}
    </span>
  );
}

function sendInvite(email: string, roleId: string) {
  return adminRequest("invites/", "POST", { invites: [{ email, role_id: roleId }] });
}

function InviteRow({
  invite,
  role,
  canResend,
  notify,
}: {
  invite: Invite;
  role?: string;
  canResend: boolean;
  notify: (message: string) => void;
}) {
  const client = useQueryClient();
  const action = useMutation({
    mutationFn: async (resend: boolean) => {
      if (resend && !canResend)
        throw new Error("You don’t have permission to resend this invitation.");
      // Match Ghost's unmetered flow. If another tab already replaced or
      // revoked this invitation, the old ID fails and no mail is sent.
      await adminRequest("invites/" + encodeURIComponent(invite.id) + "/", "DELETE");
      if (resend) await sendInvite(invite.email, invite.role_id);
    },
    onSuccess: (_, resend) =>
      notify((resend ? "Invitation resent to " : "Invitation revoked for ") + invite.email + "."),
    onSettled: () => client.invalidateQueries({ queryKey: invitesKey }),
  });
  return (
    <div data-testid="user-invite" className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{invite.email}</span>
          {role && <span className="text-sm text-gray-500">{role}</span>}
        </span>
        <Button
          type="button"
          className="staff-button-outline text-red-700"
          disabled={action.isPending}
          onClick={() => action.mutate(false)}
        >
          {action.isPending && !action.variables ? "Revoking…" : "Revoke"}
        </Button>
        <Button
          type="button"
          className="staff-button-outline"
          disabled={action.isPending || !canResend}
          onClick={() => action.mutate(true)}
        >
          {action.isPending && action.variables ? "Resending…" : "Resend"}
        </Button>
      </div>
      {action.error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {action.error.message}
        </p>
      )}
    </div>
  );
}

function InviteDialog({
  directoryReady,
  directoryError,
  retryDirectory,
  refreshDirectory,
  close,
  finalFocus,
  onSent,
}: {
  directoryReady: boolean;
  directoryError: Error | null;
  retryDirectory: () => void;
  refreshDirectory: () => Promise<{ users: StaffUser[]; invites: Invite[] }>;
  close: () => void;
  finalFocus: () => HTMLElement | null;
  onSent: (email: string) => void;
}) {
  const client = useQueryClient();
  const roles = useAssignableRoles();
  const [email, setEmail] = useState("");
  const [roleName, setRoleName] = useState<string>("Contributor");
  const [error, setError] = useState("");
  const choices = roleOptions.flatMap(([name, hint]) => {
    const role = roles.data?.roles.find((option) => option.name === name);
    return role ? [{ ...role, hint }] : [];
  });
  const role = choices.find((choice) => choice.name === roleName) ?? choices[0];
  const send = useMutation({
    mutationFn: async () => {
      const address = email.trim().toLowerCase();
      if (!z.email().safeParse(address).success)
        throw new Error("Please enter a valid email address.");
      const { users, invites } = await refreshDirectory();
      if (users.some((user) => user.email.toLowerCase() === address)) {
        throw new Error("A user with that email address already exists.");
      }
      if (invites.some((invite) => invite.email.toLowerCase() === address)) {
        throw new Error("A user with that email address was already invited.");
      }
      if (!role) throw new Error("Choose a role.");
      await sendInvite(address, role.id);
      return address;
    },
    onError: (e) =>
      setError(
        e instanceof AdminError && e.code === "USER_ALREADY_REGISTERED"
          ? "A user with that email address already exists."
          : e.message,
      ),
    onSuccess: async (address) => {
      await client.invalidateQueries({ queryKey: invitesKey });
      onSent(address);
    },
  });
  return (
    <StaffDialog
      title="Invite a new staff user"
      description="Send an invitation for a new person to create a staff account on your site, and select a role that matches what you’d like them to be able to do."
      testId="invite-user-modal"
      close={() => {
        if (!send.isPending) close();
      }}
      finalFocus={finalFocus}
    >
      <form
        noValidate
        className="mt-6 grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!send.isPending && role && directoryReady) send.mutate();
        }}
      >
        <label className="grid gap-2 text-sm font-semibold">
          Email address
          <Input
            type="email"
            autoComplete="off"
            className="staff-input"
            autoFocus
            placeholder="jamie@example.com"
            value={email}
            onValueChange={(value) => {
              setEmail(value);
              setError("");
            }}
          />
        </label>
        {roles.isPending && (
          <p role="status" className="text-sm text-gray-500">
            Loading roles…
          </p>
        )}
        {roles.error && <QueryError error={roles.error} retry={() => void roles.refetch()} />}
        {directoryError ? (
          <QueryError error={directoryError} retry={retryDirectory} />
        ) : (
          !directoryReady && (
            <p role="status" className="text-sm text-gray-500">
              Checking staff and invitations…
            </p>
          )
        )}
        {choices.length > 0 && (
          <fieldset className="grid gap-3">
            <legend className="mb-2 text-sm font-semibold">Role</legend>
            {choices.map((choice) => (
              <label key={choice.id} className="flex items-start gap-3 text-sm">
                <input
                  type="radio"
                  name="role"
                  value={choice.name}
                  checked={role?.id === choice.id}
                  aria-label={choice.name}
                  onChange={() => {
                    setRoleName(choice.name);
                    setError("");
                  }}
                  className="mt-1 size-4 accent-[#15171a]"
                />
                <span className="text-[13px] leading-[18px]">
                  <span className="block font-semibold">{choice.name}</span>
                  <span className="block text-gray-600">{choice.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose type="button" disabled={send.isPending} className="staff-button-outline">
            Close
          </DialogClose>
          <Button
            type="submit"
            className="staff-button-primary"
            disabled={send.isPending || !role || !directoryReady}
          >
            {send.isPending ? "Sending..." : error ? "Retry" : "Send invitation"}
          </Button>
        </div>
      </form>
    </StaffDialog>
  );
}

function ProfileDialog({
  user,
  staff,
  baseUrl,
  section,
  standalone,
  beforeLeave,
  close,
  finalFocus,
  onSection,
  onSlugChange,
}: {
  user: StaffUser;
  staff: StaffUser;
  baseUrl: string;
  section: ProfileTab;
  standalone: boolean;
  beforeLeave: RefObject<((next: string) => boolean) | null>;
  close: () => void;
  finalFocus: () => HTMLElement | null;
  onSection: (section: ProfileTab) => void;
  onSlugChange: (user: StaffUser) => void;
}) {
  const client = useQueryClient();
  const { administrator } = staffAccess(staff);
  const roles = useAssignableRoles(administrator);
  const [choice, setChoice] = useState<string | null>(null);
  const [original, setOriginal] = useState(() => readProfile(user));
  const [details, setDetails] = useState(original);
  const [savedComments, setSavedComments] = useState(user.comment_notifications);
  const [comments, setComments] = useState(savedComments);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const acceptedSlug = useRef(user.slug || user.id);
  const current = user.roles[0];
  const isOwner = current?.name === "Owner";
  const isSelf = staff.id === user.id;
  const editable = isSelf || !isOwner;
  const roleEditable = administrator && !isOwner && !isSelf;
  const options: Array<StaffRole & { hint?: string }> = roleOptions.flatMap(([name, hint]) => {
    const role = roles.data?.roles.find((option) => option.name === name);
    return role ? [{ ...role, hint }] : [];
  });
  if (current && !options.some(({ id }) => id === current.id)) {
    options.push(current);
  }
  const upload = useMutation({
    mutationFn: async ({ field, file }: { field: ProfileImageField; file: File }) => {
      const body = new FormData();
      body.append("file", file);
      const { images } = JSON.parse(await adminRequest("images/upload/", "POST", body)) as {
        images: Array<{ url: string }>;
      };
      if (!images[0]?.url) throw new Error("Could not upload the image.");
      return { field, url: images[0].url };
    },
    onSuccess: ({ field, url }) => change(field, url),
  });
  const save = useMutation({
    mutationFn: async (changes: Record<string, unknown>) => {
      const data = await adminRequest(
        "users/" + encodeURIComponent(user.id) + "/?include=roles",
        "PUT",
        {
          users: [{ id: user.id, ...changes }],
        },
      );
      return (JSON.parse(data) as { users: StaffUser[] }).users[0];
    },
    onSuccess: async (updated) => {
      const next = readProfile(updated);
      setOriginal(next);
      setDetails(next);
      setSavedComments(updated.comment_notifications);
      setComments(updated.comment_notifications);
      setChoice(null);
      if (updated.slug !== user.slug) {
        acceptedSlug.current = updated.slug;
        onSlugChange(updated);
      }
      client.setQueriesData<StaffUser[]>({ queryKey: staffKey }, (data) =>
        data?.map((row) => (row.id === updated.id ? updated : row)),
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: staffKey }),
        client.invalidateQueries({ queryKey: ["session"] }),
        client.invalidateQueries({ queryKey: ["admin", "author-choices"] }),
      ]);
    },
  });
  const selected = options.find(({ id }) => id === (choice ?? current?.id));
  const roleChange = roleEditable && selected && selected.id !== current?.id ? selected : undefined;
  const dirty = Boolean(
    roleChange ||
    comments !== savedComments ||
    profileFields.some((field) => details[field] !== original[field]),
  );
  const busy = save.isPending || upload.isPending;

  useEffect(() => {
    const allow = (next: string) => {
      const slug = staffProfileSlug(next.split("?")[0]);
      if (
        slug === encodeURIComponent(user.slug || user.id) ||
        slug === encodeURIComponent(acceptedSlug.current)
      )
        return true;
      return (
        !busy && (!dirty || window.confirm("Close this profile and discard your unsaved changes?"))
      );
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || busy) event.preventDefault();
    };
    beforeLeave.current = allow;
    window.addEventListener("beforeunload", warn);
    return () => {
      if (beforeLeave.current === allow) beforeLeave.current = null;
      window.removeEventListener("beforeunload", warn);
    };
  }, [beforeLeave, busy, dirty, user.id, user.slug]);

  function change(field: ProfileField, value: string, error?: string) {
    setDetails((before) => ({ ...before, [field]: value }));
    setErrors((before) => ({ ...before, [field]: error }));
    save.reset();
  }

  function submit() {
    if (!editable || busy || !dirty) return;
    const { changes, errors } = profileChanges(details, original);
    setErrors(errors);
    const firstError = profileFields.find((field) => errors[field]);
    if (firstError) {
      const next = profileSection(firstError);
      if (next !== section) onSection(next);
      else document.getElementById("staff-" + firstError)?.focus();
      return;
    }
    save.mutate({
      ...changes,
      ...(comments !== savedComments ? { comment_notifications: comments } : {}),
      ...(roleChange ? { roles: [{ id: roleChange.id }] } : {}),
    });
  }

  function requestClose() {
    if (!busy) close();
  }

  return (
    <StaffDialog
      title={user.name}
      description={current?.name}
      testId="user-detail-modal"
      close={requestClose}
      finalFocus={finalFocus}
      standalone={standalone}
    >
      <form
        noValidate
        className="mt-6 grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          {(["profile_image", "cover_image"] as const).map((field) => (
            <ProfileImage
              key={field}
              kind={field}
              value={details[field]}
              disabled={busy}
              editable={editable}
              onUpload={(file) => upload.mutate({ field, file })}
              onRemove={() => change(field, "")}
            />
          ))}
        </div>
        <Tabs
          value={section}
          onValueChange={(next) => {
            if (next === "profile" || next === "social-links" || next === "email-notifications")
              onSection(next);
          }}
        >
          <TabsList className="flex flex-wrap gap-x-5 border-b border-gray-200">
            <TabsTab
              value="profile"
              title="Profile"
              className="staff-tab aria-selected:border-[#15171a] aria-selected:text-[#15171a]"
            >
              Profile
            </TabsTab>
            <TabsTab
              value="social-links"
              title="Social Links"
              className="staff-tab aria-selected:border-[#15171a] aria-selected:text-[#15171a]"
            >
              Social Links
            </TabsTab>
            <TabsTab
              value="email-notifications"
              title="Email Notifications"
              className="staff-tab aria-selected:border-[#15171a] aria-selected:text-[#15171a]"
            >
              Email Notifications
            </TabsTab>
          </TabsList>
          <TabsPanel value="profile" className="grid gap-5 pt-5">
            <label className="grid gap-2 text-sm font-semibold">
              Email
              <Input className="staff-input bg-gray-50" value={user.email} readOnly />
            </label>
            {administrator && (
              <Select
                value={selected?.id ?? null}
                items={options.map(({ id, name }) => ({ value: id, label: name }))}
                onValueChange={(value) => {
                  setChoice(value);
                  save.reset();
                }}
              >
                <SelectLabel className="mb-2 block text-sm font-semibold">Role</SelectLabel>
                <SelectTrigger
                  disabled={!roleEditable || roles.isPending || busy}
                  data-testid="role-select"
                  className="staff-input flex w-full items-center justify-between"
                >
                  <SelectValue />
                  <ChevronDown size={16} aria-hidden />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-4rem)] rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
                  {options.map(({ id, name, hint }) => (
                    <SelectItem
                      key={id}
                      value={id}
                      label={name}
                      className="cursor-pointer rounded-md p-2 data-highlighted:bg-gray-100"
                    >
                      <span className="block text-sm font-semibold">{name}</span>
                      {hint && <span className="block text-xs text-gray-600">{hint}</span>}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {isOwner && (
              <p className="text-sm text-gray-600">This user is the owner of the site.</p>
            )}
            {roles.error && roleEditable && (
              <QueryError error={roles.error} retry={() => void roles.refetch()} />
            )}
            <PublicProfileFields
              section="profile"
              profile={details}
              baseUrl={baseUrl}
              disabled={!editable || busy}
              errors={errors}
              onChange={change}
              onSocialBlur={change}
            />
          </TabsPanel>
          <TabsPanel value="social-links" className="grid gap-5 pt-5">
            <PublicProfileFields
              section="social-links"
              profile={details}
              baseUrl={baseUrl}
              disabled={!editable || busy}
              errors={errors}
              onChange={change}
              onSocialBlur={change}
            />
          </TabsPanel>
          <TabsPanel value="email-notifications" className="grid gap-3 pt-5">
            <h3 className="text-sm font-medium uppercase tracking-wide text-gray-700">
              Engagement
            </h3>
            <div className="flex items-center justify-between gap-4 text-sm">
              <div>
                <label htmlFor="comment-notifications" className="font-medium">
                  Comments
                </label>
                <p id="comment-description" className="text-gray-500">
                  Every time a member comments on one of your posts
                </p>
              </div>
              <Switch
                id="comment-notifications"
                aria-describedby="comment-description"
                checked={comments === true}
                disabled={!editable || busy || comments === undefined}
                onCheckedChange={(checked) => {
                  setComments(checked);
                  save.reset();
                }}
                className="group flex h-4 w-7 shrink-0 items-center rounded-full bg-[#e2e4e6] p-0.5 aria-checked:bg-[#0b0c0d] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40"
              >
                <SwitchThumb className="block size-3 rounded-full bg-white shadow-xs transition-transform group-aria-checked:translate-x-3" />
              </Switch>
            </div>
          </TabsPanel>
        </Tabs>
        {upload.isPending && (
          <p role="status" className="text-sm text-gray-500">
            Uploading image…
          </p>
        )}
        {upload.error && (
          <p role="alert" className="text-sm text-red-700">
            {upload.error.message}
          </p>
        )}
        {save.error && (
          <p role="alert" className="text-sm text-red-700">
            {save.error.message}
          </p>
        )}
        {save.isSuccess && (
          <p role="status" className="sr-only">
            Profile saved.
          </p>
        )}
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-gray-200 bg-white pt-4 after:absolute after:-inset-x-6 after:top-full after:h-6 after:bg-white sm:after:-inset-x-8 sm:after:h-8">
          <Button
            type="button"
            disabled={busy}
            className="staff-button-outline"
            onClick={requestClose}
          >
            Close
          </Button>
          {editable && (
            <Button type="submit" className="staff-button-primary" disabled={!dirty || busy}>
              {save.isPending ? "Saving..." : save.isSuccess ? "Saved" : "Save"}
            </Button>
          )}
        </div>
      </form>
    </StaffDialog>
  );
}
