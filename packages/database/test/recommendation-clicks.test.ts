import { afterEach, beforeEach, expect, test } from "vitest";
import { recordRecommendationClick } from "../src";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
const beacon = "000000000000000000000001";
const quay = "000000000000000000000002";
const invalid = "000000000000000000000003";

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  await db
    .prepare(`INSERT INTO recommendations (id, title, url, created_at)
    VALUES (?, 'Beacon', 'https://beacon.example.test', CURRENT_TIMESTAMP),
           (?, 'Quay', 'https://quay.example.test', CURRENT_TIMESTAMP),
           (?, '', 'https://invalid.example.test', CURRENT_TIMESTAMP)`)
    .bind(beacon, quay, invalid)
    .run();
});

afterEach(() => runtime.dispose());

async function clicks() {
  return (
    await db
      .prepare(`SELECT c.recommendation_id, p.uuid, c.member_id IS NULL AS anonymous
    FROM recommendation_click_events c LEFT JOIN member_profile p ON p.id = c.member_id
    ORDER BY c.rowid`)
      .all()
  ).results;
}

test("missing and invalid recommendations leave both event tables untouched", async () => {
  for (const id of ["000000000000000000000004", "not-an-id", invalid]) {
    expect(await recordRecommendationClick(db, id, null)).toBe(false);
  }
  expect(await clicks()).toEqual([]);
  expect(
    await db.prepare("SELECT count(*) FROM recommendation_subscribe_events").first("count(*)"),
  ).toBe(0);
});

test("only the reader's current member session can attribute a public click", async () => {
  await db
    .prepare(`INSERT INTO member_user (id, name, email, created_at, updated_at)
    VALUES ('reader', 'Reader', 'reader@example.test', 1, 1),
           ('peer', 'Peer', 'peer@example.test', 1, 1)`)
    .run();
  await db
    .prepare(`INSERT INTO member_session (id, token, user_id, expires_at, created_at, updated_at)
    VALUES ('current', 'first', 'reader', ?, 1, 1),
           ('ended', 'second', 'reader', 2, 1, 1)`)
    .bind(Date.now() + 60_000)
    .run();
  const reader = { uuid: "reader", sessionId: "current" };
  expect(await recordRecommendationClick(db, beacon, null)).toBe(true);
  expect(await recordRecommendationClick(db, beacon, reader)).toBe(true);
  expect(await recordRecommendationClick(db, beacon, { ...reader, uuid: "peer" })).toBe(true);
  expect(await recordRecommendationClick(db, beacon, { ...reader, sessionId: "ended" })).toBe(true);
  await db.prepare("DELETE FROM member_session WHERE id = 'current'").run();
  expect(await recordRecommendationClick(db, beacon, reader)).toBe(true);

  const anonymous = { recommendation_id: beacon, uuid: null, anonymous: 1 };
  expect(await clicks()).toEqual([
    anonymous,
    { recommendation_id: beacon, uuid: "reader", anonymous: 0 },
    anonymous,
    anonymous,
    anonymous,
  ]);
  expect(
    await db.prepare("SELECT count(*) FROM recommendation_subscribe_events").first("count(*)"),
  ).toBe(0);
});
