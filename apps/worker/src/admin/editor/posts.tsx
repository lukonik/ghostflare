import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ChevronRight, FileText, Image, Pen, Plus, Tag, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getAdmin } from "../api";
import { staffAccess, type StaffUser } from "../staff-access";
import { readTag, tagsKey } from "../tags/api";
import { editorUrl, editorialResources, type EditorialType, type Post } from "./content";
import { PublishedDialog, publicationKey, type Publication } from "./publish";
import { formatSchedule } from "./schedule";

type EditorialList = Partial<Record<"posts" | "pages", Post[]>> & {
  meta?: { pagination: { next: number | null } };
};

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const calendarDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function PageByline({ post }: { post: Post }) {
  const authors = post.authors
    ?.map((author) => author.name)
    .filter(Boolean)
    .join(", ");
  const timestamp = post.status === "draft" ? post.updated_at : post.published_at;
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

  return (
    <span className="block truncate text-[13px] text-gray-500">
      {authors && `By ${authors}`}
      {authors && when && " - "}
      {when && <time dateTime={timestamp ?? undefined}>{when}</time>}
    </span>
  );
}

export function Posts({
  staff,
  type,
  navigationToggle,
  tag,
  siteTitle,
}: {
  staff: StaffUser;
  type: EditorialType;
  navigationToggle?: ReactNode;
  tag?: string | null;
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
  const { data: selectedTag } = useQuery({
    queryKey: [...tagsKey, "detail", tag],
    queryFn: () => readTag(tag!),
    enabled: !!tag && !access.ownPostsOnly,
    retry: false,
  });
  const filters = new URLSearchParams({ limit: "30", page: String(page), include: "authors" });
  // Pages default to full Lexical documents. The list only needs metadata.
  if (isPage) filters.set("formats", "mobiledoc");
  if (access.ownPostsOnly) filters.set("filter", "authors.id:" + staff.id);
  else if (tag) filters.set("filter", "tag:" + tag);
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["admin", plural, staff.id, filters.toString()],
    queryFn: () => getAdmin<EditorialList>(plural + "/?" + filters),
  });
  const entries = data?.[plural];
  const next = data?.meta?.pagination.next;

  useEffect(() => {
    queryClient.removeQueries({ queryKey: publicationKey(type), exact: true });
  }, [queryClient, type]);

  return (
    <main
      className={
        isPage ? "min-w-0 flex-1 px-4 py-5 sm:px-10 sm:py-7" : "min-w-0 flex-1 px-6 py-8 sm:px-10"
      }
    >
      <header className="flex items-center justify-between gap-4 pb-5">
        <div className="flex items-center gap-2">
          {navigationToggle}
          <h1
            ref={heading}
            tabIndex={-1}
            className={isPage ? "text-base font-semibold" : "text-3xl font-bold tracking-tight"}
          >
            {title}
          </h1>
        </div>
        <a
          href={editorUrl(type)}
          aria-label={isPage ? "New page" : undefined}
          className={
            isPage
              ? "inline-flex h-8 items-center gap-2 rounded-full bg-[#15171a] px-2.5 text-sm font-semibold text-white hover:bg-black sm:px-4"
              : "rounded-lg bg-[#15171a] px-4 py-2 text-sm font-semibold text-white hover:bg-black"
          }
        >
          {isPage ? (
            <>
              <Plus size={14} aria-hidden />
              <span className="hidden sm:inline">New page</span>
            </>
          ) : (
            "New post"
          )}
        </a>
      </header>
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
      <div data-testid={isPage ? "posts-list" : "post-list"} className="border-t border-black/10">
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
        {!isFetching &&
          entries?.length === 0 &&
          (isPage && page === 1 ? (
            <div className="grid justify-items-center gap-4 py-20">
              <h2 className="text-xl font-semibold">Tell the world about yourself.</h2>
              <a className="text-sm font-semibold underline" href={editorUrl(type)}>
                Create a new page
              </a>
            </div>
          ) : (
            <p className="py-6 text-sm text-gray-500">No {plural} yet.</p>
          ))}
        <ul className="divide-y divide-black/10">
          {entries?.map((post) => (
            <li key={post.id} data-testid="posts-list-item">
              <a
                href={
                  access.contributor && post.status === "published"
                    ? post.url
                    : editorUrl(type, post.id)
                }
                data-testid="post-list-item-link"
                className="flex items-center gap-4 rounded-lg py-4 hover:bg-gray-50 focus-visible:outline-2"
              >
                <span
                  className={
                    isPage
                      ? "grid h-[50px] w-20 shrink-0 place-items-center rounded-sm bg-black/7 text-gray-400 sm:h-16 sm:w-[100px]"
                      : "grid size-10 shrink-0 place-items-center rounded-md bg-gray-100 text-gray-500"
                  }
                >
                  {isPage ? <Image size={16} aria-hidden /> : <FileText size={17} aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={
                      isPage
                        ? "block truncate text-sm font-semibold"
                        : "block truncate font-semibold"
                    }
                  >
                    {post.title}
                  </span>
                  {isPage && <PageByline post={post} />}
                  <span
                    className={
                      isPage && post.status === "draft"
                        ? "text-xs text-pink-700"
                        : "text-sm text-gray-500"
                    }
                  >
                    {post.status === "published"
                      ? "Published"
                      : post.status === "scheduled"
                        ? "Scheduled"
                        : "Draft"}
                  </span>
                  {post.status === "scheduled" && post.published_at && (
                    <time dateTime={post.published_at} className="ml-2 text-xs text-gray-500">
                      {formatSchedule(post.published_at)}
                    </time>
                  )}
                </span>
                {isPage ? (
                  <Pen className="mr-2 shrink-0 text-gray-400" size={15} aria-hidden />
                ) : (
                  <ChevronRight className="shrink-0 text-gray-400" size={17} aria-hidden />
                )}
              </a>
            </li>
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
        type={type}
        siteTitle={siteTitle}
        post={publication}
        onClose={() => setPublication(undefined)}
        finalFocus={() => heading.current}
      />
    </main>
  );
}
