import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import {
  Menu,
  MenuContent,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import {
  ArrowUpRight,
  ChartNoAxesColumn,
  Check,
  Eye,
  Image,
  ListFilter,
  Pen,
  Plus,
  Star,
  Tag,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { adminRequest, getAdmin } from "../api";
import { useWebAnalytics } from "../analytics/api";
import { formatCount } from "../analytics/chart";
import { postAnalyticsUrl } from "../analytics/newsletter-api";
import { postViews } from "../navigation";
import { staffAccess, type StaffUser } from "../staff-access";
import { readTag, tagsKey } from "../tags/api";
import { editorUrl, editorialResources, type EditorialType, type Post } from "./content";
import { PublishedDialog, publicationKey, type Publication } from "./publish";
import { useScheduleClock, type ScheduleClock } from "./schedule";

interface ListEntry extends Post {
  featured?: boolean;
  primary_tag?: { name: string } | null;
}

type EditorialList = Partial<Record<"posts" | "pages", ListEntry[]>> & {
  meta?: { pagination: { next: number | null } };
};

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const calendarDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const statusLabels = { draft: "Draft", scheduled: "Scheduled", published: "Published" };

function PostByline({ post }: { post: ListEntry }) {
  const authors = post.authors
    ?.map((author) => author.name)
    .filter(Boolean)
    .join(", ");
  const timestamp = post.status === "published" ? post.published_at : post.updated_at;
  const date = timestamp ? Date.parse(timestamp) : NaN;
  const minutes = Math.round((date - Date.now()) / 60000);
  const when = Number.isNaN(date)
    ? null
    : minutes === 0
      ? "a few seconds ago"
      : Math.abs(minutes) < 60
        ? relativeTime.format(minutes, "minute")
        : Math.abs(minutes) < 1440
          ? relativeTime.format(Math.round(minutes / 60), "hour")
          : calendarDate.format(date);

  const byline = [authors && `By ${authors}`, post.primary_tag && `in ${post.primary_tag.name}`]
    .filter(Boolean)
    .join(" - ");
  return (
    <span className="block truncate text-[13px] text-[#626971]">
      {byline}
      {byline && when && " - "}
      {when && <time dateTime={timestamp ?? undefined}>{when}</time>}
    </span>
  );
}

function PostRow({
  clock,
  post,
  type,
  contributor,
  analytics,
  visitors,
}: {
  clock?: ScheduleClock;
  post: ListEntry;
  type: EditorialType;
  contributor: boolean;
  analytics: boolean;
  visitors?: number;
}) {
  const offsite = contributor && post.status === "published";
  const href = offsite ? post.url : editorUrl(type, post.id);
  const target = offsite ? "_blank" : undefined;
  const details = postAnalyticsUrl(post.id);
  const thumbnail =
    "grid aspect-[16/10] w-20 shrink-0 place-items-center rounded-sm bg-black/[.07] text-[#797f86] lg:w-[100px]";
  const tones = {
    draft: "font-medium text-[#b81261]",
    scheduled: "font-medium text-[#007143]",
    published: "text-[#626971]",
  };

  return (
    <li
      data-testid="posts-list-item"
      className="group flex items-center gap-2 border-b border-black/[.08] lg:gap-4 lg:hover:bg-gray-50"
    >
      <a
        href={href}
        target={target}
        rel={offsite ? "noopener noreferrer" : undefined}
        data-testid="post-list-item-link"
        className="flex min-w-0 flex-1 items-start gap-4 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        {post.feature_image ? (
          <img
            className={thumbnail + " object-cover"}
            src={post.feature_image}
            alt=""
            loading="lazy"
          />
        ) : (
          <span className={thumbnail}>
            <Image size={16} strokeWidth={1.5} aria-hidden />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1 leading-[18px]">
          <span className="flex min-w-0 items-center gap-1 text-sm font-semibold">
            {post.featured && (
              <Star
                aria-label="Featured"
                role="img"
                size={14}
                className="shrink-0 fill-amber-500 text-amber-500"
              />
            )}
            <span className="truncate">{post.title}</span>
          </span>
          <PostByline post={post} />
          <span className={`truncate text-xs ${tones[post.status]}`}>
            {statusLabels[post.status]}
            {post.status === "scheduled" && post.published_at && clock && (
              <time dateTime={post.published_at} className="ml-2 text-[#626971]">
                {clock.list(post.published_at)}
              </time>
            )}
          </span>
        </span>
      </a>
      {visitors !== undefined && (
        <span className="hidden min-w-12 items-center justify-end gap-1.5 text-sm text-[#626971] sm:flex">
          {analytics ? (
            <a
              aria-label={`Visitors: ${formatCount(visitors)}`}
              href={`${details}/web`}
              className="flex items-center gap-1.5 hover:text-[#15171a]"
              title="Visitors"
            >
              <Eye size={16} strokeWidth={1.5} aria-hidden />
              <span className="tabular-nums">{formatCount(visitors)}</span>
            </a>
          ) : (
            <span
              aria-label={`Visitors: ${formatCount(visitors)}`}
              className="flex items-center gap-1.5"
              title="Visitors"
            >
              <Eye size={16} strokeWidth={1.5} aria-hidden />
              <span className="tabular-nums">{formatCount(visitors)}</span>
            </span>
          )}
        </span>
      )}
      <a
        href={analytics ? details : href}
        target={analytics ? undefined : target}
        rel={!analytics && offsite ? "noopener noreferrer" : undefined}
        aria-label={analytics ? "Post analytics" : `${offsite ? "View" : "Edit"} ${post.title}`}
        data-testid="post-list-item-action"
        className="grid size-8 shrink-0 place-items-center rounded-full text-[#626971] hover:bg-black/5 hover:text-inherit"
      >
        {analytics ? (
          <ChartNoAxesColumn size={15} strokeWidth={1.5} aria-hidden />
        ) : offsite ? (
          <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden />
        ) : (
          <Pen size={15} strokeWidth={1.5} aria-hidden />
        )}
      </a>
    </li>
  );
}

function StatusFilter({ plural, status }: { plural: string; status?: Post["status"] }) {
  const itemClass =
    "flex cursor-pointer items-center justify-between gap-3 rounded px-2 py-1.5 focus:bg-gray-100 focus:outline-hidden";
  return (
    <Menu>
      <MenuTrigger
        type="button"
        aria-label={status ? `Filter: ${statusLabels[status]}` : "Filter"}
        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] hover:bg-black/5 sm:px-3"
      >
        <ListFilter size={16} aria-hidden />
        <span className="hidden sm:inline">Filter</span>
      </MenuTrigger>
      <MenuContent
        align="end"
        sideOffset={4}
        className="z-30 min-w-36 rounded-md border border-black/10 bg-white p-1 text-[13px] shadow-lg"
      >
        <MenuRadioGroup
          value={status ?? "all"}
          onValueChange={(value) => {
            location.hash = `#/${plural}${value === "all" ? "" : `?type=${value}`}`;
          }}
        >
          <MenuRadioItem value="all" className={itemClass}>
            All {plural}
            <MenuItemIndicator>
              <Check size={14} aria-hidden />
            </MenuItemIndicator>
          </MenuRadioItem>
          {postViews.map((view) => (
            <MenuRadioItem key={view.status} value={view.status} className={itemClass}>
              {statusLabels[view.status]}
              <MenuItemIndicator>
                <Check size={14} aria-hidden />
              </MenuItemIndicator>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

export function Posts({
  staff,
  type,
  tag,
  status,
  siteTitle,
}: {
  staff: StaffUser;
  type: EditorialType;
  tag?: string | null;
  status?: Post["status"];
  siteTitle: string;
}) {
  const { plural, title } = editorialResources[type];
  const isPage = type === "page";
  const queryClient = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const publishedKey = publicationKey(type);
  const [publication, setPublication] = useState(() =>
    queryClient.getQueryData<Publication>(publishedKey),
  );
  const [page, setPage] = useState(1);
  const access = staffAccess(staff);
  const clock = useScheduleClock(staff.id);
  const { data: selectedTag } = useQuery({
    queryKey: [...tagsKey, "detail", tag],
    queryFn: () => readTag(tag!),
    enabled: !!tag && !access.ownPostsOnly,
    retry: false,
  });
  const filters = new URLSearchParams({
    limit: "30",
    page: String(page),
    include: isPage ? "authors,tags" : "authors,tags,email",
  });
  // The list only needs metadata. Skip the full Lexical documents.
  filters.set("formats", "mobiledoc");
  if (access.ownPostsOnly) filters.set("filter", "authors.id:" + staff.id);
  else if (tag) filters.set("filter", "tag:" + tag);
  else if (status) filters.set("filter", "status:" + status);
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["admin", plural, staff.id, filters.toString()],
    queryFn: () => getAdmin<EditorialList>(plural + "/?" + filters),
  });
  const entries = data?.[plural];
  const next = data?.meta?.pagination.next;
  const web = useWebAnalytics(staff.id);
  const webEnabled = Boolean(web.data?.enabled && web.data.stats);
  const postUuids = (entries ?? [])
    .filter((post) => post.status === "published" && post.uuid)
    .map((post) => post.uuid)
    .sort();
  const counts = useQuery({
    queryKey: ["admin", "analytics", "visitor-counts", staff.id, postUuids],
    enabled: webEnabled && postUuids.length > 0,
    retry: false,
    queryFn: async () => {
      const response: { stats: [{ data: { visitor_counts: Record<string, number> } }] } =
        JSON.parse(await adminRequest("stats/posts-visitor-counts/", "POST", { postUuids }));
      return response.stats[0].data.visitor_counts;
    },
  });

  useEffect(() => {
    queryClient.removeQueries({ queryKey: publicationKey(type), exact: true });
  }, [queryClient, type]);

  return (
    <main data-testid={`${plural}-page`} className="min-w-0 flex-1 px-4 py-5 sm:px-10 sm:py-7">
      <header className="flex items-center justify-between gap-4 pb-5">
        <h1 ref={heading} tabIndex={-1} className="text-[15px] font-semibold">
          {title}
        </h1>
        <div className="flex shrink-0 items-center gap-2 sm:gap-4">
          {!access.ownPostsOnly && !tag && <StatusFilter plural={plural} status={status} />}
          <a
            href={editorUrl(type)}
            aria-label={`New ${type}`}
            className="inline-flex size-8 items-center justify-center gap-2 rounded-full bg-[#15171a] text-sm font-semibold text-white hover:bg-black sm:w-auto sm:px-4"
          >
            <Plus size={16} aria-hidden />
            <span className="hidden sm:inline">New {type}</span>
          </a>
        </div>
      </header>
      {status && (
        <div className="mb-4 flex rounded-lg bg-gray-50 p-2 text-[13px]">
          <div className="flex items-center divide-x divide-gray-200 rounded-md border border-gray-200 bg-white">
            <span className="px-2.5">Status</span>
            <span className="px-2.5 text-gray-500">is</span>
            <span className="px-2.5">{statusLabels[status]}</span>
            <a
              href={`#/${plural}/`}
              aria-label="Clear status filter"
              className="p-1.5 text-gray-500 hover:bg-gray-100"
            >
              <X size={14} aria-hidden />
            </a>
          </div>
        </div>
      )}
      {tag && !access.ownPostsOnly && (
        <div className="mb-4 flex rounded-lg bg-gray-50 p-2 text-[13px]">
          <div className="flex min-w-0 items-center divide-x divide-gray-200 rounded-md border border-gray-200 bg-white">
            <span className="flex items-center gap-1.5 px-2">
              <Tag size={15} aria-hidden /> Tag
            </span>
            <span className="px-2.5 text-gray-500">is</span>
            <span className="truncate px-2.5">{selectedTag?.name ?? tag}</span>
            <a
              href="#/posts"
              aria-label={`Clear tag filter ${selectedTag?.name ?? tag}`}
              className="p-1.5 text-gray-500 hover:bg-gray-100"
            >
              <X size={14} aria-hidden />
            </a>
          </div>
        </div>
      )}
      <div data-testid={isPage ? "posts-list" : "post-list"}>
        {(isPending || (isFetching && !entries?.length)) && (
          <p role="status" className="py-6 text-sm text-gray-500">
            Loading {plural}…
          </p>
        )}
        {error && (
          <p role="alert" className="py-6 text-sm text-red-700">
            {error.message}{" "}
            <Button type="button" className="underline" onClick={() => void refetch()}>
              Retry
            </Button>
          </p>
        )}
        {!error && !isFetching && entries?.length === 0 && (
          <div className="grid justify-items-center gap-4 py-20">
            <h2 className="text-center text-base font-semibold">
              {tag || status
                ? `No ${plural} match the current filter`
                : isPage
                  ? "Tell the world about yourself."
                  : "Start creating content."}
            </h2>
            <a
              className="rounded-full border border-black/10 px-3 py-1.5 text-[13px] font-semibold hover:bg-black/5"
              href={tag || status ? `#/${plural}/` : editorUrl(type)}
            >
              {tag || status
                ? `Show all ${plural}`
                : isPage
                  ? "Create a new page"
                  : "Write a new post"}
            </a>
          </div>
        )}
        <ul
          data-testid={isPage ? undefined : "posts-list"}
          className={entries?.length ? "lg:border-t lg:border-black/10" : undefined}
        >
          {entries?.map((post) => (
            <PostRow
              key={post.id}
              clock={clock}
              post={post}
              type={type}
              contributor={access.contributor}
              analytics={
                (webEnabled || !!post.email) &&
                !isPage &&
                access.administrator &&
                post.status === "published"
              }
              visitors={
                webEnabled && counts.data && post.status === "published"
                  ? (counts.data[post.uuid] ?? 0)
                  : undefined
              }
            />
          ))}
        </ul>
      </div>
      {(page > 1 || next) && (
        <nav
          aria-label={isPage ? "Pages pagination" : "Posts pages"}
          className="mt-5 flex gap-3 text-sm"
        >
          <Button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button type="button" disabled={!next} onClick={() => next && setPage(next)}>
            Next
          </Button>
        </nav>
      )}
      <PublishedDialog
        clock={clock}
        type={type}
        siteTitle={siteTitle}
        post={publication}
        onClose={() => setPublication(undefined)}
        finalFocus={() => heading.current}
      />
    </main>
  );
}
