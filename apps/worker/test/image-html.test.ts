import { expect, test } from "vitest";
import { readerHtml } from "../src/posts/outbound-links";
import { renderLexical } from "../src/posts/lexical";

const origin = "https://example.test";
const src = origin + "/content/images/2026/01/dock.png";
const sized = (width: number) =>
  origin + "/content/images/size/w" + width + "/2026/01/dock.png " + width + "w";

test("the reader upgrades saved image cards without rewriting links, captions or examples", () => {
  const sample = '<pre><code>&lt;img src="sample"&gt;</code></pre>';
  const legacy = `<figure class="kg-card kg-image-card kg-width-wide kg-card-hascaption"><a href="${origin}/"><img src="${src}" class="kg-image" alt="A &amp; B" loading="lazy" width="1800" height="700"></a><figcaption>Dock</figcaption></figure>`;
  const candidates = [sized(600), sized(1000), sized(1600), src + " 1800w"].join(", ");
  const upgraded = legacy.replace(
    'height="700"',
    `height="700" srcset="${candidates}" sizes="(min-width: 1200px) 1200px"`,
  );
  expect(readerHtml(sample + legacy + upgraded, origin)).toBe(sample + upgraded + upgraded);
  const external = legacy.replace(src, src.replace(origin, "https://other.test"));
  expect(readerHtml(external, origin)).toBe(external);
  expect(readerHtml("", origin)).toBe("");
});

test("Koenig uses the exact original at a breakpoint and caps display dimensions independently", () => {
  const render = (width: number, height: number, cardWidth: string) =>
    renderLexical(
      JSON.stringify({
        root: { type: "root", children: [{ type: "image", src, width, height, cardWidth }] },
      }),
      origin,
    );
  expect(render(599, 200, "regular")).not.toContain("srcset");
  const exact = render(600, 200, "regular");
  expect(exact).toContain(`srcset="${src} 600w"`);
  expect(exact).not.toContain(" sizes=");
  const full = render(2700, 1050, "full");
  expect(full).toContain(
    `width="2000" height="778" srcset="${[600, 1000, 1600, 2400].map(sized).join(", ")}"`,
  );
  expect(full).not.toContain(" sizes=");
  expect(readerHtml(full, origin)).toBe(full);
});
