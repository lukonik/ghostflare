import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { ChevronRight, FileText, Image, Pen, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getAdmin } from "../api";
import { staffAccess, type StaffUser } from "../staff-access";
import { editorUrl, editorialResources, type EditorialType, type Post } from "./content";
import { PublishedDialog, publicationKey } from "./publish";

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
}: {
  staff: StaffUser;
  type: EditorialType;
  navigationToggle?: ReactNode;
}) {
  const { plural, title } = editorialResources[type];
  const isPage = type === "page";
  const queryClient = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const publishedKey = publicationKey(type);
  const [publication, setPublication] = useState(() =>
    queryClient.getQueryData<Pick<Post, "title" | "url">>(publishedKey),
  );
  const [page, setPage] = useState(1);
  const access = staffAccess(staff);
  const filters = new URLSearchParams({ limit: "30", page: String(page), include: "authors" });
  // Pages default to full Lexical documents. The list only needs metadata.
  if (isPage) filters.set("formats", "mobiledoc");
  if (access.ownPostsOnly) filters.set("filter", "authors.id:" + staff.id);
  const { data, isPending, error, refetch } = useQuery({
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
      <div data-testid={isPage ? "posts-list" : "post-list"} className="border-t border-black/10">
        {isPending && (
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
        {entries?.length === 0 &&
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
            <li key={post.id} data-testid={isPage ? "posts-list-item" : undefined}>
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
                    {post.status === "published" ? "Published" : "Draft"}
                  </span>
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
        post={publication}
        onClose={() => setPublication(undefined)}
        finalFocus={() => heading.current}
      />
    </main>
  );
}
