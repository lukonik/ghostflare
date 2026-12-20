import { z } from "zod";

export const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const text = z.object({
  type: z.enum(["extended-text", "text"]),
  text: z.string(),
  format: z.number().int().min(0).max(31).default(0),
  style: z.literal("").optional(),
});
const paragraph = z.object({
  type: z.literal("paragraph"),
  children: z.array(z.union([text, z.object({ type: z.literal("linebreak") })])),
});
const document = z.object({
  root: z.object({ type: z.literal("root"), children: z.array(paragraph) }),
});

// Validate a rendering view. Persist the original JSON, including Koenig's
// version, direction and editor metadata, without reserializing the view.
export function renderLexical(serialized: string) {
  const { root } = document.parse(JSON.parse(serialized));
  return root.children
    .map((block) => {
      const inner = block.children
        .map((leaf) => {
          if (leaf.type === "linebreak") return "<br>";
          let value = escapeHtml(leaf.text);
          for (const [flag, tag] of [
            [16, "code"],
            [8, "u"],
            [4, "s"],
            [2, "em"],
            [1, "strong"],
          ] as const) {
            if (leaf.format & flag) value = "<" + tag + ">" + value + "</" + tag + ">";
          }
          return value;
        })
        .join("");
      return "<p>" + inner + "</p>";
    })
    .join("");
}
