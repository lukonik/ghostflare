import type { D1Database } from "@cloudflare/workers-types";
import type { Post } from "./index";
import { clickCountSql, emailCountSql } from "./newsletter-stats";

// Server only. The UUID also grants access to the unpublished preview.
export type AnalyticsPost = Pick<
  Post,
  "id" | "uuid" | "slug" | "type" | "title" | "status" | "publishedAt" | "featureImage"
> & { authors: string; sentCount: number | null; openedCount: number; clickedCount: number };

type Lookup = { ids?: string[]; uuids?: string[]; slugs?: string[]; latest?: number };

export async function topReportedCommenters(
  db: D1Database,
  { from, until, limit }: { from: string; until: string; limit: number },
) {
  // Filter by comment creation time. Multiple reports still count only once.
  const { results } = await db
    .prepare(`select c.member_id, nullif(u.name, '') as name, count(*) as comments
      from comments c
      join member_profile m on m.id = c.member_id
      join member_user u on u.id = m.uuid
      where c.created_at >= ? and c.created_at < ? and c.status <> 'deleted'
        and exists (select 1 from comment_reports r where r.comment_id = c.id)
      group by c.member_id
      order by comments desc, c.member_id asc limit ?`)
    .bind(from, until, limit)
    .all<{ member_id: string; name: string | null; comments: number }>();
  return results;
}

export async function analyticsPosts(
  db: D1Database,
  { ids = [], uuids = [], slugs = [], latest = 0 }: Lookup,
): Promise<AnalyticsPost[]> {
  // Historical IDs may refer to withdrawn posts. Only live URLs resolve
  // by slug. Bind each list once to stay below D1's parameter limit.
  const limit = Number.isSafeInteger(latest) && latest > 0 ? latest : 0;
  if (!ids.length && !uuids.length && !slugs.length && !limit) return [];
  const { results } = await db
    .prepare(`select p.id, p.uuid, p.slug, p.type, p.title, p.status,
        p.published_at as publishedAt, p.feature_image as featureImage,
        coalesce((select group_concat(u.name, ', ' order by a.sort_order)
          from posts_authors a join staff_user u on u.id = a.author_id
          where a.post_id = p.id), '') as authors,
        nullif(${emailCountSql}, 0) as sentCount,
        coalesce(e.opened_count, 0) as openedCount, ${clickCountSql} as clickedCount
      from posts p left join post_emails e on e.post_id = p.id and e.id is not null
      where p.id in (select value from json_each(?))
        or p.uuid in (select value from json_each(?))
        or (p.status = 'published' and p.slug in (select value from json_each(?)))
        or p.id in (select id from posts where type = 'post' and status = 'published'
          order by published_at desc, id desc limit ?)
      order by p.published_at desc, p.id desc`)
    .bind(JSON.stringify(ids), JSON.stringify(uuids), JSON.stringify(slugs), limit)
    .all<AnalyticsPost>();
  return results;
}
