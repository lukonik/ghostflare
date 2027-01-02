import { isDeepStrictEqual } from "node:util";
import { afterEach, assert, beforeEach, expect, test } from "vitest";
import { addIntegration, deleteIntegration, listTiers } from "../src";
import {
  applySubscriptionEvent,
  getMember,
  getMemberByUuid,
  registerMember,
  revokeMemberSessions,
} from "../src/members";
import { databaseRuntime, migratePosts, type TestDatabase } from "./d1";

let runtime: ReturnType<typeof databaseRuntime>;
let db: TestDatabase;
let id: string;
const expires = Date.now() + 60_000;

beforeEach(async () => {
  runtime = databaseRuntime();
  db = await runtime.getD1Database("DB");
  await migratePosts(db);
  // Make cross-realm mistakes visible even if identifiers as well as email addresses match.
  await registerMember(db, { email: "owner@example.test", name: "Reader" }, "owner");
  await registerMember(db, { email: "peer@example.test", name: "Peer" }, "peer");
  const target = await getMemberByUuid(db, "owner");
  assert(target);
  id = target.id;
  await db.batch([
    db
      .prepare(`insert into member_session(id,user_id,token,expires_at,created_at,updated_at)
   values ('one','owner','one',?1,1,1),('two','owner','two',?1,1,1),('other','peer','other',?1,1,1)`)
      .bind(expires),
    db
      .prepare(`insert into staff_session(id,user_id,token,expires_at,created_at,updated_at,origin,state)
    values ('one','owner','one',?1,1,1,'http://127.0.0.1','verified'),('two','writer','two',?1,1,1,'http://127.0.0.1','verified')`)
      .bind(expires),
    db.prepare(
      `insert into member_account(id,user_id,provider_id,account_id,created_at,updated_at) values ('account','owner','email','owner',1,1)`,
    ),
    db
      .prepare(`insert into member_verification(id,identifier,value,expires_at,created_at,updated_at)
    values ('pending','pending','{"action":"signin","uuid":"owner"}',?,1,1)`)
      .bind(expires),
  ]);
});
afterEach(async () => runtime.dispose());

async function sessions() {
  return (
    await db.prepare("select id from member_session order by id").all<{ id: string }>()
  ).results.map((row) => row.id);
}
async function retained() {
  const tables = [
    "staff_session",
    "member_account",
    "member_verification",
    "member_user",
    "member_newsletters",
    "member_profile",
    "stripe_subscriptions",
  ];
  return Promise.all(
    tables.map(
      async (table) =>
        (await db.prepare("select * from " + table + " order by rowid").all()).results,
    ),
  );
}

async function activeSubscription() {
  const paid = (await listTiers(db)).find((t) => t.type === "paid");
  assert(paid);
  await db.batch([
    db.prepare("INSERT INTO stripe_customers (customer_id,member_id) VALUES ('cus',?)").bind(id),
    db.prepare("INSERT INTO stripe_products (product_id,tier_id) VALUES ('prod',?)").bind(paid.id),
  ]);
  await applySubscriptionEvent(
    db,
    {
      eventId: "evt",
      created: 1750000000,
      subscriptionId: "sub",
      memberId: id,
      customerId: "cus",
      priceId: "monthly",
      productId: "prod",
      tierId: paid.id,
      amount: 500,
      currency: "usd",
      interval: "month",
      status: "active",
      startDate: "2026-03-03T10:00:00.000Z",
      currentPeriodEnd: "2026-04-03T10:00:00.000Z",
      cancelAtPeriodEnd: false,
    },
    null,
  );
  expect(await getMember(db, id)).toMatchObject({ status: "paid", subscribed: true });
}
test("Admin deletion ends only the selected reader's sessions and can be repeated", async () => {
  await activeSubscription();
  const original = await retained();
  expect(await sessions()).toEqual(["one", "other", "two"]);
  expect(await revokeMemberSessions(db, "owner", "owner")).toBe("missing");
  expect(await revokeMemberSessions(db, "owner", "missing")).toBe("missing");
  expect(await sessions()).toEqual(["one", "other", "two"]);
  expect(await revokeMemberSessions(db, "owner", id)).toBe("revoked");
  expect(await sessions()).toEqual(["other"]);
  expect(await revokeMemberSessions(db, "owner", id)).toBe("revoked");
  expect(await sessions()).toEqual(["other"]);
  // A comparison failure must not print account, session or verification records.
  expect(isDeepStrictEqual(await retained(), original)).toBe(true);
});

test("A demoted or disabled staff member cannot end reader sessions", async () => {
  const update = (role: string, status: string) =>
    db.prepare("update staff_user set role=?,status=? where id='writer'").bind(role, status).run();
  await update("Administrator", "active");
  await update("Editor", "active");
  expect(await revokeMemberSessions(db, "writer", id)).toBe("forbidden");
  expect(await revokeMemberSessions(db, "writer", "unknown")).toBe("forbidden");
  await update("Administrator", "inactive");
  expect(await revokeMemberSessions(db, "writer", id)).toBe("forbidden");
  expect(await revokeMemberSessions(db, "missing", id)).toBe("forbidden");
  expect(await sessions()).toEqual(["one", "other", "two"]);
  await update("Super Editor", "active");
  expect(await revokeMemberSessions(db, "writer", id)).toBe("revoked");
  expect(await sessions()).toEqual(["other"]);
});

test("An integration must still hold its own Admin credential at deletion", async () => {
  const issued = await addIntegration(db, "owner", { name: "Reader desk" });
  assert(issued);
  const admin = issued.api_keys.find((key) => key.type === "admin");
  const content = issued.api_keys.find((key) => key.type === "content");
  assert(admin && content);
  const actor = { integrationId: issued.id, keyId: admin.id };
  expect(await revokeMemberSessions(db, { ...actor, keyId: content.id }, id)).toBe("forbidden");
  expect(await revokeMemberSessions(db, { ...actor, integrationId: "other" }, id)).toBe(
    "forbidden",
  );
  expect(await deleteIntegration(db, "owner", issued.id)).toBe(true);
  expect(await revokeMemberSessions(db, actor, id)).toBe("forbidden");
  expect(await sessions()).toEqual(["one", "other", "two"]);
  const next = await addIntegration(db, "owner", { name: "Replacement" });
  const valid = next?.api_keys.find((key) => key.type === "admin");
  assert(next && valid);
  expect(await revokeMemberSessions(db, { integrationId: next.id, keyId: valid.id }, id)).toBe(
    "revoked",
  );
  expect(await sessions()).toEqual(["other"]);
});
