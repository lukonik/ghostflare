import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";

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
