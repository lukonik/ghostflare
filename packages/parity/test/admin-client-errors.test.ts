import { setTimeout } from "node:timers/promises";
import { createRequire } from "node:module";
import { assert, expect, test } from "vitest";
import {
  adminClientCall,
  adminIntegration,
  adminPosts,
  adminVersion,
  checkedAdminJson,
  type AdminPost,
  type AdminPosts,
  type ApiKey,
  type Edit,
} from "../admin-client-helpers";
import { inviteAuthor } from "../author-helpers";
import { content } from "../../database/test/content";
import { admin, withMemberPublication } from "../member-helpers";

type AdminError = {
  type?: string;
  message?: string;
  context?: string | null;
  details?: unknown;
  property?: string | null;
  help?: string | null;
  code?: string | null;
  id?: string;
  ghostErrorCode?: string | null;
};

const require = createRequire(import.meta.url);
const generateToken: (
  key: string,
  audience: string,
) => string = require("@tryghost/admin-api/lib/token");
const postRoute = admin + "posts/";
const conflict = "Saving failed! Someone else is editing this post.";

function errorFields(error: AdminError, secrets: string[]) {
  const { type, message, context, details, property, help, code, id, ghostErrorCode } = error;
  const fields = { type, message, context, details, property, help, code, id, ghostErrorCode };
  const serialized = JSON.stringify(fields);
  assert(
    !secrets.some((secret) => serialized.includes(secret)) &&
      !/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/.test(serialized),
    "Edit error fields must not disclose credentials",
  );
  return fields;
}

function persisted(post: AdminPost) {
  const { id, title, status, visibility, updated_at, published_at, lexical, authors } = post;
  return {
    id,
    title,
    status,
    visibility,
    updated_at,
    published_at,
    lexical,
    authors: authors.map(({ id }) => id),
  };
}

test("The unchanged Admin client rejects invalid, stale and unauthorized edits and keeps saved posts", async () => {
  await withMemberPublication(
    async ({ page, password, owner, origin, openViewer, mailUrl }) => {
      const { posts: integration, adminKey } = await adminIntegration(
        page,
        origin,
        password,
        "Harbor desk",
      );
      const competitor = adminPosts(origin, adminKey);

      const authorPage = await openViewer();
      const author = await adminClientCall("Invite and sign in as Author", () =>
        inviteAuthor(page, authorPage, mailUrl, origin),
      );
      const { apiKey: personal } = await checkedAdminJson<{ apiKey: ApiKey }>(
        "Read the Author's own key",
        200,
        () => authorPage.request.get(admin + "users/me/token/"),
      );
      assert(
        personal.type === "admin" && personal.user_id === author.id,
        "Expected the Author's key",
      );
      const staffKey = personal.id + ":" + personal.secret;
      const staff = adminPosts(origin, staffKey);
      const secrets = [password, adminKey, adminKey.split(":")[1], personal.secret, staffKey];

      const original = await adminClientCall("Create the integration draft", () =>
        integration.add({
          title: "Draft harbor report",
          lexical: content("Retain this paragraph.").lexical,
        }),
      );
      expect(original.authors.map(({ id }) => id)).toEqual([owner.id]);
      const own = await adminClientCall(
        "Create the Author's own draft with the same personal key",
        () => staff.add({ title: "Author's own harbor report", authors: [{ id: author.id }] }),
      );
      expect(own.authors.map(({ id }) => id)).toEqual([author.id]);

      async function read(id: string) {
        return adminClientCall("Fresh draft read after edit", () => integration.read({ id }));
      }

      async function rejectEdit(
        actor: AdminPosts,
        credential: string,
        input: Edit,
        saved: AdminPost,
        label: string,
        expectedStatus: number,
        expectedError: AdminError,
      ) {
        const expected = {
          details: null,
          property: null,
          help: null,
          code: null,
          ghostErrorCode: null,
          id: expect.stringMatching(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
          ...expectedError,
        };
        let rejected: unknown;
        try {
          // The client removes the ID from its input while constructing the PUT.
          await actor.edit({ ...input });
        } catch (error) {
          rejected = error;
        }
        expect.soft(rejected instanceof Error, label + " client rejects the edit").toBe(true);
        if (rejected instanceof Error) {
          const actual = errorFields(rejected as AdminError, secrets);
          expect.soft(rejected.name === actual.type, label + " client error name").toBe(true);
          expect.soft(actual, label + " client error fields").toEqual(expected);
        }
        expect
          .soft(persisted(await read(saved.id)), label + " leaves saved post intact")
          .toEqual(persisted(saved));

        // The SDK exposes the Ghost error fields but discards the transport response.
        // Repeat the same rejected PUT with its token helper to inspect the HTTP contract.
        const { id, ...changes } = input;
        const response = await adminClientCall(label + " HTTP request", () =>
          fetch(origin + postRoute + id + "/", {
            method: "PUT",
            redirect: "manual",
            credentials: "omit",
            headers: {
              Authorization: "Ghost " + generateToken(credential, "/admin/"),
              "Accept-Version": adminVersion,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ posts: [changes] }),
          }),
        );
        const compared = { status: response.status };
        if (import.meta.env.MODE === "changed" && label === "Stale competing edit") {
          compared.status = 200;
        }
        expect.soft(compared.status, label + " HTTP status").toBe(expectedStatus);
        expect.soft(response.headers.get("content-type"), label).toContain("application/json");
        expect.soft(response.headers.get("cache-control"), label).toContain("private");
        expect.soft(response.headers.has("x-cache-invalidate"), label).toBe(false);
        const body = await adminClientCall(label + " JSON response", () => response.json());
        expect.soft(body.errors?.length, label + " error count").toBe(1);
        if (body.errors?.length === 1) {
          expect
            .soft(errorFields(body.errors[0], secrets), label + " HTTP error fields")
            .toEqual(expected);
        }
        expect
          .soft(persisted(await read(saved.id)), label + " HTTP check keeps post intact")
          .toEqual(persisted(saved));
      }

      await rejectEdit(
        integration,
        adminKey,
        { id: original.id, title: "Missing edit token" },
        original,
        "Missing updated_at",
        422,
        {
          type: "ValidationError",
          message: "Validation error, cannot edit post.",
          context: "Validation failed for 0.",
          property: "0",
          details: [
            {
              instancePath: "/posts/0",
              keyword: "required",
              message: "must have required property 'updated_at'",
              params: { missingProperty: "updated_at" },
              schemaPath: "#/properties/posts/items/required",
            },
          ],
        },
      );
      await rejectEdit(
        integration,
        adminKey,
        { id: original.id, updated_at: "invalid", title: "No revision" },
        original,
        "Malformed updated_at",
        422,
        {
          type: "ValidationError",
          message: "Validation error, cannot edit post.",
          context: "Validation failed for updated_at.",
          property: "updated_at",
          details: [
            {
              instancePath: "/posts/0/updated_at",
              keyword: "format",
              message: 'must match format "date-time"',
              params: { format: "date-time" },
              schemaPath: "#/properties/updated_at/format",
            },
          ],
        },
      );
      for (const [label, document] of [
        ["Invalid Lexical structure", { notLexical: true }],
        ["Empty Lexical root", { root: { type: "root", version: 1, children: [] } }],
      ] as const) {
        await rejectEdit(
          integration,
          adminKey,
          {
            id: original.id,
            updated_at: original.updated_at,
            title: "Invalid content attempt",
            lexical: JSON.stringify(document),
          },
          original,
          label,
          422,
          {
            type: "ValidationError",
            message: "Validation error, cannot edit post.",
            context:
              "Invalid lexical structure. setEditorState: the editor state is empty. Ensure the editor state's root node never becomes empty.",
            property: "lexical",
            help: "https://docs.ghost.org/publishing/",
          },
        );
      }

      const stale = await read(original.id);
      const secondCopy = await adminClientCall("Read the same post with another client", () =>
        competitor.read({ id: original.id }),
      );
      expect(secondCopy.updated_at).toBe(stale.updated_at);
      // SQLite's Ghost timestamps have second-level precision.
      const nextSecond = Date.parse(stale.updated_at) + 1000;
      await setTimeout(Math.max(0, nextSecond - Date.now()));
      const winner = await adminClientCall("Save the competing revision", () =>
        competitor.edit({
          id: secondCopy.id,
          updated_at: secondCopy.updated_at,
          title: "Saved elsewhere",
        }),
      );
      expect(
        Date.parse(winner.updated_at),
        "Competing revision advances updated_at",
      ).toBeGreaterThan(Date.parse(stale.updated_at));
      expect(winner.title).toBe("Saved elsewhere");
      const unchanged = await adminClientCall("Repeat the winning title from the older copy", () =>
        integration.edit({ id: stale.id, updated_at: stale.updated_at, title: winner.title }),
      );
      expect(persisted(unchanged)).toEqual(persisted(winner));
      await rejectEdit(
        integration,
        adminKey,
        {
          id: stale.id,
          updated_at: stale.updated_at,
          title: "Saved from a stale copy",
        },
        winner,
        "Stale competing edit",
        409,
        {
          type: "UpdateCollisionError",
          message: conflict,
          context: conflict,
          code: "UPDATE_COLLISION",
          details: {
            changedFields: ["title"],
            clientUpdatedAt: stale.updated_at,
            serverUpdatedAt: winner.updated_at,
          },
        },
      );
      await rejectEdit(
        integration,
        adminKey,
        { id: stale.id, updated_at: stale.updated_at, status: "published" },
        winner,
        "Stale publishing attempt",
        409,
        {
          type: "UpdateCollisionError",
          message: conflict,
          context: conflict,
          code: "UPDATE_COLLISION",
          details: {
            changedFields: ["status", "published_at"],
            clientUpdatedAt: stale.updated_at,
            serverUpdatedAt: winner.updated_at,
          },
        },
      );

      const denial = {
        type: "NoPermissionError",
        message: "Permission error, cannot edit post.",
        context: "You do not have permission to edit posts",
      };
      await rejectEdit(
        staff,
        staffKey,
        {
          id: winner.id,
          updated_at: winner.updated_at,
          title: "Author editing another writer's draft",
        },
        winner,
        "Author edits another writer's draft",
        403,
        denial,
      );
      await rejectEdit(
        staff,
        staffKey,
        {
          id: own.id,
          updated_at: own.updated_at,
          visibility: "members",
        },
        own,
        "Author changes own draft visibility",
        403,
        denial,
      );
    },
    { port: 2532 },
  );
});
