import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import { addAdminMember, listNewsletters } from "../src/members";

export type TestDatabase = Awaited<ReturnType<Miniflare["getD1Database"]>>;

export function databaseRuntime() {
  return new Miniflare({
    workers: [
      {
        config: {
          name: "database-test",
          compatibilityDate: "2026-12-16",
          compatibilityFlags: ["nodejs_compat"],
          env: { DB: { type: "d1", id: "test" } },
          manifest: {
            mainModule: "index.mjs",
            modules: { "index.mjs": { type: "esm", contents: "export default {}" } },
          },
        },
      },
    ],
  });
}

export async function migrate(db: TestDatabase, file: string) {
  const sql = await readFile(new URL("../migrations/" + file, import.meta.url), "utf8");
  await db.batch(
    sql
      // Keep the statement inside each public cache trigger with its END.
      .split(/;(?!\s*END;)/)
      .filter((statement) => statement.trim())
      .map((statement) => db.prepare(statement)),
  );
}

// 0010 adds an author foreign key. Seed real staff records for existing
// bylines before upgrading, including the legacy owner without a slug.
export async function migrateLegacyPosts(db: TestDatabase) {
  await migrate(db, "0001_posts.sql");
  await migrate(db, "0002_staff.sql");
  await migrate(db, "0003_members.sql");
  await migrate(db, "0005_public_cache.sql");
  await migrate(db, "0006_staff_invites.sql");
  await migrate(db, "0007_publication_settings.sql");
  await db
    .prepare(`INSERT INTO staff_user
    (id, name, slug, email, created_at, updated_at, status, role)
    VALUES ('owner', 'Owner Name', NULL, 'owner@example.test', 1, 1, 'active', 'Owner'),
           ('writer', 'Writer', 'writer', 'writer@example.test', 1, 1, 'active', 'Author'),
           ('guest', 'Guest', 'guest', 'guest@example.test', 1, 1, 'active', 'Contributor')`)
    .run();
}

export async function migrateThroughAuthors(db: TestDatabase) {
  await migrateLegacyPosts(db);
  await migrate(db, "0008_pages.sql");
  await migrate(db, "0009_tags.sql");
  await migrate(db, "0010_authors.sql");
}

export async function migrateThroughPreferences(db: TestDatabase) {
  await migrate(db, "0011_scheduling.sql");
  await migrate(db, "0012_feature_images.sql");
  await migrate(db, "0013_featured_posts.sql");
  await migrate(db, "0014_sharing_metadata.sql");
  await migrate(db, "0015_member_preferences.sql");
}

export async function migrateThroughAnalytics(db: TestDatabase) {
  await migrateThroughPreferences(db);
  await migrate(db, "0016_tiers.sql");
  await migrate(db, "0017_paid_subscriptions.sql");
  await migrate(db, "0018_newsletter_audience.sql");
  await migrate(db, "0019_newsletter_delivery.sql");
  await migrate(db, "0020_comments.sql");
  await migrate(db, "0021_analytics.sql");
}

// Current post edits must also order their version after any recovery
// snapshot, including in tier and newsletter upgrade fixtures.
export async function migrateThroughWebhooks(db: TestDatabase) {
  await migrate(db, "0022_newsletter_performance.sql");
  await migrate(db, "0023_api_keys.sql");
  await migrate(db, "0024_webhooks.sql");
}

export async function migrateThroughPortal(db: TestDatabase) {
  await migrateThroughAnalytics(db);
  await migrateThroughWebhooks(db);
  await migrate(db, "0025_private_site.sql");
  await migrate(db, "0026_content_newsletters.sql");
  await migrate(db, "0027_content_recommendations.sql");
  await migrate(db, "0028_content_offers.sql");
  await migrate(db, "0029_members_signup_access.sql");
  await migrate(db, "0030_default_content_visibility.sql");
  await migrate(db, "0031_portal_and_email_settings.sql");
}

export async function migrateThroughSchedules(db: TestDatabase) {
  await migrateThroughPortal(db);
  await migrate(db, "0032_scheduled_newsletters.sql");
}

export async function migrateThroughLocale(db: TestDatabase) {
  await migrateThroughSchedules(db);
  await migrate(db, "0033_comment_reports.sql");
  await migrate(db, "0034_members_support_address.sql");
  await migrate(db, "0035_publication_timezone.sql");
  await migrate(db, "0036_publication_locale.sql");
}

export async function migrateThroughAnnouncements(db: TestDatabase) {
  await migrateThroughLocale(db);
  await migrate(db, "0037_staff_comment_notifications.sql");
  await migrate(db, "0038_announcement_settings.sql");
}

export async function migrateAfterAuthors(db: TestDatabase) {
  await migrateThroughAnnouncements(db);
  await migrate(db, "0039_staff_recommendation_notifications.sql");
}

export async function migratePosts(db: TestDatabase) {
  await migrateThroughAuthors(db);
  await migrateAfterAuthors(db);
}

export async function newsletterFixture(db: TestDatabase) {
  const [newsletter] = await listNewsletters(db);
  await addAdminMember(
    db,
    { name: "Reader", email: "newsletter@example.test", tiers: [], newsletters: [newsletter.id] },
    "owner",
  );
  return { id: newsletter.id, filter: "all", audience: { newsletterSlug: newsletter.slug } };
}
