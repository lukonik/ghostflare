import { expect, it, vi } from "vitest";
import { buildLexicalParagraph, lexicalBuilder } from "../lexical";

// Ghost packages/testing/test-data/test/builders.test.ts:59–78, with full parsed documents.
function paragraph(text: string) {
  return {
    type: "paragraph",
    direction: "ltr",
    format: "",
    indent: 0,
    version: 1,
    children: [{ type: "text", text, detail: 0, format: 0, mode: "normal", style: "", version: 1 }],
  };
}

function documentWith(...children: unknown[]) {
  return { root: { type: "root", direction: "ltr", format: "", indent: 0, version: 1, children } };
}

const header = {
  type: "header",
  version: 2,
  header: "<span>Header card</span>",
  subheader: "",
  size: "small",
  style: "dark",
  alignment: "center",
  layout: "full",
  swapped: false,
  accentColor: "#FF1A75",
  textColor: "#FFFFFF",
  buttonEnabled: false,
  buttonUrl: "",
  buttonText: "",
  buttonColor: "#ffffff",
  buttonTextColor: "#000000",
  backgroundColor: "#000000",
  backgroundImageSrc: "",
  backgroundImageWidth: null,
  backgroundImageHeight: null,
  backgroundSize: "cover",
};
const transistor = {
  type: "transistor",
  version: 1,
  accentColor: "#15171A",
  backgroundColor: "#FFFFFF",
  visibility: {
    web: { nonMember: false, memberSegment: "status:free,status:-free" },
    email: { memberSegment: "status:free,status:-free" },
  },
};

it("wraps supplied text and calls the generator once per empty card list", () => {
  const paragraphs = vi.fn(() => "First.\n\nSecond.\n\nThird.");
  const buildLexical = lexicalBuilder(paragraphs);
  for (const count of [1, 2]) {
    expect(JSON.parse(buildLexicalParagraph("Hello"))).toStrictEqual(
      documentWith(paragraph("Hello")),
    );
    expect(paragraphs).toHaveBeenCalledTimes(count - 1);
    expect(JSON.parse(buildLexical())).toStrictEqual(
      documentWith(paragraph("First.\n\nSecond.\n\nThird.")),
    );
    expect(paragraphs).toHaveBeenCalledTimes(count);
    expect(paragraphs).toHaveBeenLastCalledWith(3);
  }
});

it("wraps header and red transistor cards with complete marker paragraphs", () => {
  const paragraphs = vi.fn(() => "Unused");
  const buildLexical = lexicalBuilder(paragraphs);
  expect(JSON.parse(buildLexical("header"))).toStrictEqual(
    documentWith(paragraph("Before header"), header, paragraph("After header")),
  );
  const red = JSON.parse(buildLexical({ transistor: { accentColor: "#FF0000" } }));
  expect(red.root.children.map((child: { type: string }) => child.type)).toEqual([
    "paragraph",
    "transistor",
    "paragraph",
  ]);
  expect(red.root.children[1].accentColor).toBe("#FF0000");
  expect(red).toStrictEqual(
    documentWith(
      paragraph("Before transistor"),
      { ...transistor, accentColor: "#FF0000" },
      paragraph("After transistor"),
    ),
  );
  expect(paragraphs).not.toHaveBeenCalled();
});

it("replaces visibility shallowly and keeps later defaults and marker order", () => {
  const paragraphs = vi.fn(() => "Unused");
  const buildLexical = lexicalBuilder(paragraphs);
  for (let run = 0; run < 2; run++) {
    const original = JSON.parse(
      buildLexical(
        "header",
        { transistor: { visibility: { web: { nonMember: true } } } },
        "transistor",
      ),
    );
    const mixed = structuredClone(original);
    if (import.meta.env.MODE === "changed-marker") {
      mixed.root.children[3].children[0].text = "Changed";
    }
    expect(original.root.children[3].children[0].text).toBe("Before transistor");
    expect(mixed).toStrictEqual(
      documentWith(
        paragraph("Before header"),
        header,
        paragraph("After header"),
        paragraph("Before transistor"),
        { ...transistor, visibility: { web: { nonMember: true } } },
        paragraph("After transistor"),
        paragraph("Before transistor"),
        transistor,
        paragraph("After transistor"),
      ),
    );
    expect(JSON.parse(buildLexical("transistor"))).toStrictEqual(
      documentWith(paragraph("Before transistor"), transistor, paragraph("After transistor")),
    );
  }
  expect(paragraphs).not.toHaveBeenCalled();
});

it("rejects unknown names in both card forms before generating text", () => {
  const paragraphs = vi.fn(() => "Unused");
  const buildLexical = lexicalBuilder(paragraphs);
  const message = 'Unknown card type: "no-such-card". Register it in CARD_DEFAULTS in lexical.ts.';
  expect(() => buildLexical("no-such-card")).toThrow(new Error(message));
  expect(() => buildLexical({ "no-such-card": {} })).toThrow(new Error(message));
  expect(paragraphs).not.toHaveBeenCalled();
});
