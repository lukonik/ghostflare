import { integrationPermission, type AdminActor } from "./api-keys";
import type { D1Database } from "@cloudflare/workers-types";
import { sql, type SQL } from "drizzle-orm";
import { SQLiteAsyncDialect } from "drizzle-orm/sqlite-core";
import type { Post } from "./index";
import { commentingState, type CommentingState } from "./member-commenting";

export type CommentStatus = "published" | "hidden" | "deleted";
type CommentCode =
  | "disabled"
  | "suspended"
  | "forbidden"
  | "notFound"
  | "notOwner"
  | "replyToReply"
  | "pinReply"
  | "pinDeleted"
  | "alreadyVoted"
  | "missingVote";

export class CommentError extends Error {
  constructor(
    readonly code: CommentCode,
    readonly reason?: string,
  ) {
    super(code);
  }
}

export interface Comment {
  id: string;
  post_id: string;
  parent_id: string | null;
  in_reply_to_id: string | null;
  in_reply_to_html: string | null;
  status: CommentStatus;
  html: string | null;
  created_at: string;
  edited_at: string | null;
  pinned: boolean;
  liked: boolean;
  disliked: boolean;
  member:
    | (Partial<CommentingState> & {
        id: string;
        uuid: string;
        name: string | null;
        expertise: string | null;
        avatar_image: string | null;
        email?: string;
      })
    | null;
  post: {
    id: string;
    title: string;
    slug: string;
    feature_image: string | null;
    uuid: string;
    status?: Post["status"];
    excerpt?: string | null;
    excerpt_html?: string | null;
  };
  count: {
    replies: number;
    direct_replies: number;
    likes: number;
    dislikes?: number;
    reports?: number;
  };
  replies?: Comment[];
  parent?: Pick<
    Comment,
    | "id"
    | "parent_id"
    | "in_reply_to_id"
    | "status"
    | "html"
    | "created_at"
    | "edited_at"
    | "pinned"
  >;
}

type Actor = { memberId?: string; staffId?: AdminActor; includeParent?: boolean };
type DetailActor = Actor & { publicReplies?: boolean };
export type CommentList = Actor & {
  page: number;
  limit: number;
  postId?: string;
  parentId?: string;
  order?: "newest" | "oldest" | "best" | "likes";
  includeNested?: boolean;
  browseAll?: boolean;
  directReplyTo?: string;
  commentId?: string;
  createdRange?: { from: string; until: string };
  status?: CommentStatus;
  reported?: boolean;
  createdBefore?: string;
  authorId?: string;
};
type NewComment = {
  postId?: string;
  parentId?: string;
  inReplyToId?: string;
  html: string;
  staffId?: AdminActor;
  createdAt?: string;
};
type Moderation = { status?: CommentStatus; pinned?: boolean };

type ReportRow = {
  id: string;
  comment_id: string;
  member_id: string | null;
  created_at: string | null;
  uuid: string;
  transient_id: string;
  email: string;
  status: "free" | "comped" | "paid";
  name: string | null;
  avatar_image: string | null;
  expertise: string | null;
  enable_comment_notifications: number;
  enable_updates_and_announcements: number | null;
  email_disabled: number;
  email_count: number;
  email_opened_count: number;
  tracked_count: number;
  last_commented_at: string | null;
  member_created_at: number;
  member_updated_at: number;
  commenting_reason: string | null;
  commenting_until: string | null;
};

function reportDetails(row: ReportRow) {
  const {
    id,
    comment_id,
    member_id,
    created_at,
    member_created_at,
    member_updated_at,
    commenting_reason,
    commenting_until,
    tracked_count,
    ...member
  } = row;
  const report = { id, comment_id, member_id, created_at, updated_at: created_at };
  if (member_id === null) return { ...report, member: null };
  const updated = new Date(member_updated_at).toISOString();
  return {
    ...report,
    member: {
      id: member_id,
      ...member,
      note: null,
      geolocation: "{}",
      enable_comment_notifications: !!member.enable_comment_notifications,
      enable_updates_and_announcements:
        member.enable_updates_and_announcements === null
          ? null
          : !!member.enable_updates_and_announcements,
      email_disabled: !!member.email_disabled,
      email_open_rate:
        tracked_count >= 5 ? Math.round((100 * member.email_opened_count) / tracked_count) : null,
      last_seen_at: member.last_commented_at,
      ...commentingState(commenting_reason, commenting_until),
      created_at: new Date(member_created_at).toISOString(),
      updated_at:
        member.last_commented_at && member.last_commented_at > updated
          ? member.last_commented_at
          : updated,
    },
  };
}

const dialect = new SQLiteAsyncDialect();
const enabled = sql`(select comments_enabled from publication where id = 1)`;

// Every check returns the first failure or NULL. Repeat the expression in
// the write itself, in the same D1 batch as the diagnostic and response.
function permission(staffId?: AdminActor, allowOff = false) {
  return sql`
    ${
      staffId === undefined
        ? sql``
        : typeof staffId !== "string"
          ? sql`when not ${integrationPermission(staffId)} then 'forbidden'`
          : sql`when not exists (select 1 from staff_user
      where id = ${staffId} and status = 'active'
        and role in ('Owner', 'Administrator', 'Super Editor')) then 'forbidden'`
    }
    ${allowOff ? sql`` : sql`when coalesce(${enabled}, 'off') = 'off' then 'disabled'`}`;
}

function memberCheck(memberId: string, checkSuspension = true) {
  // Pin the instant for both the diagnostic and conditional write. A
  // suspension expiring between statements cannot produce a false denial.
  const suspension = checkSuspension
    ? sql`when exists (select 1 from member_profile
    where id = ${memberId} and commenting_reason is not null
      and (commenting_until is null or commenting_until > ${new Date().toISOString()}))
    then 'suspended'`
    : sql``;
  return sql`${suspension} when not exists (select 1 from member_profile where id = ${memberId}) then 'notFound'`;
}

// CommentsService.checkCommentAccess and checkPostAccess apply only to
// posting and casting a vote. A lapsed member may edit or remove their own
// comment, report a comment or retract a vote.
function postingCheck(memberId: string, postId: SQL) {
  return sql`
    when ${enabled} = 'paid' and not exists (
      select 1 from member_profile m join member_access a on a.member_uuid = m.uuid
      where m.id = ${memberId}) then 'forbidden'
    when not exists (select 1 from posts where id = ${postId} and status = 'published') then 'notFound'
    when not exists (
      select 1 from posts p where p.id = ${postId} and (
        p.visibility in ('public', 'members') or exists (
          select 1 from member_profile m join member_access a on a.member_uuid = m.uuid
          where m.id = ${memberId} and (p.visibility = 'paid' or (p.visibility = 'tiers' and exists (
            select 1 from posts_tiers t where t.post_id = p.id and t.tier_id = a.tier_id
          )))
        )
      )
    ) then 'forbidden'`;
}

function publishedComment(id: string) {
  return sql`when not exists (select 1 from comments c join posts p on p.id = c.post_id
    where c.id = ${id} and c.status = 'published' and p.status = 'published') then 'notFound'`;
}

function visible(admin: boolean) {
  return admin ? sql`<> 'deleted'` : sql`= 'published'`;
}

// A removed ancestor is displayed only on a path to a visible descendant.
// UNION de-duplicates shared paths. Count visible content separately below.
function paths(scope: SQL, admin: boolean) {
  return sql`display(id) as (
    select id from comments where ${scope} and status ${visible(admin)}
    union
    select coalesce(r.in_reply_to_id, r.parent_id) from comments r
      join display d on d.id = r.id where r.parent_id is not null
  )`;
}

type Row = Omit<
  Comment,
  "member" | "count" | "post" | "liked" | "disliked" | "pinned" | "parent"
> & {
  member: string | null;
  parent?: string | null;
  post: string;
  count: string;
  score: number | null;
  pinned: number;
  nested: number;
};

// Do not load public comment bodies, snippets or Admin-only fields and
// redact them later. The SELECT is the redaction boundary for every route.
function project(actor: Actor, staffReplies: boolean) {
  const admin = actor.staffId !== undefined;
  const show = visible(admin);
  const counted = visible(staffReplies);
  return sql`select i.nested, c.id, c.post_id, c.parent_id, c.in_reply_to_id,
    ${
      actor.includeParent
        ? sql`(select json_object(
      'id', root.id, 'parent_id', root.parent_id, 'in_reply_to_id', root.in_reply_to_id,
      'status', root.status, 'created_at', root.created_at, 'edited_at', root.edited_at,
      'html', case when root.status ${show} then root.html end,
      'pinned', json(iif(root.pinned_at is not null and root.status ${show}, 'true','false'))
    ) from comments root where root.id = c.parent_id) as parent,`
        : sql``
    }
    c.status, c.created_at, c.edited_at,
    case when c.status ${show} then c.html end as html,
    case when target.status ${show} then target.html end as in_reply_to_html,
    (c.pinned_at is not null and c.status ${show}) as pinned,
    (select score from comment_likes where comment_id = c.id and member_id = ${actor.memberId ?? null}) as score,
    case when m.id is not null then json_object(
      'id', m.id, 'uuid', m.uuid, 'name', nullif(u.name, ''), 'expertise', m.expertise,
      'avatar_image', u.image ${admin ? sql`, 'email', u.email, 'reason', m.commenting_reason, 'until', m.commenting_until` : sql``}
    ) end as member,
    json_object('id', p.id, 'uuid', p.uuid, 'title', p.title, 'slug', p.slug, 'feature_image', p.feature_image
      ${
        admin
          ? sql`, 'status', p.status, 'excerpt', nullif(p.custom_excerpt,''),
        'excerpt_html', case when i.nested = 0 and nullif(p.custom_excerpt,'') is null then substr(p.html,1,8000) end`
          : sql``
      }) as post,
    json_object(
      'replies', (select count(*) from comments where parent_id = c.id and status ${counted}),
      'direct_replies', (select count(*) from comments where parent_id = c.id
        and in_reply_to_id is null and status ${counted}) +
        (select count(*) from comments where in_reply_to_id = c.id and status ${counted}),
      'likes', (select count(*) from comment_likes where comment_id = c.id and score = 1)
      ${
        admin
          ? sql`, 'dislikes', (select count(*) from comment_likes where comment_id = c.id and score = -1),
        'reports', (select count(*) from comment_reports where comment_id = c.id)`
          : sql``
      }
    ) as count
    from items i join comments c on c.id = i.id join posts p on p.id = c.post_id
    left join member_profile m on m.id = c.member_id left join member_user u on u.id = m.uuid
    left join comments target on target.id = ${admin ? sql`coalesce(c.in_reply_to_id, c.parent_id)` : sql`c.in_reply_to_id`}
    order by i.position, i.nested, c.created_at, c.id`;
}

function commentMember(value: string | null): Comment["member"] {
  if (!value) return null;
  const { reason, until, ...member } = JSON.parse(value);
  return reason === undefined ? member : { ...member, ...commentingState(reason, until) };
}

function assemble(rows: Row[], threaded: boolean) {
  const result: Comment[] = [];
  for (const { nested, score, pinned, member, post, count, parent, ...fields } of rows) {
    const item: Comment = {
      ...fields,
      pinned: !!pinned,
      liked: score === 1,
      disliked: score === -1,
      member: commentMember(member),
      ...(parent ? { parent: JSON.parse(parent) } : {}),
      post: JSON.parse(post),
      count: JSON.parse(count),
    };
    if (nested) result[result.length - 1].replies!.push(item);
    else {
      if (threaded) item.replies = [];
      result.push(item);
    }
  }
  return result;
}

function items(threaded: boolean) {
  return sql`items as (
    select id, position, 0 as nested from heads
    ${
      threaded
        ? sql`union all select c.id, h.position, 1 from heads h
      join comments c on c.parent_id = h.id where c.id in (select id from display)`
        : sql``
    }
  )`;
}

function single(id: string, actor: DetailActor, guard: SQL) {
  const staffReplies = actor.staffId !== undefined && !actor.publicReplies;
  return sql`with recursive ${paths(sql`parent_id = ${id}`, staffReplies)},
    heads as (select id, 1 as position from comments where id = ${id} and ${guard}),
    ${items(true)} ${project(actor, staffReplies)}`;
}

export function createCommentRepository(binding: D1Database) {
  function prepare(query: SQL) {
    const { sql: text, params } = dialect.sqlToQuery(query);
    return binding.prepare(text).bind(...params);
  }

  async function checked(check: SQL, statements: SQL[], memberId?: string) {
    const [diagnostic, ...results] = await binding.batch<Record<string, unknown>>([
      prepare(sql`select code, case when code = 'suspended' then
        (select commenting_reason from member_profile where id = ${memberId ?? null})
        end as reason from (select ${check} as code)`),
      ...statements.map(prepare),
    ]);
    const code = diagnostic.results[0].code as CommentCode | null;
    if (code)
      throw new CommentError(code, (diagnostic.results[0].reason as string | null) ?? undefined);
    return results;
  }

  async function read(id: string, actor: DetailActor, check: SQL, write?: SQL) {
    const results = write
      ? await checked(check, [write, single(id, actor, sql`changes() = 1`)], actor.memberId)
      : await checked(check, [single(id, actor, sql`(${check}) is null`)]);
    const [item] = assemble(results.at(-1)!.results as Row[], true);
    if (!item) throw new CommentError("notFound");
    return item;
  }

  function changeOwn(memberId: string, id: string, values: SQL) {
    const check = sql`case ${memberCheck(memberId)} ${permission()} ${publishedComment(id)}
      when not exists (select 1 from comments where id = ${id} and member_id = ${memberId})
      then 'notOwner' end`;
    return read(
      id,
      { memberId },
      check,
      sql`update comments set ${values} where id = ${id} and (${check}) is null`,
    );
  }

  return {
    async counts(ids?: string[]): Promise<Record<string, number>> {
      const filter = ids
        ? sql`and post_id in (select value from json_each(${JSON.stringify(ids)}))`
        : sql``;
      const { results } = await prepare(sql`select post_id, count(*) as n from comments c
        join posts p on p.id = c.post_id where p.status = 'published' and c.status = 'published'
        ${filter} group by post_id`).all<{ post_id: string; n: number }>();
      const counts = Object.fromEntries((ids ?? []).map((id) => [id, 0]));
      return { ...counts, ...Object.fromEntries(results.map((row) => [row.post_id, row.n])) };
    },

    async list(options: CommentList) {
      const { staffId, postId, parentId, directReplyTo, page, limit, status, reported } = options;
      const offset = (page - 1) * limit;
      if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        !Number.isSafeInteger(offset)
      )
        throw new RangeError("Invalid page or limit");
      const admin = staffId !== undefined;
      const flat = admin && (options.browseAll ?? (postId === undefined && parentId === undefined));
      if (
        !flat &&
        (directReplyTo !== undefined || options.commentId !== undefined || options.createdRange)
      )
        throw new CommentError("forbidden");
      const threaded = !flat && parentId === undefined;
      const check = sql`case ${permission(staffId, flat)} end`;
      const scope =
        postId !== undefined
          ? sql`post_id = ${postId}`
          : parentId !== undefined
            ? sql`parent_id = ${parentId}`
            : sql`1`;
      const cte = flat ? sql`` : sql`with recursive ${paths(scope, admin)}`;
      const filter = sql`from comments c where (${check}) is null
        ${admin ? sql`` : sql`and exists (select 1 from posts where id = c.post_id and status = 'published')`}
        ${postId !== undefined ? sql`and c.post_id = ${postId}` : sql``}
        ${flat ? sql`and c.status <> 'deleted'` : sql`and c.id in (select id from display)`}
        ${options.commentId !== undefined ? sql`and c.id = ${options.commentId}` : sql``}
        ${options.createdRange ? sql`and c.created_at >= ${options.createdRange.from} and c.created_at < ${options.createdRange.until}` : sql``}
        ${
          parentId !== undefined
            ? sql`and c.parent_id = ${parentId}`
            : threaded || options.includeNested === false
              ? sql`and c.parent_id is null`
              : sql``
        }
        ${
          directReplyTo !== undefined
            ? sql`and ((c.parent_id = ${directReplyTo} and c.in_reply_to_id is null)
                or c.in_reply_to_id = ${directReplyTo})`
            : sql``
        }
        ${status ? sql`and c.status = ${status}` : sql``}
        ${options.createdBefore ? sql`and c.created_at <= ${options.createdBefore}` : sql``}
        ${options.authorId ? sql`and c.member_id = ${options.authorId}` : sql``}
        ${admin && reported ? sql`and exists (select 1 from comment_reports where comment_id = c.id)` : sql``}`;
      const order = options.order ?? (parentId === undefined ? "newest" : "oldest");
      const sort = sql`
        ${threaded ? sql`case when c.status ${visible(admin)} then c.pinned_at end desc,` : sql``}
        ${order === "best" ? sql`(select coalesce(sum(score),0) from comment_likes where comment_id = c.id) desc,` : sql``}
        ${order === "likes" ? sql`(select count(*) from comment_likes where comment_id = c.id and score = 1) desc,` : sql``}
        ${order === "oldest" ? sql`c.created_at, c.id` : sql`c.created_at desc, c.id desc`}`;
      const [summary, pageRows] = await checked(check, [
        sql`${cte} select count(*) as total ${filter}`,
        sql`${flat ? sql`with` : sql`${cte},`} heads as (
          select c.id, row_number() over (order by ${sort}) as position ${filter}
          order by position limit ${limit} offset ${offset}
        ), ${items(threaded)} ${project(options, admin)}`,
      ]);
      return {
        total: Number(summary.results[0].total),
        rows: assemble(pageRows.results as Row[], threaded),
      };
    },

    get(id: string, memberId?: string, staffId?: AdminActor, includeParent = false) {
      const check = sql`case ${permission(staffId)} when not exists (
        select 1 from comments c join posts p on p.id = c.post_id
        where c.id = ${id}
        ${staffId === undefined ? sql`and p.status = 'published'` : sql``}
      ) then 'notFound' end`;
      return read(id, { memberId, staffId, includeParent }, check);
    },

    add(memberId: string, input: NewComment) {
      const { staffId, parentId, inReplyToId, html } = input;
      const id = crypto.randomUUID().replaceAll("-", "").slice(-24);
      // Ghost derives the post from the root. A deleted root remains a valid anchor.
      const post = parentId
        ? sql`(select post_id from comments where id = ${parentId})`
        : sql`${input.postId ?? null}`;
      const check = sql`case ${staffId === undefined ? memberCheck(memberId) : sql``}
        ${permission(staffId)} ${staffId === undefined ? sql`` : memberCheck(memberId, false)}
        when exists (select 1 from comments where id = ${parentId ?? null} and parent_id is not null) then 'replyToReply'
        ${postingCheck(memberId, post)} end`;
      const created =
        staffId !== undefined && input.createdAt ? input.createdAt : new Date().toISOString();
      const write = sql`insert into comments (id, post_id, member_id, parent_id, in_reply_to_id, html, created_at)
        select ${id}, ${post}, ${memberId}, ${parentId ?? null},
          (select id from comments where id = ${inReplyToId ?? null} and parent_id = ${parentId ?? null}
            and status <> 'deleted'), ${html}, ${created}
        where (${check}) is null`;
      return read(id, { memberId, staffId }, check, write);
    },

    edit(memberId: string, id: string, html: string) {
      return changeOwn(
        memberId,
        id,
        html
          ? sql`html = ${html}, edited_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`
          : sql`html = html`,
      );
    },

    remove(memberId: string, id: string) {
      return changeOwn(memberId, id, sql`status = 'deleted', pinned_at = null`);
    },

    moderate(staffId: AdminActor, id: string, patch: Moderation) {
      const check = sql`case ${permission(staffId, true)}
        when not exists (select 1 from comments where id = ${id}) then 'notFound'
        ${
          patch.pinned
            ? sql`
          when exists (select 1 from comments where id = ${id} and parent_id is not null) then 'pinReply'
          when exists (select 1 from comments where id = ${id} and status = 'deleted')
            or ${patch.status ?? null} = 'deleted' then 'pinDeleted'`
            : sql``
        }
        when exists (select 1 from comments where id = ${id} and status = 'deleted')
          and ${patch.status ?? "deleted"} <> 'deleted' then 'notFound' end`;
      const pin =
        patch.status === "deleted" || patch.pinned === false
          ? sql`null`
          : patch.pinned
            ? sql`coalesce(pinned_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))`
            : sql`pinned_at`;
      // Ghost edits return staff fields with public reply paths and totals.
      // A subsequent Admin detail read includes hidden replies again.
      return read(
        id,
        { staffId, publicReplies: true },
        check,
        sql`update comments set
        status = coalesce(${patch.status ?? null}, status), pinned_at = ${pin}
        where id = ${id} and (${check}) is null`,
      );
    },

    async vote(memberId: string, id: string, score: 1 | -1, remove = false) {
      const vote = sql`comment_id = ${id} and member_id = ${memberId} and score = ${score}`;
      const check = sql`case ${memberCheck(memberId)} ${permission()} ${publishedComment(id)}
        ${
          remove
            ? sql`when not exists (select 1 from comment_likes where ${vote}) then 'missingVote'`
            : sql`${postingCheck(memberId, sql`(select post_id from comments where id = ${id})`)}
            when exists (select 1 from comment_likes where ${vote}) then 'alreadyVoted'`
        } end`;
      await checked(
        check,
        [
          remove
            ? sql`delete from comment_likes where ${vote} and (${check}) is null`
            : sql`insert into comment_likes (comment_id, member_id, score)
          select ${id}, ${memberId}, ${score} where (${check}) is null
          on conflict(comment_id, member_id) do update set score = excluded.score`,
        ],
        memberId,
      );
    },

    async report(memberId: string, id: string) {
      const check = sql`case ${permission()} ${memberCheck(memberId, false)} ${publishedComment(id)} end`;
      await checked(check, [
        sql`insert into comment_reports (comment_id, member_id)
        select ${id}, ${memberId} where (${check}) is null
        on conflict(comment_id, member_id) do nothing`,
      ]);
    },

    async reports(
      staffId: AdminActor,
      id: string,
      { limit, offset }: { limit: number; offset: number },
    ) {
      if (!staffId) throw new CommentError("forbidden");
      if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0)
        throw new RangeError("Invalid limit or offset");
      const check = sql`case ${permission(staffId, true)}
        when not exists (select 1 from comments where id = ${id}) then 'notFound' end`;
      const filter = sql`from comment_reports where comment_id = ${id} and (${check}) is null`;
      const [summary, page] = await checked(check, [
        sql`select count(*) as total ${filter}`,
        sql`with reports as (
          select id, comment_id, member_id, created_at ${filter}
          order by created_at desc, id desc limit ${limit} offset ${offset}
        ), mail as (
          select r.member_id, count(*) as sent, count(n.opened_at) as opened, sum(e.track_opens) as tracked
          from reports r join member_profile m on m.id = r.member_id
          join newsletter_recipients n on n.member_uuid = m.uuid
          join post_emails e on e.id = n.email_id group by r.member_id
        )
        select r.id, r.comment_id, r.member_id, r.created_at, m.uuid, a.transient_id,
          u.email, nullif(u.name, '') as name, u.image as avatar_image, m.expertise,
          case when exists (select 1 from stripe_subscriptions where member_id = m.id
            and entitled and lower(coalesce(nickname, '')) <> 'complimentary') then 'paid'
            when exists (select 1 from member_access where member_uuid = m.uuid) then 'comped'
            else 'free' end as status,
          m.enable_comment_notifications, m.enable_updates_and_announcements, m.email_disabled,
          coalesce(mail.sent, 0) as email_count, coalesce(mail.opened, 0) as email_opened_count,
          coalesce(mail.tracked, 0) as tracked_count, a.last_commented_at,
          u.created_at as member_created_at, u.updated_at as member_updated_at,
          m.commenting_reason, m.commenting_until
        from reports r left join member_profile m on m.id = r.member_id
        left join member_user u on u.id = m.uuid
        left join member_comment_activity a on a.member_id = m.id
        left join mail on mail.member_id = m.id
        order by r.created_at desc, r.id desc`,
      ]);
      return {
        total: Number(summary.results[0].total),
        rows: (page.results as ReportRow[]).map(reportDetails),
      };
    },
  };
}
