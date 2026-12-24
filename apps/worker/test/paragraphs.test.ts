import { expect, test } from "vitest";
import { renderLexical } from "../src/posts/lexical";
import { contentText } from "../src/posts/plaintext";

const origin = "https://example.test";
const email = {
  status: "free",
  postUrl: origin + "/post/",
  unsubscribe: origin + "/unsubscribe/",
} as const;
const text = (text: string, format = 0) => ({ type: "extended-text", text, format });
const paragraph = (...children: object[]) => ({ type: "paragraph", children });
const link = (url: string) => ({ type: "link", url, children: [text(" ")] });
const br = { type: "linebreak" };
const document = (...children: object[]) => JSON.stringify({ root: { type: "root", children } });

test("only the last paragraph with blank text is removed from web and email", () => {
  for (const last of [
    paragraph(),
    paragraph(text("")),
    paragraph(text("   ", 1), br),
    paragraph(link("/north/")),
    paragraph(paragraph(text(" "))),
  ]) {
    const body = document(paragraph(text("Start")), paragraph(text("", 1)), last);
    expect(renderLexical(body, origin)).toBe("<p>Start</p><p></p>");
    expect(renderLexical(body, origin, email)).toBe("<p>Start</p><p></p>");
  }
});

test("direct writes render nested paragraphs inside the outer paragraph in order", () => {
  const inner = paragraph(text("Pier <1>", 1), br, text("Boat", 2));
  const body = document(paragraph(text("At "), paragraph(inner), paragraph(text(" B")), text(".")));
  const html = "<p>At <strong>Pier &lt;1&gt;</strong><br><em>Boat</em> B.</p>";
  expect(renderLexical(body, origin)).toBe(html);
  expect(renderLexical(body, origin, email)).toBe(html);
});

test("paragraph cleanup still validates links and rejects unsupported children", () => {
  const blank = paragraph(paragraph(link("file:///notes")));
  expect(() => renderLexical(document(blank), origin)).toThrow("Unsupported card link");
  const card = paragraph(paragraph({ type: "image" }));
  expect(() => renderLexical(document(card), origin)).toThrow();
});

test("API text keeps blank paragraph boundaries and explicit breaks after the first text", () => {
  expect(contentText("<p></p><p>Start</p><p>  </p><p>End</p><p></p>")).toBe("Start\n\n\n\nEnd\n\n");
  expect(contentText("<p>Start</p><p><br></p><p>End</p>")).toBe("Start\n\n\n\n\nEnd");
  expect(contentText("<p> A <br> B </p>")).toBe("A\nB");
});
