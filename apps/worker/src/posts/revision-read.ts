import { listPostRevisions, readingTime, type Post } from "@ghostflare/database";
import { staffByIds } from "@ghostflare/database/staff";
import type { StaffEnv } from "../auth";
import { failure, respond } from "../auth/http";
import { profile } from "../auth/owner";
import { listingOptions, projectListing, queryOption, type ListingOptions } from "./listing";

// Keep the ordinary detail and other projections separate. Only the two
// revision includes request a snapshot or its optional author.
export function revisionInclude(params: URLSearchParams) {
  const value = queryOption(params, "include");
  if (!value || queryOption(params, "fields") !== undefined) return;
  const include = typeof value === "string" ? value.trim().toLowerCase().split(",") : value;
  if (!include.every((name) => name === "post_revisions" || name === "post_revisions.author"))
    return;
  const options = listingOptions(params, "posts", "admin");
  if (!(options instanceof Response)) return options;
}

// Called only after adminAccess has verified a staff role or the legacy
// Admin Integration key. Neither public reads nor scoped app credentials
// share this projection.
export async function draftRevisionResponse(
  env: StaffEnv,
  origin: string,
  post: Post,
  detail: object,
  options: ListingOptions,
) {
  const history = await listPostRevisions(env.DB, post.id, {
    kind: "draft",
    updatedAt: post.updatedAt,
  });
  if (!history) return failure(409, "UpdateCollisionError", "The draft changed during the read.");
  const ids = new Set(history.flatMap(({ author_id }) => (author_id ? [author_id] : [])));
  const writers =
    options.include.includes("post_revisions.author") && ids.size
      ? await staffByIds(env.DB, [...ids])
      : undefined;
  const current = projectListing(
    {
      ...detail,
      comment_id: post.id,
      codeinjection_head: null,
      codeinjection_foot: null,
      custom_template: null,
      feature_image_caption: null,
      frontmatter: null,
      email_only: false,
      reading_time: readingTime(post.html, !!post.featureImage),
    },
    options,
  );

  // Twenty-five expanded documents, an escaped JSON copy and a response
  // buffer can exceed isolate memory. Encode just one snapshot per pull.
  const encoder = new TextEncoder();
  let index = 0;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode('{"posts":[' + JSON.stringify(current).slice(0, -1) + ',"post_revisions":['),
      );
    },
    async pull(controller) {
      if (index === history.length) {
        controller.enqueue(encoder.encode("]}]}"));
        controller.close();
        return;
      }
      try {
        const { author_id, ...row } = await history[index].read();
        // A removed writer leaves the revision intact, without an author.
        const person = author_id && writers?.get(author_id);
        let data: object = row;
        if (person) {
          const { url: _url, ...author } = profile(person, origin);
          data = { ...row, author };
        }
        controller.enqueue(encoder.encode((index ? "," : "") + JSON.stringify(data)));
        index++;
      } catch {
        // A removed snapshot invalidates this read. Do not complete a
        // shortened JSON document or forward database diagnostics.
        controller.error(new Error("Revision unavailable"));
      }
    },
  });
  return new Response(stream, { headers: respond(200, {}).headers });
}
