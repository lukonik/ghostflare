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

function imageBody(fields: object) {
  return JSON.stringify({ root: { type: "root", children: [{ type: "image", ...fields }] } });
}

test("legacy dimensions and versioned URLs affect the rendering view only", () => {
  const versioned = src + "?v=2#photo";
  const card = imageBody({ src: versioned, width: "800", height: "500" });
  const web = renderLexical(card, origin);
  const small = origin + "/content/images/size/w600/2026/01/dock.png?v=2#photo";
  expect(web).toContain(`width="800" height="500" srcset="${small} 600w, ${versioned} 800w"`);
  expect(web).toContain('sizes="(min-width: 720px) 720px"');
  expect(renderLexical(imageBody({ src, width: 0, height: 0 }), origin)).not.toContain("width=");
  expect(renderLexical(imageBody({ src, width: 900 }), origin)).toContain(
    `loading="lazy" srcset="${sized(600)}, ${src} 900w"`,
  );
});

test("relative and remote references retain their source without local resize candidates", () => {
  for (const address of [
    "../dock.png",
    "//media.example.test/dock.png",
    "https://media.example.test/content/images/2026/01/dock.png",
  ]) {
    const html = renderLexical(imageBody({ src: address, width: 2400, height: 1200 }), origin);
    expect(html).toContain(`src="${address}"`);
    expect(html).toContain('width="2400" height="1200"');
    expect(html).not.toContain("srcset");
  }
});

test("image cards validate media, links and rich captions before rendering or omission", () => {
  for (const fields of [
    { src: "file:///dock.png" },
    { src: "https://name@media.example.test/dock.png" },
    { src, href: "file:///timetable" },
    { src, caption: '<span id="unrecognized">Dock</span>' },
    { src: "", caption: '<a href="file:///timetable">Dock</a>' },
    { src, visibility: { web: { nonMember: false, memberSegment: "status:free" } } },
  ])
    expect(() => renderLexical(imageBody(fields), origin)).toThrow();
});
