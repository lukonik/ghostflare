import type { APIResponse } from "playwright";
import { expect, test } from "vitest";
import {
  adminComments,
  authorName,
  json,
  membersComments,
  readerEmail,
  readerName,
  setMode,
  signInReader,
  staffLogin,
} from "../comment-fixture";
import { reportQueue, seedDiscussion } from "../discussion-fixture";
import { fixture } from "../fixture";
import { admin, identity, worker } from "../member-helpers";
import { singlePostFixture } from "../publication";
import { withLocation } from "../report-location-target";

const mode = import.meta.env.MODE;
const measured = worker && mode !== "strict";
const uuid = expect.stringMatching(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);

function privateJson(response: APIResponse) {
  expect(response.headers()["content-type"]).toContain("application/json");
  const cache = response.headers()["cache-control"];
  expect(cache).toContain("private");
  expect(cache).toContain("no-store");
}

function location(row: Record<string, unknown>) {
  return Object.hasOwn(row, "geolocation") ? row.geolocation : "absent";
}

test.each(["refused", "empty"] as const)("Reporter sign-in with lookup %s", async (lookup) => {
  await withLocation(lookup, async ({ staff, origin, password, openViewer, mailUrl, state }) => {
    await staffLogin(staff, fixture.email, password);
    await singlePostFixture(staff.request, origin);
    await setMode(staff, "all");
    const reporter = await openViewer();
    const reader = await openViewer();
    const guest = await openViewer();
    // Admin creates each account before the sign-in link exchange.
    const reporterId = await signInReader(reporter, staff, mailUrl, fixture.email, authorName, 1);
    const readerId = await signInReader(reader, staff, mailUrl, readerEmail, readerName, 2);
    expect(reporterId).not.toBe(readerId);
    const reporterUuid = await identity(reporter, true);
    expect(reporterUuid).toEqual(uuid);
    await identity(guest, false);

    const { id, child, postId } = await seedDiscussion(staff, reporter, reader, 1280);
    expect(await reportQueue(staff)).toEqual([]);
    expect((await reporter.request.post(membersComments + child + "/report/")).status()).toBe(204);
    const queue = await reportQueue(staff);
    expect(queue).toMatchObject([
      {
        id: child,
        parent_id: id,
        status: "published",
        member: { id: readerId },
        count: { reports: 1 },
      },
    ]);

    const path = adminComments + child + "/reports/";
    async function details() {
      const response = await staff.request.get(path);
      privateJson(response);
      return json(response, 200, "Owner reads the report");
    }
    const first = await details();
    expect(first.meta.pagination).toEqual({
      page: 1,
      limit: 15,
      pages: 1,
      total: 1,
      next: null,
      prev: null,
    });
    expect(first.comment_reports).toHaveLength(1);
    const [report] = first.comment_reports;
    expect(report).toMatchObject({
      id: expect.stringMatching(/^[a-f0-9]{24}$/),
      comment_id: child,
      member_id: reporterId,
      member: {
        id: reporterId,
        uuid: reporterUuid,
        transient_id: uuid,
        name: authorName,
        email: fixture.email,
        status: "free",
        can_comment: true,
      },
    });
    const saved = await state();
    const row = { id: report.id, comment_id: child, member_id: reporterId, status: "published" };
    const expected = lookup === "refused" ? null : "{}";
    expect(saved, "One persisted report on the published answer").toEqual(
      worker
        ? { reports: [row] }
        : {
            reports: [{ ...row, geolocation: expected }],
            lookups: lookup === "refused" ? { refused: 2, empty: 0 } : { refused: 0, empty: 2 },
          },
    );

    for (const [caller, page] of [
      ["Guest", guest],
      ["Reporter", reporter],
      ["Answer author", reader],
    ] as const) {
      const denied = await page.request.get(path);
      const observation = { status: denied.status() };
      const checked =
        mode === "changed-guest" && caller === "Guest"
          ? { ...observation, status: 200 }
          : observation;
      expect.soft(checked.status, caller + " report refusal").toBe(403);
      privateJson(denied);
      const body = await denied.text();
      expect(await denied.json()).toEqual({
        errors: [
          {
            type: "NoPermissionError",
            message: "Authorization failed",
            context:
              "Unable to determine the authenticated user or integration. Check that cookies are being passed through if using session authentication.",
            id: uuid,
            code: null,
            property: null,
            details: null,
            help: null,
            ghostErrorCode: null,
          },
        ],
      });
      const publicResponse = await page.request.get(membersComments + "post/" + postId + "/");
      const discussion = await json(publicResponse, 200, "Public discussion after reporting");
      expect(discussion.comments).toMatchObject([
        { id, replies: [{ id: child, status: "published" }] },
      ]);
      const publicBody = await publicResponse.text();
      for (const value of [
        report.id,
        report.member.transient_id,
        fixture.email,
        readerEmail,
        "geolocation",
        "comment_reports",
        '"reports"',
      ]) {
        expect(
          body.includes(value) || publicBody.includes(value),
          caller + " private report data",
        ).toBe(false);
      }
      expect(
        [child, reporterId, readerId, reporterUuid].some((value) => body.includes(value)),
        caller + " denied identity",
      ).toBe(false);
    }
    expect(await details()).toEqual(first);
    expect(await reportQueue(staff)).toEqual(queue);
    expect(await state()).toEqual(saved);
    const account = await json(
      await staff.request.get(admin + "members/" + reporterId + "/"),
      200,
      "Read saved member",
    );
    expect(account.members).toMatchObject([
      { id: reporterId, uuid: reporterUuid, email: fixture.email },
    ]);
    const observed = { ...report.member };
    if (mode === "changed") delete observed.geolocation;
    // The Worker currently supplies different constants in these two projections.
    expect
      .soft(location(observed), "Authorized reporter location")
      .toBe(measured ? "{}" : expected);
    expect
      .soft(location(account.members[0]), "Admin member location")
      .toBe(measured ? null : expected);
  });
});
