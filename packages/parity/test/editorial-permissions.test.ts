import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { APIResponse, Page } from "playwright";
import { assert, expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";
import { archive } from "../theme-helpers";

const posts = admin + "posts/";
const invites = admin + "invites/";
const themes = admin + "themes/";
const invitation = admin + "authentication/invitation/";
const me = admin + "users/me/?include=roles";
const email = "mate@example.test";

async function checked(response: APIResponse, status: number) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function denied(response: APIResponse, action: string, resource: string) {
  const verb = { add: "save", destroy: "delete", browse: "list" }[action] ?? action;
  const reason = `You do not have permission to ${action} ${resource}`;
  const error = (await checked(response, 403)).errors[0];
  expect(error).toMatchObject({
    type: "NoPermissionError",
    message:
      resource === "themes"
        ? reason
        : `Permission error, cannot ${verb} ${action === "browse" ? resource : resource.slice(0, -1)}.`,
    context: resource === "themes" ? null : reason,
  });
  expect(response.headers()["x-cache-invalidate"]).toBeUndefined();
}

type Article = { id: string; updated_at: string; title: string; status: string };

async function checkStaffDirectory(owner: Page, editor: Page, origin: string, adminRole: string) {
  let invitePosts = 0;
  for (const page of [owner, editor]) {
    await page.route(
      (url) => url.origin === origin && [admin + "users/", invites].includes(url.pathname),
      (route) => {
        const url = new URL(route.request().url());
        const method = route.request().method();
        if (method === "POST" && url.pathname === invites) invitePosts++;
        if (method !== "GET") return route.fallback();
        url.searchParams.set("limit", "1");
        return route.continue({ url: url.href });
      },
    );
  }

  for (const address of ["first-invite@example.test", "second-invite@example.test"]) {
    await checked(
      await owner.request.post(invites, {
        data: { invites: [{ email: address, role_id: adminRole }] },
      }),
      201,
    );
  }
  async function pendingInvite(page: number) {
    const result = await checked(
      await owner.request.get(invites, { params: { limit: 1, page } }),
      200,
    );
    expect(result.meta.pagination.total).toBe(2);
    expect(result.invites).toHaveLength(1);
    return result.invites[0] as { id: string; email: string; role_id: string };
  }
  const first = await pendingInvite(1);
  const second = await pendingInvite(2);
  expect(second.id).not.toBe(first.id);

  const directory = "/ghost/#/settings/staff";
  await editor.goto(directory);
  await editor.getByRole("button", { name: "Invite people" }).click();
  const form = editor.getByRole("dialog", { name: "Invite a new staff user" });
  await form.getByRole("textbox", { name: "Email address" }).fill(second.email);
  await form.getByRole("radio", { name: "Contributor", exact: true }).check();
  await form.getByRole("button", { name: "Send invitation" }).click();
  await form
    .getByRole("alert")
    .filter({ hasText: "A user with that email address was already invited." })
    .waitFor();
  expect(invitePosts, "Duplicate invite is blocked before POST").toBe(0);
  const retained = await checked(await owner.request.get(invites + second.id + "/"), 200);
  expect(retained.invites[0]).toMatchObject(second);

  await owner.goto(directory);
  await owner.getByTestId("owner-user").getByText(fixture.email, { exact: true }).waitFor();
  await owner.getByRole("tab", { name: "Editors" }).click();
  await owner.getByTestId("user-list-item").getByText(email, { exact: true }).waitFor();
  await owner.getByRole("tab", { name: "Invited" }).click();
  const inviteRow = (address: string) =>
    owner.getByTestId("user-invite").filter({ hasText: address });
  const secondRow = inviteRow(second.email);
  await secondRow.getByText("Administrator", { exact: true }).waitFor();
  await secondRow.getByRole("button", { name: "Revoke" }).click();
  await secondRow.waitFor({ state: "hidden" });
  expect((await owner.request.get(invites + second.id + "/")).status(), "Second-page revoke").toBe(
    404,
  );

  const staleRow = inviteRow(first.email);
  await staleRow.waitFor();
  const stalePath = invites + first.id + "/";
  expect((await owner.request.delete(stalePath)).status()).toBe(204);
  const [deleted] = await Promise.all([
    owner.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === stalePath && response.request().method() === "DELETE",
    ),
    staleRow.getByRole("button", { name: "Resend" }).click(),
  ]);
  expect(deleted.status(), "Resend checks the original invitation ID").toBe(404);
  await staleRow.waitFor({ state: "hidden" });
  expect(invitePosts, "A stale resend does not create an invitation").toBe(0);
  expect((await checked(await owner.request.get(invites), 200)).invites).toEqual([]);
}

test("The same staff session gains and loses editorial privileges as the owner changes its role", async () => {
  await withMemberPublication(async ({ page, openViewer, mailUrl, origin, owner, password }) => {
    const manager = page.request;
    const staff = await openViewer();
    const writer = staff.request;
    const login = admin + "session/";
    expect(
      (await manager.post(login, { data: { username: fixture.email, password } })).status(),
    ).toBe(201);
    const { roles }: { roles: { name: string; id: string }[] } = await checked(
      await manager.get(admin + "roles/"),
      200,
    );
    const roleId = (name: string) => {
      const role = roles.find((r) => r.name === name);
      assert(role, `Missing ${name} role`);
      return role.id;
    };
    const invite = (role: string, to: string) => ({
      data: { invites: [{ role_id: roleId(role), email: to }] },
    });
    const invited = await manager.post(invites, invite("Contributor", email));
    expect((await checked(invited, 201)).invites[0]).toMatchObject({ email, status: "sent" });
    const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
    const href = messages.find((message) => message.to === email)?.invitationLink;
    assert(href && new URL(href).origin === origin, "Expected an isolated staff signup link");
    const token = decodeURIComponent(new URL(href).pathname.split("/")[3]);
    const secret = randomUUID();
    const signup = {
      data: { invitation: [{ token, name: "First Mate", email, password: secret }] },
    };
    const accepted = await writer.post(invitation, signup);
    expect(await checked(accepted, 200)).toEqual({
      invitation: [{ message: "Invitation accepted." }],
    });
    const replay = await writer.post(invitation, signup);
    expect((await checked(replay, 404)).errors[0].type).toBe("NotFoundError");
    expect(
      (await writer.post(login, { data: { username: email, password: secret } })).status(),
    ).toBe(201);
    const person = (await checked(await writer.get(me), 200)).users[0];
    expect(person.roles[0].name).toBe("Contributor");

    const userPath = (id: string) => admin + "users/" + id + "/";
    const assignment = (name: string) => ({ data: { users: [{ roles: [{ id: roleId(name) }] }] } });
    async function change(name: string) {
      const response = await manager.put(userPath(person.id), assignment(name));
      expect(response.status(), "Assign " + name).toBe(200);
      const current = (await checked(await writer.get(me), 200)).users[0];
      expect(current).toMatchObject({ id: person.id, roles: [{ name }] });
    }
    if (worker) {
      // Unimplemented staff lifecycle operations must not report success
      // or grant a browser user an integration role. See G02.
      const mixed = { roles: [{ id: roleId("Editor") }], status: "inactive" };
      expect((await manager.put(userPath(person.id), { data: { users: [mixed] } })).status()).toBe(
        422,
      );
      expect(
        (await manager.put(userPath(person.id), assignment("Admin Integration"))).status(),
      ).toBe(403);
      expect((await checked(await writer.get(me), 200)).users[0]).toMatchObject({
        status: "active",
        roles: [{ name: "Contributor" }],
      });
    }
    const path = (post: Article) => posts + post.id + "/";
    const data = (post: object) => ({ data: { posts: [post] } });
    const own = { authors: [{ id: person.id }] };
    const tags = admin + "tags/";
    const createTag = (name: string) => writer.post(tags, { data: { tags: [{ name }] } });
    const topic = (
      await checked(await manager.post(tags, { data: { tags: [{ name: "Tides" }] } }), 201)
    ).tags[0];
    const topicPath = tags + topic.id + "/";
    const renameTag = () => writer.put(topicPath, { data: { tags: [{ name: "Tide charts" }] } });
    for (const source of [tags, topicPath]) expect((await writer.get(source)).status()).toBe(200);
    await denied(await createTag("Crew"), "add", "tags");
    await denied(await renameTag(), "edit", "tags");
    await denied(await writer.delete(topicPath), "destroy", "tags");
    const add = (input: object) => writer.post(posts, data({ title: "At sea", ...input }));
    const edit = (post: Article, input: object) =>
      writer.put(path(post), data({ updated_at: post.updated_at, ...input }));
    const saved = async (result: APIResponse, status = 200): Promise<Article> =>
      (await checked(result, status)).posts[0];
    const read = async (post: Article) => saved(await manager.get(path(post)));
    const activate = () => writer.put(themes + "source/activate/");
    const original = await saved(await manager.post(posts, data({ title: "Owner draft" })), 201);
    const another = { authors: [{ id: owner.id }] };
    const pages = admin + "pages/";
    const createPage = (title: string) => ({ data: { pages: [{ title, ...own }] } });
    const assigned = (await checked(await manager.post(pages, createPage("Assigned draft")), 201))
      .pages[0];
    const pagePath = pages + assigned.id + "/";
    const ownerPage = (
      await checked(
        await manager.post(pages, {
          data: { pages: [{ title: "Staff only" }] },
        }),
        201,
      )
    ).pages[0];

    async function checkPageAccess(role: string) {
      const current = (await checked(await writer.get(pagePath), 200)).pages[0];
      const attempt = await writer.post(pages, createPage(role + " page"));
      expect((await checked(attempt, 403)).errors[0]).toMatchObject({
        message: "Permission error, cannot save page.",
        context: "You do not have permission to add posts",
      });
      const edit = (draft: Article) =>
        writer.put(pages + draft.id + "/", {
          data: { pages: [{ title: role + " revision", updated_at: draft.updated_at }] },
        });
      expect((await checked(await edit(current), 200)).pages[0].title).toBe(role + " revision");
      expect((await checked(await edit(ownerPage), 403)).errors[0]).toMatchObject({
        message: "Permission error, cannot edit page.",
        context: "You do not have permission to edit posts",
      });
      expect(
        (await checked(await manager.get(pages + ownerPage.id + "/"), 200)).pages[0].updated_at,
      ).toBe(ownerPage.updated_at);
    }
    await checkPageAccess("Contributor");

    // Ghost's API permits a direct read. Admin defaults to a filtered list.
    expect((await saved(await writer.get(path(original)))).title).toBe(original.title);
    await denied(
      await writer.put(userPath(person.id), assignment("Administrator")),
      "edit",
      "users",
    );
    await denied(await writer.get(invites), "browse", "invites");
    await denied(await add({}), "add", "posts");
    await denied(await add(another), "add", "posts");
    await denied(await add({ ...own, status: "published" }), "add", "posts");
    const schedule = {
      status: "scheduled",
      published_at: new Date(Date.now() + 3_600_000).toISOString(),
    };
    await denied(await add({ ...own, ...schedule }), "add", "posts");
    const draft = await saved(await add({ ...own, tags: [{ id: topic.id }] }), 201);
    await denied(await edit(draft, schedule), "edit", "posts");
    expect(draft).toMatchObject({ tags: [], primary_tag: null });
    const filtered = await checked(
      await writer.get(posts + "?filter=authors.id:" + person.id),
      200,
    );
    expect(filtered.posts.map((p: Article) => p.id)).toEqual([draft.id]);
    expect(filtered.meta.pagination.total).toBe(1);
    await denied(await edit(original, own), "edit", "posts");
    await denied(await edit(draft, another), "edit", "posts");
    await denied(await writer.delete(path(original)), "destroy", "posts");
    expect((await read(original)).updated_at).toBe(original.updated_at);
    expect((await read(draft)).updated_at).toBe(draft.updated_at);
    const privateDraft = await saved(await edit(draft, { visibility: "members", tags: ["Crew"] }));
    expect(privateDraft).toMatchObject({ visibility: "members", status: "draft", tags: [] });
    expect((await manager.get(tags + "slug/crew/")).status()).toBe(404);
    expect((await writer.delete(path(privateDraft))).status()).toBe(204);
    expect((await manager.get(path(privateDraft))).status()).toBe(404);
    const image = { name: "deck.png", mimeType: "image/png", buffer: readFileSync("ferry.png") };
    expect(
      (await writer.post(admin + "images/upload/", { multipart: { file: image } })).status(),
    ).toBe(201);
    expect((await writer.get(themes)).status()).toBe(200);
    await denied(await writer.get(themes + "active/"), "read_active", "themes");
    await denied(
      await writer.post(themes + "upload/", { multipart: { file: archive("deck", "Deck") } }),
      "add",
      "themes",
    );
    await denied(await activate(), "activate", "themes");

    await change("Author");
    await checkPageAccess("Author");
    if (worker) {
      const tierPath = admin + "tiers/";
      await checked(
        await manager.post(tierPath, {
          data: { tiers: [{ name: "Crew privileges", currency: "usd", monthly_price: 500 }] },
        }),
        201,
      );
      const selection = (await checked(await writer.get(tierPath), 200)).tiers
        .filter((tier: { type: string }) => tier.type === "paid")
        .map(({ id }: { id: string }) => ({ id }));
      expect(selection).toHaveLength(2);
      const restricted = await saved(
        await manager.post(
          posts,
          data({ title: "Crew briefing", ...own, visibility: "tiers", tiers: selection }),
        ),
        201,
      );
      await denied(
        await edit(restricted, { tiers: [selection[0], selection[0]] }),
        "edit",
        "posts",
      );
      expect((await read(restricted)).updated_at).toBe(restricted.updated_at);
    }
    const scheduled = await saved(await add({ ...own, ...schedule }), 201);
    expect(scheduled.status).toBe("scheduled");
    await change("Contributor");
    await denied(await edit(scheduled, { status: "draft" }), "edit", "posts");
    await denied(await writer.delete(path(scheduled)), "destroy", "posts");
    expect((await read(scheduled)).updated_at).toBe(scheduled.updated_at);
    await change("Author");
    expect((await writer.delete(path(scheduled))).status()).toBe(204);
    const crew = (await checked(await createTag("Crew"), 201)).tags[0];
    await denied(await renameTag(), "edit", "tags");
    await denied(await writer.delete(topicPath), "destroy", "tags");
    expect((await writer.get(themes + "active/")).status()).toBe(200);
    // Pin the observed v6.85.0 failure separately from a permission refusal.
    const failed = await add({ ...own, visibility: "members" });
    expect((await checked(failed, 500)).errors[0]).toMatchObject({
      type: "InternalServerError",
      message: "Internal server error, cannot save post.",
    });
    const published = await saved(
      await add({ ...own, status: "published", tags: [{ id: crew.id }, "Watch"] }),
      201,
    );
    expect(published).toMatchObject({
      primary_tag: { id: crew.id },
      tags: [{ name: "Crew" }, { name: "Watch" }],
    });
    expect(published).toMatchObject({ status: "published", primary_author: { id: person.id } });
    await denied(await edit(published, { visibility: "members" }), "edit", "posts");
    await change("Contributor");
    const withdraw = await edit(published, { status: "draft" });
    expect(
      import.meta.env.MODE === "changed" ? 200 : withdraw.status(),
      "Demoted writer cannot withdraw",
    ).toBe(403);
    await denied(withdraw, "edit", "posts");
    await denied(await writer.delete(path(published)), "destroy", "posts");
    expect(await read(published)).toMatchObject({
      updated_at: published.updated_at,
      status: "published",
      visibility: "public",
    });

    await change("Super Editor");
    await checked(await writer.get(admin + "members/"), 200);
    const tiers = admin + "tiers/";
    const tierInput = {
      data: { tiers: [{ name: "Night watch", currency: "usd", monthly_price: 800 }] },
    };
    await checked(await writer.get(tiers), 200);
    await checked(await writer.post(tiers, tierInput), 403);
    expect((await checked(await renameTag(), 200)).tags[0].name).toBe("Tide charts");
    const revised = await saved(await edit(original, { title: "Revised" }));
    expect(revised).toMatchObject({ title: "Revised", primary_author: { id: owner.id } });
    await denied(await activate(), "activate", "themes");
    await change("Editor");
    await denied(await writer.get(admin + "members/"), "browse", "members");
    await checked(await writer.get(tiers), 200);
    await checked(await writer.post(tiers, tierInput), 403);
    await checked(
      await writer.post(admin + "members/", {
        data: { members: [{ email: "crew@example.test" }] },
      }),
      403,
    );
    const planned = await saved(await edit(revised, schedule));
    expect(planned.status).toBe("scheduled");
    const canceled = await saved(await edit(planned, { status: "draft", published_at: null }));
    expect(canceled).toMatchObject({ status: "draft", published_at: null });
    expect((await writer.delete(topicPath)).status()).toBe(204);
    expect((await manager.get(topicPath)).status()).toBe(404);
    const addedPage = await checked(await writer.post(pages, createPage("Editorial page")), 201);
    expect(addedPage.pages[0].status).toBe("draft");
    const reassigned = await saved(await edit(canceled, { ...own, visibility: "members" }));
    expect(reassigned).toMatchObject({ visibility: "members", primary_author: { id: person.id } });
    await denied(
      await writer.post(invites, invite("Administrator", "deck@example.test")),
      "add",
      "invites",
    );
    const pending = await checked(
      await writer.post(invites, invite("Contributor", "deck@example.test")),
      201,
    );
    expect((await manager.delete(invites + pending.invites[0].id + "/")).status()).toBe(204);
    if (worker) await checkStaffDirectory(page, staff, origin, roleId("Administrator"));
    await change("Administrator");
    await checked(await writer.get(admin + "members/"), 200);
    await checked(await writer.post(tiers, tierInput), 201);
    expect((await activate()).status()).toBe(200);
    await denied(await writer.put(userPath(owner.id), assignment("Author")), "edit", "users");
    expect((await checked(await manager.get(me), 200)).users[0].roles[0].name).toBe("Owner");
    await change("Author");
    await denied(await activate(), "activate", "themes");
    expect((await writer.delete(login)).status()).toBe(204);
    expect((await writer.get(me)).status()).toBe(403);
  });
});
