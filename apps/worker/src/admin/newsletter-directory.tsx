import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Check, ChevronDown, Menu, Mail, MailPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { getAdmin } from "./api";
import { AddNewsletter } from "./add-newsletter";

type Status = "active" | "archived";
type Tab = Status | "newsletters" | "transactional";
const directory = z.object({
  newsletters: z.array(
    z.object({
      id: z.string(),
      status: z.enum(["active", "archived"]),
      name: z.string(),
      description: z.string().nullable(),
      count: z.object({ active_members: z.number(), posts: z.number() }),
    }),
  ),
});
type DirectoryProps = {
  staffId: string;
  screen: string;
  enabled: boolean;
  busy: boolean;
};

const statuses = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
] as const;

const action = "publication-action mt-0! text-[13px]! font-medium!";
const tabClass =
  "shrink-0 border-b border-transparent py-2 text-[13px] leading-5 font-medium text-[#888e92] focus-visible:outline-2 focus-visible:outline-black/35 aria-selected:border-[#15171a] aria-selected:text-[#15171a]";
const detail = "mt-0.5 block text-[12.25px] leading-tight text-[#888e92]";

function StatusFilter({ status, onChange }: { status: Status; onChange: (value: Status) => void }) {
  return (
    <Select
      value={status}
      items={[...statuses]}
      onValueChange={(value) => value && onChange(value)}
    >
      <SelectTrigger
        data-testid="newsletters-filter"
        aria-label="Newsletter status"
        className="flex h-7 items-center gap-1 rounded-md px-2 text-[12.25px] hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-black/15"
      >
        <SelectValue />
        <ChevronDown aria-hidden size={14} className="text-[#888e92]" />
      </SelectTrigger>
      <SelectContent className="z-40 min-w-28 rounded-lg border border-black/5 bg-white p-1 text-sm shadow-md">
        {statuses.map(({ value, label }) => (
          <SelectItem
            key={value}
            value={value}
            label={label}
            className="relative flex cursor-pointer rounded-md py-1.5 pr-8 pl-2 outline-none data-highlighted:bg-[#f7f7f8]"
          >
            {label}
            <SelectItemIndicator className="absolute right-2">
              <Check size={14} aria-hidden />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function NewsletterList({ staffId, status }: { staffId: string; status: Status }) {
  const query = useQuery({
    queryKey: ["admin", "newsletter-directory", staffId],
    queryFn: async ({ signal }) => {
      const response = await getAdmin<unknown>(
        "newsletters/?include=count.active_members%2Ccount.posts&limit=all",
        signal,
      );
      // A staff role change can leave the ordinary list readable without counts.
      const result = directory.safeParse(response);
      if (!result.success) throw new Error("Could not read the newsletter directory.");
      return result.data;
    },
    retry: false,
  });
  if (query.isPending)
    return (
      <p role="status" className="py-5 text-center">
        Loading newsletters…
      </p>
    );
  if (query.isError)
    return (
      <p role="alert" className="py-4 text-sm text-red-700">
        {query.error.message}{" "}
        <Button type="button" className="underline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </p>
    );
  const rows = query.data.newsletters.filter((row) => row.status === status);
  if (!rows.length)
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-[12.25px] text-[#888e92]">
        <Mail size={28} strokeWidth={1} aria-hidden />
        No newsletters found.
      </div>
    );
  return (
    <ul className="divide-y divide-black/10">
      {rows.map(({ id, name, description, count }) => (
        <li key={id} className="flex items-center py-3 text-[13px] leading-5">
          {status === "active" && (
            <span className="w-10 shrink-0 text-[#9ca1a5]">
              <Menu size={16} aria-hidden />
            </span>
          )}
          <div className="min-w-0 grow pr-6 wrap-anywhere">
            <span className="font-medium">{name}</span>
            <span className={detail}>{description || "No description"}</span>
          </div>
          <div className="hidden min-w-[114px] pr-6 md:block">
            <span>{count.active_members.toLocaleString("en-US")}</span>
            <span className={detail}>Subscribers</span>
          </div>
          <div className="hidden min-w-[114px] pr-6 md:block">
            <span>{count.posts.toLocaleString("en-US")}</span>
            <span className={detail}>Delivered</span>
          </div>
          <Button
            type="button"
            className={action}
            disabled
            title="Newsletter editing is unavailable"
          >
            Edit
          </Button>
        </li>
      ))}
    </ul>
  );
}

function EmailSettings({
  staffId,
  screen,
  enabled,
  busy,
  automations,
}: DirectoryProps & { automations: boolean }) {
  const id = automations ? "emails" : "newsletters";
  const add = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<Tab>(
    automations ? (enabled ? "newsletters" : "transactional") : "active",
  );
  const [filter, setFilter] = useState<Status>("active");
  // With Automations the group stays mounted. Restoring sending brings
  // back the tab without moving the Owner away from Email design.
  useEffect(() => {
    if (!enabled) setTab("transactional");
  }, [enabled]);
  useEffect(() => {
    if (screen === "/settings/emails" || screen === "/settings/newsletters") {
      document.getElementById(id)?.scrollIntoView({ block: "center" });
    }
  }, [id, screen]);
  const selected = enabled ? tab : "transactional";
  const showNewsletters = selected !== "transactional";

  return (
    <section
      id={id}
      data-testid={id}
      className="publication-card mt-4 -mx-2 font-['Koenig_Inter',sans-serif] sm:mx-0"
    >
      <header className="flex items-center justify-between gap-3">
        <h3 className="text-sm leading-[18px] font-semibold sm:text-[15px]">
          {automations ? "Newsletters & automation emails" : "Newsletters"}
        </h3>
        {showNewsletters && (
          <Button
            type="button"
            className={action + " -mt-1.5! -mb-1.5 shrink-0 max-sm:-mr-3"}
            ref={add}
            disabled={busy}
            onClick={() => {
              location.hash = "/settings/newsletters/new";
            }}
          >
            Add newsletter
          </Button>
        )}
      </header>
      <p className="mt-2 text-sm leading-[21px] max-sm:max-w-[275px] sm:mt-1">
        {automations
          ? "Manage newsletters and design automation emails."
          : "Edit details and customize your design"}
      </p>
      <Tabs<Tab>
        className="mt-6"
        activation="automatic"
        value={selected}
        onValueChange={(value) => value && setTab(value)}
      >
        <div className="flex items-center justify-between border-b border-[#e2e4e6]">
          <TabsList
            aria-label={automations ? "Email" : "Newsletters"}
            className="-mb-px flex gap-5"
          >
            {automations ? (
              <>
                {enabled && (
                  <TabsTab className={tabClass} value="newsletters">
                    Newsletters
                  </TabsTab>
                )}
                <TabsTab className={tabClass} value="transactional">
                  Automation emails
                </TabsTab>
              </>
            ) : (
              statuses.map(({ value, label }) => (
                <TabsTab key={value} className={tabClass} value={value}>
                  {label}
                </TabsTab>
              ))
            )}
          </TabsList>
          {automations && showNewsletters && <StatusFilter status={filter} onChange={setFilter} />}
        </div>
        {showNewsletters ? (
          <TabsPanel key={selected} value={selected}>
            <NewsletterList
              staffId={staffId}
              status={selected === "newsletters" ? filter : selected}
            />
          </TabsPanel>
        ) : (
          <TabsPanel value="transactional">
            <div
              className="flex items-center gap-3 py-3 text-[13px] leading-5"
              data-testid="automations-transactional-row"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f5f5f6] text-[#888e92]">
                <MailPlus size={20} aria-hidden />
              </span>
              <div className="grow">
                <span className="font-medium">Email design</span>
                <span className={detail}>Customize the appearance of automation emails</span>
              </div>
              <Button type="button" className={action} disabled title="Email design is unavailable">
                Edit
              </Button>
            </div>
          </TabsPanel>
        )}
      </Tabs>
      {screen === "/settings/newsletters/new" && enabled && (
        <AddNewsletter
          staffId={staffId}
          finalFocus={add}
          onClose={() => {
            location.hash = "/settings/" + id;
          }}
        />
      )}
    </section>
  );
}

export function NewsletterDirectory(props: DirectoryProps) {
  const config = useQuery({
    queryKey: ["admin", "email-config", props.staffId],
    queryFn: async ({ signal }) => {
      const { config } = await getAdmin<{ config: { labs?: { automations?: boolean } } }>(
        "config/",
        signal,
      );
      return config.labs?.automations === true;
    },
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  if (config.isPending) return null;
  if (config.data === undefined)
    return (
      <p className="mt-4 text-sm text-red-700" role="alert">
        {config.error.message}{" "}
        <Button type="button" className="underline" onClick={() => void config.refetch()}>
          Retry
        </Button>
      </p>
    );
  const automations = config.data;
  if (!automations && !props.enabled) return null;
  return <EmailSettings {...props} key={String(automations)} automations={automations} />;
}
