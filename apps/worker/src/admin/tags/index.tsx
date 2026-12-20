import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Plus, Tags } from "lucide-react";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { browseTags, readTag, tagPath, tagsKey, tagsPath } from "./api";
import { TagDetail } from "./tag-detail";

export function TagScreen({
  path,
  screen,
  baseUrl,
  beforeLeave,
  navigationToggle,
}: {
  path: string;
  screen: string;
  baseUrl: string;
  beforeLeave: RefObject<((next: string) => boolean) | null>;
  navigationToggle?: ReactNode;
}) {
  if (screen === tagsPath) {
    return (
      <TagList
        internal={new URLSearchParams(path.split("?")[1]).get("type") === "internal"}
        navigationToggle={navigationToggle}
      />
    );
  }
  let slug;
  try {
    slug = decodeURIComponent(screen.slice(tagsPath.length + 1));
  } catch {
    return <TagLoadError message="Tag not found." navigationToggle={navigationToggle} />;
  }
  if (slug === "new")
    return (
      <TagDetail
        key="new"
        baseUrl={baseUrl}
        beforeLeave={beforeLeave}
        navigationToggle={navigationToggle}
      />
    );
  return (
    <ExistingTag
      key={slug}
      slug={slug === "slug/new" ? "new" : slug}
      baseUrl={baseUrl}
      beforeLeave={beforeLeave}
      navigationToggle={navigationToggle}
    />
  );
}

function ExistingTag({
  slug,
  baseUrl,
  beforeLeave,
  navigationToggle,
}: {
  slug: string;
  baseUrl: string;
  beforeLeave: RefObject<((next: string) => boolean) | null>;
  navigationToggle?: ReactNode;
}) {
  const { data, error, refetch, isFetchedAfterMount } = useQuery({
    queryKey: [...tagsKey, "detail", slug],
    queryFn: () => readTag(slug),
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  const [saved] = useState(() => history.state?.savedTag === slug);
  useEffect(() => {
    if (!saved) return;
    const state = { ...history.state };
    delete state.savedTag;
    history.replaceState(state, "");
  }, [saved]);
  if (error)
    return (
      <TagLoadError
        message={error.message}
        retry={() => void refetch()}
        navigationToggle={navigationToggle}
      />
    );
  if (!data || !isFetchedAfterMount)
    return (
      <p role="status" className="p-8 text-gray-500">
        Loading tag…
      </p>
    );
  return (
    <TagDetail
      key={data.id}
      current={data}
      baseUrl={baseUrl}
      beforeLeave={beforeLeave}
      initiallySaved={saved}
      navigationToggle={navigationToggle}
    />
  );
}

function TagLoadError({
  message,
  retry,
  navigationToggle,
}: {
  message: string;
  retry?: () => void;
  navigationToggle?: ReactNode;
}) {
  return (
    <main className="p-8">
      <div className="flex items-center gap-2">
        {navigationToggle}
        <a className="text-sm underline" href="#/tags">
          Tags
        </a>
      </div>
      <p role="alert" className="mt-4 text-sm text-red-700">
        {message}{" "}
        {retry && (
          <Button type="button" className="underline" onClick={retry}>
            Retry
          </Button>
        )}
      </p>
    </main>
  );
}

function TagList({
  internal,
  navigationToggle,
}: {
  internal: boolean;
  navigationToggle?: ReactNode;
}) {
  const visibility = internal ? "internal" : "public";
  const query = useInfiniteQuery({
    queryKey: [...tagsKey, "list", visibility],
    queryFn: ({ pageParam }) => browseTags(pageParam, visibility),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => lastPage.meta?.pagination.next ?? undefined,
  });
  const tags = query.data?.pages.flatMap((page) => page.tags) ?? [];
  return (
    <main data-testid="tags-page" className="min-w-0 flex-1 px-4 py-5 sm:px-10 sm:py-7">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          {navigationToggle}
          <h1 className="text-[15px] leading-5 font-semibold">Tags</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-5">
          <nav
            aria-label="Tag visibility"
            data-testid="tags-header-tabs"
            className="flex items-center rounded-full bg-[#f4f5f5] p-0.5 text-[13px] leading-5 font-medium text-[#7c8187]"
          >
            <a
              aria-label="Public tags"
              aria-current={internal ? undefined : "page"}
              className="rounded-full px-3 py-1 hover:text-[#15171a] aria-[current=page]:bg-white aria-[current=page]:text-[#15171a] aria-[current=page]:shadow-sm"
              href="#/tags"
            >
              Public tags
            </a>
            <a
              aria-label="Internal tags"
              aria-current={internal ? "page" : undefined}
              className="rounded-full px-3 py-1 hover:text-[#15171a] aria-[current=page]:bg-white aria-[current=page]:text-[#15171a] aria-[current=page]:shadow-sm"
              href="#/tags?type=internal"
            >
              Internal tags
            </a>
          </nav>
          <a
            href="#/tags/new"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b0c0d] px-4 text-[13px] font-semibold text-white hover:bg-black"
          >
            <Plus size={15} aria-hidden /> New tag
          </a>
        </div>
      </header>
      {query.isPending && (
        <p role="status" className="py-6 text-sm text-gray-500">
          Loading tags…
        </p>
      )}
      {query.isError && (
        <p role="alert" className="py-6 text-sm text-red-700">
          Error loading tags.{" "}
          <Button type="button" className="underline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </p>
      )}
      {query.isSuccess && !tags.length && (
        <div className="grid justify-items-center gap-4 border-t border-black/10 py-20 text-center">
          <Tags size={28} className="text-gray-400" aria-hidden />
          <h2 className="text-xl font-semibold">Start organizing your content</h2>
          <a href="#/tags/new" className="text-sm font-semibold underline">
            Create a new tag
          </a>
        </div>
      )}
      {tags.length > 0 && (
        <table
          data-testid="tags-list"
          className="w-full table-fixed text-left text-[13px] leading-5"
        >
          <thead className="border-b border-[#e9e9e9] text-[#7c8187]">
            <tr>
              <th scope="col" className="py-1.5 font-medium">
                Tag
              </th>
              <th scope="col" className="w-1/4 px-2 py-1.5 font-medium sm:w-1/5 sm:px-4">
                Slug
              </th>
              <th scope="col" className="w-1/4 px-2 py-1.5 font-medium sm:w-1/5 sm:px-4">
                No. of posts
              </th>
            </tr>
          </thead>
          <tbody>
            {tags.map((tag) => {
              const count = tag.count?.posts ?? 0;
              return (
                <tr
                  key={tag.id}
                  data-testid="tag-list-row"
                  className="border-b border-[#e9e9e9] hover:bg-gray-50"
                >
                  <td className="py-3 pr-2 sm:py-4">
                    <a
                      className="block truncate text-sm font-semibold hover:underline"
                      href={"#" + tagPath(tag.slug)}
                    >
                      {tag.name}
                    </a>
                    {tag.description && (
                      <p className="truncate text-[#7c8187]">{tag.description}</p>
                    )}
                  </td>
                  <td className="truncate px-2 py-3 sm:px-4 sm:py-4">{tag.slug}</td>
                  <td className="px-2 py-3 sm:px-4 sm:py-4">
                    {count > 0 ? (
                      <a
                        className="hover:underline"
                        href={`#/posts?tag=${encodeURIComponent(tag.slug)}`}
                      >
                        {count.toLocaleString()} {count === 1 ? "post" : "posts"}
                      </a>
                    ) : (
                      <span className="text-[#7c8187]">0 posts</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {query.hasNextPage && (
        <Button
          type="button"
          disabled={query.isFetchingNextPage}
          className="mt-4 rounded-md border border-gray-200 px-3 py-1.5 text-sm font-semibold"
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
    </main>
  );
}
