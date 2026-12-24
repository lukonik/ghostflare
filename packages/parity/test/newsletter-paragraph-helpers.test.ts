import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { formats, withLegacyEmail } from "../legacy-email";
import { admin } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const greeting = "Welcome %%{first_name}%% and {name}";
const repeat = "Again %%{first_name}%%, %%{first_name}%% and %%{route}%%.";
const gated = "Members aboard %%{name}%%.";

function paragraph(text: string) {
  return JSON.parse(content(text).lexical).root.children[0];
}

test("marked paragraph helpers personalize newsletter previews without rewriting the draft", async () => {
  await withLegacyEmail(37600, async ({ staff, preview }) => {
    const split = paragraph("Hello %%{first_");
    const leaf = split.children[0];
    split.children.push(
      { ...leaf, text: "name}%% and " },
      { ...leaf, format: 1, text: "%%{name}%%" },
    );
    const children = [
      paragraph(greeting),
      paragraph(repeat),
      split,
      { type: "paywall", version: 1 },
      paragraph(gated),
    ];
    const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
    const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>("Save greeting", 201, () =>
      staff.post(admin + "posts/", {
        params: { formats },
        data: { posts: [{ title: "Crossing", lexical, visibility: "paid" }] },
      }),
    );
    const web =
      `<p>${greeting}</p><p>${repeat}</p>` +
      "<p>Hello %%{first_name}%% and <strong>%%{name}%%</strong></p>" +
      `<!--members-only--><p>${gated}</p>`;
    for (const status of ["free", "paid", "all"] as const) {
      const { article, preheader, plaintext } = await preview(posts[0], status);
      const lines = [
        "Welcome Jamie and {name}",
        "Again Jamie, Jamie and %%{route}%%.",
        "Hello Jamie and Jamie Larson",
      ];
      if (status !== "free") lines.push("Members aboard Jamie Larson.");
      // The free article continues with the publication's upgrade prompt.
      const paragraphs = (await article.locator("p").allTextContents()).slice(0, lines.length);
      if (changed && status === "paid") paragraphs[0] = greeting;
      expect.soft(paragraphs, status + " article").toEqual(lines);
      expect
        .soft(await article.locator("strong").allTextContents(), status + " emphasis")
        .toEqual(["Jamie Larson"]);
      const message = lines.join("\n\n");
      expect.soft(preheader, status + " preheader").toBe(message);
      expect.soft(plaintext, status + " plaintext").toContain(message);
      if (status === "free") {
        expect.soft(await article.textContent()).not.toContain("Members aboard");
        expect.soft(plaintext).not.toContain("Members aboard");
      }
    }
    const { posts: saved } = await checkedAdminJson<{ posts: AdminPost[] }>(
      "Read greeting",
      200,
      () => staff.get(admin + "posts/" + posts[0].id + "/", { params: { formats } }),
    );
    for (const post of [posts[0], saved[0]]) {
      expect(JSON.parse(post.lexical ?? "").root.children).toEqual(children);
      expect(post.html).toBe(web);
    }
  });
});
