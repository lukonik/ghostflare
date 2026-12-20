import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { APIResponse, Page } from "playwright";
import { assert, expect } from "vitest";
import { admin } from "./member-helpers";

export const writerEmail = "harbor-writer@example.test";
export const writerProfile = {
  name: "Maya Torres",
  slug: "maya-torres",
  bio: "Reporting from the island ferries.",
  location: "West Harbor",
  website: "https://maya.example.test/",
  twitter: "@mayaferries",
};

async function checked(response: APIResponse, status: number, action: string) {
  expect(response.status(), action).toBe(status);
  return response.json();
}

export async function inviteAuthor(owner: Page, author: Page, mailUrl: string, origin: string) {
  const { roles }: { roles: { id: string; name: string }[] } = await checked(
    await owner.request.get(admin + "roles/?permissions=assign"),
    200,
    "Read assignable staff roles",
  );
  const role = roles.find(({ name }) => name === "Author");
  assert(role, "An owner can invite an Author");
  await checked(
    await owner.request.post(admin + "invites/", {
      data: { invites: [{ email: writerEmail, role_id: role.id }] },
    }),
    201,
    "Send the isolated staff invitation",
  );
  const messages: { to: string; invitationLink?: string }[] = await (await fetch(mailUrl)).json();
  const href = messages.find(({ to }) => to === writerEmail)?.invitationLink;
  assert(href && new URL(href).origin === origin, "Expected a disposable staff signup link");
  const token = decodeURIComponent(new URL(href).pathname.split("/")[3]);
  const password = randomUUID();
  await checked(
    await author.request.post(admin + "authentication/invitation/", {
      data: { invitation: [{ token, name: writerProfile.name, email: writerEmail, password }] },
    }),
    200,
    "Accept the staff invitation",
  );
  expect(
    (
      await author.request.post(admin + "session/", {
        data: { username: writerEmail, password },
      })
    ).status(),
    "Sign in as the Author",
  ).toBe(201);
  const {
    users: [writer],
  } = await checked(
    await author.request.get(admin + "users/me/?include=roles"),
    200,
    "Read the Author identity",
  );
  expect(writer).toMatchObject({ email: writerEmail, roles: [{ name: "Author" }] });

  const {
    images: [portrait],
  } = await checked(
    await author.request.post(admin + "images/upload/", {
      multipart: {
        file: {
          name: "harbor-portrait.png",
          mimeType: "image/png",
          buffer: readFileSync(new URL("./ferry.png", import.meta.url)),
        },
      },
    }),
    201,
    "Upload the Author portrait",
  );
  const { users } = await checked(
    await author.request.put(admin + "users/" + writer.id + "/", {
      data: { users: [{ ...writerProfile, profile_image: portrait.url }] },
    }),
    200,
    "Save the Author's public profile",
  );
  expect(users[0]).toMatchObject({ ...writerProfile, id: writer.id, profile_image: portrait.url });
  return { ...writerProfile, id: writer.id as string, profile_image: portrait.url as string };
}
