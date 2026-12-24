import { expect, test } from "vitest";
import { renderLexical } from "../src/posts/lexical";
import { contentText } from "../src/posts/plaintext";
import { paragraphText } from "../src/source";

const origin = "https://example.test";
const email = {
  status: "free",
  postUrl: origin + "/post/",
  unsubscribe: origin + "/unsubscribe/",
} as const;
const text = (text: string, format = 0) => ({ type: "extended-text", text, format });
const quote = (...children: object[]) => ({ type: "quote", format: "center", children });
const br = { type: "linebreak" };
const document = (...children: object[]) => JSON.stringify({ root: { type: "root", children } });

test("flat quotes preserve inline runs, encode text and only add inner paragraphs for email", () => {
  const html = 'A &amp; " &lt; &gt;<strong>B<em>C</em></strong><em>D</em>';
  for (const type of ["quote", "extended-quote"]) {
    const block = quote(text('A & " < >'), text("B", 1), text("C", 3), text("D", 2));
    const serialized = document({ ...block, type });
    expect(renderLexical(serialized, origin)).toBe(`<blockquote>${html}</blockquote>`);
    expect(renderLexical(serialized, origin, email)).toBe(
      `<blockquote><p>${html}</p></blockquote>`,
    );
  }
});

test("quote breaks survive in API text and separate adjacent Source labels", () => {
  const html = renderLexical(
    document(quote(br, text("  Walk   here "), br, br, text("again"), br), quote(text("Next"))),
    origin,
  );
  expect(contentText(html)).toBe("\nWalk here\n\nagain\n\n\nNext");
  expect(paragraphText(html)).toBe("Walk here again Next");
});

test("a major heading starts after three newlines, a minor one after two", () => {
  const html =
    "<p>Lead</p><h1>One</h1><h2>Two</h2><h3>Three</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6><p>End</p>";
  expect(contentText(html)).toBe("Lead\n\n\nOne\n\n\nTwo\n\n\nThree\n\nFour\n\nFive\n\nSix\n\nEnd");
  expect(contentText("<blockquote>Note</blockquote><h2>Start</h2>")).toBe("Note\n\n\nStart");
});

test("unrenderable quote children fail without dropping their contents", () => {
  for (const child of [
    quote(text("nested")),
    { type: "image" },
    { type: "link", url: "file:///notes", children: [text("notes")] },
  ]) {
    expect(() => renderLexical(document(quote(child)), origin)).toThrow();
  }
});
