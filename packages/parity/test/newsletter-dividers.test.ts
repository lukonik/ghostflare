import { expect, test } from "vitest";
import { content } from "../../database/test/content";
import { checkedAdminJson, type AdminPost } from "../admin-client-helpers";
import { formats, withLegacyEmail } from "../legacy-email";
import { admin } from "../member-helpers";

const changed = import.meta.env.MODE === "changed";
const lead = "The ferry arrives at dusk.";
const note = "Keep this email for check-in.";
const middle = "The cabin number is seven.";
const end = "The cabin code is violet.";

function paragraph(text: string) {
  return JSON.parse(content(text).lexical).root.children[0];
}

test("Newsletter previews keep both saved markers and gate at the first of two repeated dividers", async () => {
  await withLegacyEmail(37800, async ({ staff, preview }) => {
    const divider = { type: "paywall", version: 1 };
    const children = [
      paragraph(lead),
      { type: "email", version: 1, html: `<p>${note}</p>` },
      divider,
      paragraph(middle),
      divider,
      paragraph(end),
    ];
    const lexical = JSON.stringify({ root: { type: "root", version: 1, children } });
    const web = [lead, middle, end].map((line) => `<p>${line}</p>`).join("<!--members-only-->");
    const webText = [lead, middle, end].join("\n\n");
    for (const visibility of ["public", "paid"]) {
      const title = "Evening sailing " + visibility;
      const { posts } = await checkedAdminJson<{ posts: AdminPost[] }>(title, 201, () =>
        staff.post(admin + "posts/", {
          params: { formats },
          data: { posts: [{ title, lexical, visibility }] },
        }),
      );
      for (const status of ["free", "paid", "all"] as const) {
        const { article, html, preheader, plaintext } = await preview(posts[0], status);
        const label = visibility + " " + status;
        const locked = visibility === "paid" && status === "free";
        const lines = locked ? [lead, note] : [lead, note, middle, end];
        const expected = lines.join("\n\n");
        expect.soft(preheader, label + " preheader").toBe(status === "free" ? expected : webText);
        const paragraphs = await article.locator("p").allTextContents();
        expect.soft(paragraphs.slice(0, lines.length), label + " article").toEqual(lines);
        expect.soft(plaintext, label + " plaintext").toContain(expected);
        expect
          .soft(html.match(/Become a paid member/g) ?? [], label + " upgrade")
          .toHaveLength(locked ? 1 : 0);
        if (locked) {
          const observed = changed ? html + middle : html;
          const decoded = await article.innerText();
          for (const marker of [middle, end]) {
            expect.soft(observed.includes(marker), label + " raw HTML " + marker).toBe(false);
            expect.soft(decoded, label + " article").not.toContain(marker);
            expect.soft(plaintext.includes(marker), label + " plaintext " + marker).toBe(false);
          }
        }
      }
      const { posts: saved } = await checkedAdminJson<{ posts: AdminPost[] }>(
        title + " read",
        200,
        () => staff.get(admin + "posts/" + posts[0].id + "/", { params: { formats } }),
      );
      for (const post of [posts[0], saved[0]]) {
        expect(JSON.parse(post.lexical ?? "").root.children).toEqual(children);
        expect(post).toMatchObject({ visibility, html: web, plaintext: webText });
      }
    }
  });
});
