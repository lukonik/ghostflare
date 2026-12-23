import { expect, test } from "vitest";
import { renderLexical } from "../src/posts/lexical";
import { paragraphText } from "../src/source";

const text = (text: string) => ({ type: "text", text });
const heading = (tag: string, ...children: object[]) => ({
  type: "extended-heading",
  tag,
  children,
});
const render = (...children: object[]) =>
  renderLexical(JSON.stringify({ root: { type: "root", children } }), "https://example.test");

test("heading IDs use the visible label, including links and breaks, once per document", () => {
  const first = heading(
    "h2",
    text("Route"),
    { type: "linebreak" },
    {
      type: "link",
      url: "/north/",
      children: [text("North")],
    },
  );
  const label = '<h2 id="route-north">Route<br><a href="/north/">North</a></h2>';
  expect(render(first, heading("h3", text("Route North")))).toBe(
    label + '<h3 id="route-north-1">Route North</h3>',
  );
  expect(render(first)).toBe(label);
});

test("only numeric heading tags pass through, including levels beyond six", () => {
  expect(render(heading("other", text("A < B")), heading("h7", text("Next")))).toBe(
    '<h2 id="a-b">A &lt; B</h2><h7 id="next">Next</h7>',
  );
});

test("a trailing empty heading survives the empty paragraph cleanup", () => {
  expect(render(heading("h2"), { type: "paragraph", children: [] })).toBe('<h2 id=""></h2>');
  expect(render(heading("h2"))).toBe('<h2 id=""></h2>');
});

test("heading link labels use text escaping and excerpts decode spaces exactly once", () => {
  const html = render(
    heading("h2", {
      type: "link",
      url: "#next",
      children: [text(`"Jane's"\u00a0seat &nbsp;`)],
    }),
  );
  expect(html).toContain(`<a href="#next">"Jane's"&nbsp;seat &amp;nbsp;</a>`);
  expect(paragraphText(html)).toBe(`"Jane's" seat &nbsp;`);
});
