import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getAdmin } from "../api";
import { publicationQuery, type SettingsResponse } from "../publication-query";
import { useTiers } from "../tiers/api";
import type { Post } from "./content";

export interface NewsletterSend {
  slug: string;
  segment: string;
}

interface Newsletter {
  id: string;
  slug: string;
  name: string;
  status: "active" | "archived";
  visibility?: string;
  sender_email?: string | null;
  sort_order?: number;
}

const storageKey = "ghost-editor-draft-newsletters";
type DraftPick = { slug: string; updatedAt: number };

function readPicks(): Map<string, DraftPick> {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<
      string,
      DraftPick
    >;
    return new Map(
      Object.entries(parsed).filter(
        ([, pick]) => typeof pick?.slug === "string" && Number.isFinite(pick.updatedAt),
      ),
    );
  } catch {
    return new Map();
  }
}

function storePick(id: string, slug: string | undefined) {
  const picks = readPicks();
  if (picks.get(id)?.slug === slug) return;
  picks.delete(id);
  if (slug) picks.set(id, { slug, updatedAt: Date.now() });
  const recent = [...picks].sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, 100);
  try {
    if (recent.length) localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(recent)));
    else localStorage.removeItem(storageKey);
  } catch {
    // Storage can be unavailable. The pick still applies in this editor.
  }
}

function publishSettings({ settings }: SettingsResponse) {
  const read = (key: string) => settings.find((row) => row.key === key)?.value;
  const access = read("members_signup_access");
  const mode = read("editor_default_email_recipients");
  const filter = mode === "filter" ? read("editor_default_email_recipients_filter") : null;
  const useFilter = Boolean(filter && filter !== "none");
  return {
    available:
      (access === "all" || access === "invite" || access === "paid") &&
      (mode === "visibility" || mode === "filter"),
    defaultToEmail: mode === "visibility" || useFilter,
    filter: useFilter ? filter : null,
    paid: read("paid_members_enabled") === true,
  };
}

export function useNewsletterOptions(post: Post | undefined, enabled: boolean, staffId: string) {
  const draftId = post?.status === "draft" ? post.id : undefined;
  const [pick, setPick] = useState(() => ({
    draftId,
    slug: draftId ? readPicks().get(draftId)?.slug : undefined,
  }));
  if (pick.draftId !== draftId) {
    const unboundPick = !pick.draftId ? pick.slug : undefined;
    setPick({
      draftId,
      slug: draftId ? (readPicks().get(draftId)?.slug ?? unboundPick) : undefined,
    });
  }
  const settings = useQuery({
    ...publicationQuery(staffId),
    enabled,
    select: publishSettings,
    refetchOnWindowFocus: false,
  });
  const directory = useQuery({
    queryKey: ["admin", "editor-newsletters"],
    queryFn: () =>
      getAdmin<{
        newsletters: Newsletter[];
        meta?: { newsletter_delivery_enabled?: boolean };
      }>("newsletters/?limit=all"),
    enabled,
  });
  const tierDirectory = useTiers({ enabled });
  const newsletters = (directory.data?.newsletters ?? [])
    .filter(({ status }) => status === "active")
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const tiers = (tierDirectory.data ?? [])
    .filter(({ type }) => type === "paid")
    .sort((a, b) => Number(b.active) - Number(a.active));
  const defaultSlug = newsletters[0]?.slug;
  const selected = newsletters.find(({ slug }) => slug === pick.slug) ?? newsletters[0];
  const selectedSlug = selected?.slug;
  const directoryReady = enabled && directory.isSuccess && !directory.isFetching;

  useEffect(() => {
    if (draftId && directoryReady) {
      storePick(draftId, selectedSlug === defaultSlug ? undefined : selectedSlug);
    }
  }, [draftId, directoryReady, selectedSlug, defaultSlug]);

  function choose(slug: string) {
    const next = slug === defaultSlug ? undefined : slug;
    setPick({ draftId, slug: next });
    if (draftId) storePick(draftId, next);
  }

  return {
    newsletters,
    selected,
    tiers,
    directory,
    settings,
    tierDirectory,
    deliveryEnabled: directory.data?.meta?.newsletter_delivery_enabled === true,
    choose,
    forget: (id: string) => storePick(id, undefined),
  };
}

export type NewsletterOptions = ReturnType<typeof useNewsletterOptions>;

export function useDefaultEmailAddress() {
  return useQuery({
    queryKey: ["admin", "editor-default-email-address"],
    queryFn: async () => {
      const { settings } = await getAdmin<{ settings: { key: string; value: unknown }[] }>(
        "settings/",
      );
      const address = settings.find(({ key }) => key === "default_email_address")?.value;
      return typeof address === "string" ? address : null;
    },
  });
}

export const freeSegment = "status:free";
export const paidSegment = "status:-free";
function quoteSlug(slug: string) {
  return "'" + slug.replace(/['"]/g, "\\$&") + "'";
}

export function tierSegment(slug: string) {
  return "tier:" + quoteSlug(slug);
}

export function useRecipientCount(
  newsletter: Newsletter | undefined,
  segment: string,
  enabled: boolean,
) {
  const filter =
    newsletter && segment
      ? [
          "newsletters.slug:" + quoteSlug(newsletter.slug),
          "email_disabled:0",
          ...(newsletter.visibility === "paid" ? [paidSegment] : []),
          "(" + segment + ")",
        ].join("+")
      : undefined;
  return useQuery({
    queryKey: ["admin", "newsletter-recipient-count", filter],
    queryFn: async () => {
      const query = new URLSearchParams({ filter: filter!, order: "id", limit: "1", page: "1" });
      const { meta } = await getAdmin<{ meta: { pagination: { total: number } } }>(
        "members/?" + query,
      );
      return meta.pagination.total;
    },
    enabled: enabled && Boolean(filter),
  });
}

export type PreviewAudience = "free" | "paid" | "tier";
export type WebPreviewAudience = PreviewAudience | "anonymous";

function previewAudienceParams(audience: WebPreviewAudience, tier?: string) {
  const params: Record<string, string> = {
    member_status: audience === "tier" ? "paid" : audience,
  };
  if (audience === "tier" && tier) params.member_tier = tier;
  return params;
}

// The frame and both Share actions use the same article, without a newsletter parameter.
export function webPreviewUrl(url: string | null, audience: WebPreviewAudience, tier?: string) {
  // A missing tier must not turn a restricted choice into a general paid preview.
  if (!url || (audience === "tier" && !tier)) return null;
  const link = new URL(url, window.location.origin);
  link.search = new URLSearchParams(previewAudienceParams(audience, tier)).toString();
  return link.href;
}

export function emailPreviewParams(newsletter: string, audience: PreviewAudience, tier?: string) {
  return { newsletter, ...previewAudienceParams(audience, tier) };
}

export function useEmailPreview(
  post: Post | undefined,
  newsletter: Newsletter | undefined,
  audience: PreviewAudience,
  tier: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [
      "admin",
      "email-preview",
      post?.id,
      post?.updated_at,
      newsletter?.slug,
      audience,
      tier,
    ],
    queryFn: async () => {
      const query = new URLSearchParams(emailPreviewParams(newsletter!.slug, audience, tier));
      const { email_previews } = await getAdmin<{
        email_previews: { html: string; subject: string }[];
      }>("email_previews/posts/" + encodeURIComponent(post!.id) + "/?" + query);
      if (!email_previews[0]) throw new Error("The email preview could not be loaded.");
      return email_previews[0];
    },
    enabled: enabled && Boolean(post && newsletter && (audience !== "tier" || tier)),
    gcTime: 0,
  });
}
