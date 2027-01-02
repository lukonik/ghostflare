import { publicationSettings, sourceLanguage } from "@ghostflare/database/staff";
import { expect, test } from "vitest";
import { databaseRuntime, migratePosts } from "../../../packages/database/test/d1";
import { renderSource, type SourceOptions } from "../src/source";
import layout from "../src/source/default.liquid?raw";
import index from "../src/source/index.liquid?raw";
import post from "../src/source/post.liquid?raw";
import page from "../src/source/page.liquid?raw";
import signup from "../src/source/signup.liquid?raw";
import { sourceDefaults } from "../src/themes/settings";

test("only exact German changes built-in Source, without extending public settings", async () => {
  const runtime = databaseRuntime();
  try {
    const db = await runtime.getD1Database("DB");
    await migratePosts(db);
    expect(await sourceLanguage(db)).toBe("en");
    await db.prepare("INSERT INTO publication (id, title) VALUES (1, 'Harbor')").run();
    const site = await publicationSettings(db);
    expect(site).not.toHaveProperty("locale");
    expect(site).not.toHaveProperty("editor_default_email_recipients_filter");
    const options: SourceOptions = {
      view: "index",
      origin: "https://example.test",
      custom: sourceDefaults,
      site,
      key: "test",
      posts: [],
      featured: [],
    };
    const english = renderSource(options);
    expect(english).toContain('<html lang="en"');
    const upload = { default: layout, index, post, page, signup };
    for (const locale of [
      "de",
      "DE",
      " de ",
      "de-AT",
      "fr",
      '["de"]',
      'de" data-private="untrusted',
      "de" + "x".repeat(65_533),
      "en",
    ]) {
      await db.prepare("UPDATE publication SET locale = ?").bind(locale).run();
      const language = await sourceLanguage(db);
      expect(await publicationSettings(db)).toEqual(site);
      const html = renderSource({ ...options, language });
      if (locale === "de") {
        expect(html).toBe(english.replace('<html lang="en"', '<html lang="de"'));
        expect(renderSource({ ...options, language }, upload)).toBe(english);
      } else {
        expect(html).toBe(english);
      }
    }
  } finally {
    await runtime.dispose();
  }
});
