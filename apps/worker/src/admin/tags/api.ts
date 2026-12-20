import { adminRequest, getAdmin } from "../api";

export interface SelectedTag {
  id?: string;
  name: string;
  slug?: string;
  visibility?: "public" | "internal";
}

export interface Tag extends SelectedTag {
  id: string;
  slug: string;
  visibility: "public" | "internal";
  description: string | null;
  url: string;
  count?: { posts: number };
}

interface TagsResponse {
  tags: Tag[];
  meta?: { pagination: { next: number | null } };
}

export const tagsKey = ["admin", "tags"];
export const tagsPath = "/tags";

export function tagPath(slug: string) {
  // Ghost uses /tags/new for creation. Keep a literal "new" slug editable.
  return tagsPath + (slug === "new" ? "/slug/new" : "/" + encodeURIComponent(slug));
}

export function browseTags(page: number, visibility?: Tag["visibility"]) {
  const params = new URLSearchParams({ limit: "100", order: "name asc", page: String(page) });
  if (visibility) {
    params.set("filter", "visibility:" + visibility);
    params.set("include", "count.posts");
  }
  return getAdmin<TagsResponse>("tags/?" + params);
}

export async function readTag(slug: string) {
  const { tags } = await getAdmin<TagsResponse>(
    "tags/slug/" + encodeURIComponent(slug) + "/?include=count.posts",
  );
  if (!tags[0]) throw new Error("Tag not found.");
  return tags[0];
}

export async function writeTag(
  draft: { name: string; slug: string; description: string },
  previous?: Tag,
) {
  const name = draft.name.trim();
  const slug = draft.slug.trim();
  const description = draft.description.trim();
  const renamed = name !== previous?.name;
  const result: TagsResponse = JSON.parse(
    await adminRequest(
      previous
        ? "tags/" + encodeURIComponent(previous.id) + "/?include=count.posts"
        : "tags/?include=count.posts",
      previous ? "PUT" : "POST",
      {
        tags: [
          {
            name: renamed ? name : undefined,
            slug: slug !== previous?.slug ? slug : undefined,
            description: description !== (previous?.description ?? "") ? description : undefined,
            visibility: renamed ? (name.startsWith("#") ? "internal" : "public") : undefined,
          },
        ],
      },
    ),
  );
  if (!result.tags[0]) throw new Error("Couldn’t save the tag.");
  return result.tags[0];
}

export const tagKey = (tag: SelectedTag) => tag.id ?? "new:" + tag.name.toLowerCase();

export function isInternalTag(tag: SelectedTag) {
  return tag.visibility === "internal" || tag.name.startsWith("#");
}
