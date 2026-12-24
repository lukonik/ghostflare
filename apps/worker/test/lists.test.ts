import { expect, test } from "vitest";
import { renderLexical } from "../src/posts/lexical";
import { contentText } from "../src/posts/plaintext";
import { paragraphText } from "../src/source";

const render = (...children: object[]) =>
  renderLexical(JSON.stringify({ root: { type: "root", children } }), "https://example.test");
const text = (text: string) => ({ type: "extended-text", text });
const item = (...children: object[]) => ({ type: "listitem", children });
const numbered = {
  type: "list",
  listType: "number",
  children: [item(text("One")), item(text("Two"))],
};

test("list type sets the tag and only whole, non-default starts are serialized", () => {
  const items = "<li>One</li><li>Two</li>";
  for (const start of [undefined, 1, 1.5, "two"]) {
    expect(render({ ...numbered, start })).toBe(`<ol>${items}</ol>`);
  }
  for (const start of [-2, 0, 8]) {
    expect(render({ ...numbered, tag: "ul", start })).toBe(`<ol start="${start}">${items}</ol>`);
  }
  expect(render({ ...numbered, listType: "bullet", start: 2 })).toBe(`<ul start="2">${items}</ul>`);
});

test("empty items, breaks and inline formatting retain their positions", () => {
  const list = {
    ...numbered,
    start: 9,
    children: [
      item(text("Down"), { type: "linebreak" }, { ...text("A & B"), format: 3 }),
      item({ type: "link", url: "#next", children: [text("Next")] }),
      item(),
    ],
  };
  const html = render(list, { type: "paragraph", children: [] });
  expect(html).toBe(
    '<ol start="9"><li>Down<br><strong><em>A &amp; B</em></strong></li>' +
      '<li><a href="#next">Next</a></li><li></li></ol>',
  );
  expect(contentText(html)).toBe(" 9.  Down\n     A & B\n 10. Next\n 11. ");
  expect(paragraphText(html)).toBe("Down A & B Next");
});

test("plaintext separates lists from prose and restarts numbering for each list", () => {
  const html = render({ ...numbered, start: -1 }, numbered);
  expect(contentText("<p>Before</p>" + html + "<p>After</p>")).toBe(
    "Before\n\n -1. One\n 0.  Two\n\n 1. One\n 2. Two\n\nAfter",
  );
});

test("unsupported list content is rejected instead of silently losing items", () => {
  expect(() => render({ ...numbered, children: [text("Missing item")] })).toThrow();
  expect(() =>
    render({ ...numbered, children: [item({ ...numbered, children: [text("Missing item")] })] }),
  ).toThrow();
  expect(() => render({ ...numbered, listType: "check" })).toThrow();
});

test("shared formats span breaks but close at links and item boundaries", () => {
  const bold = { ...text("B"), format: 1 };
  const both = { ...text("X"), format: 3 };
  const italic = { ...text("I"), format: 2 };
  const link = { type: "link", url: "#next", children: [both, italic] };
  expect(
    render({
      ...numbered,
      children: [item(bold, { type: "linebreak" }, both, link, bold), item(bold)],
    }),
  ).toBe(
    '<ol><li><strong>B<br><em>X</em></strong><a href="#next"><em><strong>X</strong>I</em></a>' +
      "<strong>B</strong></li><li><strong>B</strong></li></ol>",
  );
});

const bullets = (...children: object[]) => ({ type: "list", listType: "bullet", children });

test("a nested list belongs to the preceding item without incrementing its number", () => {
  const branch = bullets(item(text("Pier")), item(numbered), item(text("Slip")));
  const html = render({
    ...numbered,
    start: 9,
    children: [item(text("North")), item(branch), item(text("South"))],
  });
  expect(html).toBe(
    '<ol start="9"><li>North<ul><li>Pier<ol><li>One</li><li>Two</li></ol></li>' +
      "<li>Slip</li></ul></li><li>South</li></ol>",
  );
  expect(contentText(html)).toBe(
    " 9.  North\n     * Pier\n       1. One\n       2. Two\n     * Slip\n 10. South",
  );
});

test("indenting the first item keeps the list without adding a parent marker", () => {
  const only = render(bullets(item(numbered)));
  expect(only).toBe("<ul><ol><li>One</li><li>Two</li></ol></ul>");
  expect(contentText(only)).toBe(" 1. One\n 2. Two");
  const first = render(bullets(item(numbered), item(text("End"))));
  expect(contentText(first)).toBe("    1. One\n    2. Two\n\n * End");
});

test("nested breaks, empty items and adjacent wrappers retain the correct indentation", () => {
  const inner = bullets(item(text("A"), { type: "linebreak" }, text("B")), item(text("C")));
  expect(contentText(render(bullets(item(), item(inner), item(text("D")))))).toBe(
    " * * A\n     B\n   * C\n * D",
  );
  const html = render(bullets(item(text("Start")), item(inner), item(numbered), item(text("End"))));
  expect(html).toBe(
    "<ul><li>Start<ul><li>A<br>B</li><li>C</li></ul></li>" +
      "<ol><li>One</li><li>Two</li></ol><li>End</li></ul>",
  );
  expect(contentText(html)).toBe(
    " * Start\n   * A\n     B\n   * C\n    1. One\n    2. Two\n\n * End",
  );
});

test("links and unsupported descendants still pass through validation at depth", () => {
  const nested = (child: object) => bullets(item(numbered), item(bullets(item(child))));
  expect(() =>
    render(nested({ type: "link", url: "javascript:void(0)", children: [text("X")] })),
  ).toThrow();
  expect(() => render(nested({ type: "paywall" }))).toThrow();
});

test("mixed direct items follow Ghost's first-child rule without skipping link checks", () => {
  const list = bullets(
    item(text("Before"), numbered, text("After")),
    item(numbered, text("Hidden")),
  );
  expect(render(list)).toBe("<ul><li>BeforeOneTwoAfter<ol><li>One</li><li>Two</li></ol></li></ul>");
  const invalid = { type: "link", url: "javascript:void(0)", children: [text("X")] };
  expect(() => render(bullets(item(numbered, invalid)))).toThrow("Unsupported card link");
});

test("list line breaks keep nonbreaking spaces and empty leading lists do not add a blank row", () => {
  expect(contentText("<ul><li>A<br>&nbsp;B</li><li>C</li></ul>")).toBe(" * A\n   \u00a0B\n * C");
  expect(contentText("<ul><li>A<ul><li>B&nbsp;<br>C</li></ul></li></ul>")).toBe(
    " * A\n   * B\u00a0\n     C",
  );
  expect(contentText("<ul><ul></ul><li>C</li></ul>")).toBe("   \n * C");
});
