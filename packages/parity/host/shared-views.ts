// Read-only startup behavior from Ghost clients/admin/test-utils/acceptance/shared-views.ts.
type Segment = {
  id: string;
  name: string;
  slug: string;
  filter: string;
  created_at: string;
  updated_at: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSharedViews(row: unknown): row is Record<string, unknown> {
  return isRecord(row) && row.key === "shared_views";
}

function allocateSlug(name: string, occupied: Set<string>) {
  const base =
    name
      .toLowerCase()
      .replaceAll("'", "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "segment";
  let slug = base;
  for (let suffix = 2; occupied.has(slug); suffix++) {
    slug = `${base}-${suffix}`;
  }
  occupied.add(slug);
  return slug;
}

export function createSharedViews() {
  let declared: string | undefined;
  let segments: Segment[] = [];
  let added = 0;

  function store(value: string) {
    const previous = segments;
    segments = [];
    let views: unknown;
    try {
      views = JSON.parse(value);
    } catch {
      return value;
    }
    if (!Array.isArray(views)) return value;

    // Even views dropped by this declaration reserve their slugs until the next one.
    const occupied = new Set(previous.map(({ slug }) => slug));
    const remaining: unknown[] = [];
    for (const view of views as unknown[]) {
      if (
        !isRecord(view) ||
        view.route !== "members" ||
        typeof view.name !== "string" ||
        !isRecord(view.filter) ||
        typeof view.filter.filter !== "string" ||
        !view.filter.filter
      ) {
        remaining.push(view);
        continue;
      }
      const { name } = view;
      const filter = view.filter.filter;
      const match = previous.find((segment) => segment.name === name && segment.filter === filter);
      if (match) {
        segments.push(match);
        continue;
      }
      const now = new Date().toISOString();
      segments.push({
        id: (++added).toString(16).padStart(24, "0"),
        name,
        slug: allocateSlug(name, occupied),
        filter,
        created_at: now,
        updated_at: now,
      });
    }
    return JSON.stringify(remaining);
  }

  return {
    declareSharedViews(body: unknown) {
      if (!isRecord(body) || !Array.isArray(body.settings)) return;
      const row = body.settings.find(isSharedViews);
      if (typeof row?.value === "string") declared = store(row.value);
    },
    withStoredSharedViews(body: unknown): unknown {
      if (declared === undefined || !isRecord(body) || !Array.isArray(body.settings)) return body;
      return {
        ...body,
        settings: body.settings.map((row: unknown) =>
          isSharedViews(row) ? { ...row, value: declared } : row,
        ),
      };
    },
    segmentsResponse() {
      return { segments: [...segments] };
    },
    resetSharedViews() {
      declared = undefined;
      segments = [];
      added = 0;
    },
  };
}
