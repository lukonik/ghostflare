import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const integrations = sqliteTable("integrations", {
  id: text().primaryKey(),
  type: text({ enum: ["custom"] }).notNull(),
  name: text().notNull(),
  slug: text().notNull(),
  icon_image: text(),
  description: text(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const hooks = sqliteTable("webhooks", {
  id: text().primaryKey(),
  event: text().notNull(),
  target_url: text().notNull(),
  name: text(),
  secret: text(),
  api_version: text().notNull(),
  integration_id: text()
    .notNull()
    .references(() => integrations.id, { onDelete: "cascade" }),
  last_triggered_at: text(),
  last_triggered_status: text(),
  last_triggered_error: text(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
  target_key: text().notNull(),
  revision: integer().notNull(),
});
