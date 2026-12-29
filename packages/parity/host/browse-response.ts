type BrowseOptions = { page?: number; limit?: number | "all" };

// Ghost packages/testing/test-data/src/envelopes.ts receives already filtered rows.
export function browseResponse<Key extends string, Row>(
  resource: Key,
  rows: Row[],
  { page = 1, limit = 15 }: BrowseOptions = {},
) {
  const total = rows.length;
  const pages = limit === "all" ? 1 : Math.max(1, Math.ceil(total / limit));
  const items = limit === "all" ? rows : rows.slice((page - 1) * limit, page * limit);
  const pagination = {
    page,
    limit,
    pages,
    total,
    next: page < pages ? page + 1 : null,
    prev: page > 1 ? page - 1 : null,
  };

  return { [resource]: items, meta: { pagination } } as Record<Key, Row[]> & {
    meta: { pagination: typeof pagination };
  };
}
