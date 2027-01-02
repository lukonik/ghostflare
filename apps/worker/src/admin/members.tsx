import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ChevronRight, Search, UserRoundPlus } from "lucide-react";
import { useState } from "react";
import { adminRequest, getAdmin } from "./api";
import { MemberActions } from "./member-actions";
import { readNewsletters } from "./newsletter-pages";
import type { TierReference } from "./tiers/api";
import { MemberSubscriptions, type Subscription } from "./tiers/complimentary";

type Newsletter = { id: string; name: string; description: string | null };
type Member = {
  id: string;
  uuid: string;
  email: string;
  name: string | null;
  status: "free" | "comped" | "paid";
  tiers?: TierReference[];
  subscriptions: Subscription[];
  created_at: string;
  newsletters: Newsletter[];
};
type Result = { members: Member[]; meta: { pagination: { total: number; next: number | null } } };

function Avatar({ member }: { member: Member }) {
  const initials =
    member.name
      ?.trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join("") || member.email.slice(0, 2);
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-full bg-sky-100 text-xs font-semibold text-sky-900"
    >
      {initials.toUpperCase()}
    </span>
  );
}

function ReadError({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="my-6 text-sm">
      Couldn’t load member information.{" "}
      <Button className="underline" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}

// Keep contact details out of the shared query cache after the staff member
// leaves this screen. Always read the current account before showing choices.
function MemberDetails({ id }: { id: string }) {
  const client = useQueryClient();
  const queryKey = ["member", id];
  const endpoint = `members/${encodeURIComponent(id)}/?include=tiers`;
  const detail = useQuery({
    queryKey,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const [
        {
          members: [member],
        },
        { newsletters },
      ] = await Promise.all([
        getAdmin<{ members: Member[] }>(endpoint, signal),
        readNewsletters<Newsletter>("member", signal),
      ]);
      return { member, newsletters };
    },
  });
  if (detail.isError) return <ReadError retry={() => void detail.refetch()} />;
  if (!detail.data) return <p role="status">Loading member…</p>;
  const { member, newsletters } = detail.data;
  const title = member.name || member.email;
  const date = new Date(member.created_at).toLocaleDateString("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  return (
    <>
      <header className="flex h-8 items-center justify-between gap-2">
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-2 text-[15px] font-medium"
        >
          <a href="#/members" className="text-gray-500 hover:text-black">
            Members
          </a>
          <ChevronRight aria-hidden size={14} className="shrink-0 text-gray-500" />
          <span className="truncate">{title}</span>
        </nav>
        {member.id === id && (
          <MemberActions
            key={JSON.stringify([member.uuid, member.email, member.name])}
            member={member}
          />
        )}
      </header>
      <h1 className="mt-5 flex items-center gap-3 text-[28px] font-semibold tracking-tight">
        <Avatar member={member} />
        <span className="break-all">{title}</span>
      </h1>
      <h2 className="mt-9 border-b border-black/[.08] pb-2 font-semibold">Signup info</h2>
      <p className="mt-3 flex items-center gap-2 text-xs">
        <UserRoundPlus size={16} aria-hidden className="text-gray-500" />
        <span className="text-gray-500">Created —</span>{" "}
        <time dateTime={member.created_at}>{date}</time>
      </p>
      <div
        className="my-8 grid gap-5 rounded-xl border border-black/10 p-6 lg:grid-cols-2"
        data-testid="member-detail-form"
      >
        <label className="flex flex-col gap-1.5 font-medium">
          Name
          <input className="staff-input" readOnly value={member.name ?? ""} />
        </label>
        <label className="flex flex-col gap-1.5 font-medium">
          Email
          <input className="staff-input" readOnly value={member.email} />
        </label>
      </div>
      <MemberSubscriptions
        subscriptions={member.subscriptions}
        tiers={member.tiers ?? []}
        status={member.status}
        save={async (tierId) => {
          const {
            members: [saved],
          } = JSON.parse(
            await adminRequest(endpoint, "PUT", {
              members: [{ tiers: tierId ? [{ id: tierId }] : [] }],
            }),
          ) as { members: Member[] };
          if (!saved) throw new Error("Couldn’t update the member’s subscription.");
          client.setQueryData(queryKey, { member: saved, newsletters });
          void client.invalidateQueries({ queryKey: ["members"] });
        }}
      />
      <section aria-labelledby="member-newsletters-heading" data-testid="member-newsletters-field">
        <h2 id="member-newsletters-heading" className="mb-3 font-semibold">
          Newsletters
        </h2>
        <ul className="divide-y divide-black/[.08] rounded-xl border border-black/10 px-6 py-3">
          {newsletters.map((newsletter) => {
            const subscribed = member.newsletters.some((item) => item.id === newsletter.id);
            return (
              <li key={newsletter.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0 break-words">
                  <div className="text-sm font-medium">{newsletter.name}</div>
                  {newsletter.description && (
                    <p className="text-sm text-gray-500">{newsletter.description}</p>
                  )}
                </div>
                <span
                  role="switch"
                  aria-readonly="true"
                  aria-checked={subscribed}
                  aria-label={`Subscribe to ${newsletter.name}`}
                  className="flex h-5 w-9 shrink-0 items-center rounded-full bg-gray-200 p-0.5 aria-checked:justify-end aria-checked:bg-black"
                >
                  <span className="size-4 rounded-full bg-white shadow-sm" />
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-sm text-gray-500">
          Members can change these preferences in their account.
        </p>
      </section>
    </>
  );
}

function MemberList() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const listing = useQuery({
    queryKey: ["members", search, page],
    gcTime: 0,
    queryFn: () =>
      getAdmin<Result>("members/?" + new URLSearchParams({ page: String(page), search })),
  });
  const { members, meta } = listing.data ?? {};
  return (
    <>
      <header className="mb-4 flex h-8 items-center justify-between gap-3">
        <h1 className="text-[15px] font-semibold">
          Members{" "}
          <span className="ml-1 text-sm font-normal text-gray-500">{meta?.pagination.total}</span>
        </h1>
        <label className="relative min-w-0">
          <Search size={15} aria-hidden className="absolute top-2 left-3 text-gray-500" />
          <input
            type="search"
            aria-label="Search members"
            className="staff-input w-full max-w-56 pl-9"
            placeholder="Search members"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </header>
      {listing.isError ? (
        <ReadError retry={() => void listing.refetch()} />
      ) : !members ? (
        <p role="status">Loading members…</p>
      ) : (
        <>
          <table className="w-full table-fixed text-left">
            <thead className="text-gray-500">
              <tr className="border-b border-black/[.08]">
                <th className="h-9 font-normal">Member</th>
                <th className="hidden w-28 font-normal sm:table-cell">Status</th>
                <th className="hidden w-24 font-normal lg:table-cell">Open rate</th>
                <th className="hidden w-32 font-normal lg:table-cell">Location</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr
                  key={member.id}
                  className="relative border-b border-black/[.08] hover:bg-gray-50"
                >
                  <td className="py-4">
                    <a
                      className="flex items-center gap-3 after:absolute after:inset-0"
                      href={`#/members/${member.id}?back=%2Fmembers`}
                    >
                      <Avatar member={member} />
                      <span className="min-w-0">
                        {member.name && (
                          <span className="block truncate text-sm font-medium">{member.name}</span>
                        )}
                        <span
                          className={
                            member.name
                              ? "block truncate text-gray-500"
                              : "block truncate font-medium"
                          }
                        >
                          {member.email}
                        </span>
                      </span>
                    </a>
                  </td>
                  <td className="hidden sm:table-cell">
                    {member.status === "comped"
                      ? "Complimentary"
                      : member.status === "paid"
                        ? "Paid"
                        : "Free"}
                  </td>
                  <td className="hidden text-gray-500 lg:table-cell">N/A</td>
                  <td className="hidden text-gray-500 lg:table-cell">Unknown</td>
                </tr>
              ))}
            </tbody>
          </table>
          {members.length === 0 && (
            <p className="py-6 text-center text-gray-500">No members found.</p>
          )}
          {(page > 1 || meta?.pagination.next) && (
            <nav aria-label="Member pages" className="mt-5 flex justify-end gap-3">
              <Button
                className="staff-button-outline"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                className="staff-button-outline"
                disabled={!meta?.pagination.next}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </>
  );
}

export function Members({ screen }: { screen: string }) {
  const id = screen.split("/")[2];
  return (
    <main className="min-w-0 flex-1 px-5 py-7 text-[13px] lg:pr-10 lg:pl-8">
      {id ? <MemberDetails key={id} id={id} /> : <MemberList />}
    </main>
  );
}
