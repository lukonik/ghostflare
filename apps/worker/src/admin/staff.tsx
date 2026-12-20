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
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ChevronDown, UserRound } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { AdminError, adminRequest, getAdmin } from "./api";
import { staffAccess, type StaffRole, type StaffUser } from "./staff-access";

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

function staffPath(tab: string, detail?: "invite" | { slug: string }) {
  const route =
    detail === "invite"
      ? "/invite"
      : detail?.slug === "invite"
        ? "/profile/invite"
        : detail
          ? "/" + encodeURIComponent(detail.slug)
          : "";
  return (
    "/settings/staff" + route + (tab === "administrators" ? "" : "?tab=" + encodeURIComponent(tab))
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
  children,
}: {
  title: string;
  description?: string;
  testId: string;
  close: () => void;
  finalFocus: () => HTMLElement | null;
  children: ReactNode;
}) {
  const profile = testId === "user-detail-modal";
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

export function StaffPanel({ staff, path }: { staff: StaffUser; path: string }) {
  const [pathname, search] = path.split("?");
  const requested = new URLSearchParams(search).get("tab");
  const { administrator } = staffAccess(staff);
  const tabs = staffTabs.filter(([key]) => administrator || key !== "invited");
  const tab = tabs.some(([key]) => key === requested) ? requested! : "administrators";
  const detail = pathname.slice("/settings/staff".length).replace(/^\/|\/$/g, "");
  const showInvite = detail === "invite";
  const [notice, setNotice] = useState<{ title: string; detail?: string }>();
  const inviteButton = useRef<HTMLButtonElement>(null);
  const usersQuery = useQuery({
    queryKey: [...staffKey, staff.id],
    queryFn: ({ signal }) => loadDirectory("users", { include: "roles" }, signal),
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
  const profileSlug = detail === "profile/invite" ? "invite" : detail;
  const selected = users.find((user) => encodeURIComponent(user.slug || user.id) === profileSlug);
  const close = () => {
    location.hash = staffPath(tab);
  };
  const finalFocus = () =>
    document.getElementById("staff-user-" + selected?.id) ?? inviteButton.current;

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
        {owner && <StaffRow user={owner} owner edit={administrator} tab={tab} />}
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
                      <StaffRow key={user.id} user={user} edit={administrator} tab={tab} />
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
      {detail &&
        !showInvite &&
        !usersQuery.isPending &&
        !usersQuery.error &&
        (selected && administrator ? (
          <RoleDialog key={selected.id} user={selected} close={close} finalFocus={finalFocus} />
        ) : (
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
      <Avatar />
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

function Avatar() {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-500">
      <UserRound size={19} aria-hidden />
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

function RoleDialog({
  user,
  close,
  finalFocus,
}: {
  user: StaffUser;
  close: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const client = useQueryClient();
  const roles = useAssignableRoles();
  const [choice, setChoice] = useState<string | null>(null);
  const current = user.roles[0];
  const isOwner = current?.name === "Owner";
  const options: Array<StaffRole & { hint?: string }> = roleOptions.flatMap(([name, hint]) => {
    const role = roles.data?.roles.find((option) => option.name === name);
    return role ? [{ ...role, hint }] : [];
  });
  if (current && !options.some(({ id }) => id === current.id)) {
    options.push(current);
  }
  const save = useMutation({
    mutationFn: async (role: StaffRole) => {
      const data = await adminRequest(
        "users/" + encodeURIComponent(user.id) + "/?include=roles",
        "PUT",
        {
          users: [{ id: user.id, roles: [{ id: role.id }] }],
        },
      );
      return (JSON.parse(data) as { users: StaffUser[] }).users[0];
    },
    onSuccess: async (updated) => {
      client.setQueriesData<StaffUser[]>({ queryKey: staffKey }, (data) =>
        data?.map((row) => (row.id === updated.id ? updated : row)),
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: staffKey }),
        client.invalidateQueries({ queryKey: ["session"] }),
      ]);
    },
  });
  const selected = options.find(({ id }) => id === (choice ?? current?.id));
  return (
    <StaffDialog
      title={user.name}
      description={current?.name}
      testId="user-detail-modal"
      close={() => {
        if (!save.isPending) close();
      }}
      finalFocus={finalFocus}
    >
      <form
        className="mt-6 grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (selected && selected.id !== current?.id && !isOwner && !save.isPending)
            save.mutate(selected);
        }}
      >
        <label className="grid gap-2 text-sm font-semibold">
          Full name
          <Input className="staff-input bg-gray-50" value={user.name} readOnly />
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          Email address
          <Input className="staff-input bg-gray-50" value={user.email} readOnly />
        </label>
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
            disabled={isOwner || roles.isPending || save.isPending}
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
        {isOwner && <p className="text-sm text-gray-600">This user is the owner of the site.</p>}
        {roles.error && !isOwner && (
          <QueryError error={roles.error} retry={() => void roles.refetch()} />
        )}
        {save.error && (
          <p role="alert" className="text-sm text-red-700">
            {save.error.message}
          </p>
        )}
        {save.isSuccess && (
          <p role="status" className="sr-only">
            Role saved.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <DialogClose type="button" disabled={save.isPending} className="staff-button-outline">
            Close
          </DialogClose>
          {!isOwner && (
            <Button
              type="submit"
              className="staff-button-primary"
              disabled={!selected || selected.id === current?.id || save.isPending}
            >
              {save.isPending ? "Saving..." : save.isSuccess ? "Saved" : "Save"}
            </Button>
          )}
        </div>
      </form>
    </StaffDialog>
  );
}
