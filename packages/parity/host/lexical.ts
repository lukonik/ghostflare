// Ghost packages/testing/test-data/src/builders/lexical.ts, with paragraph generation supplied by the fixture.
export type CardSpec = string | Record<string, Record<string, unknown>>;

const defaults: Record<string, { type: string; [field: string]: unknown }> = {
  header: {
    type: "header",
    version: 2,
    size: "small",
    style: "dark",
    buttonEnabled: false,
    buttonUrl: "",
    buttonText: "",
    header: "<span>Header card</span>",
    subheader: "",
    backgroundImageSrc: "",
    accentColor: "#FF1A75",
    alignment: "center",
    backgroundColor: "#000000",
    backgroundImageWidth: null,
    backgroundImageHeight: null,
    backgroundSize: "cover",
    textColor: "#FFFFFF",
    buttonColor: "#ffffff",
    buttonTextColor: "#000000",
    layout: "full",
    swapped: false,
  },
  transistor: {
    type: "transistor",
    version: 1,
    accentColor: "#15171A",
    backgroundColor: "#FFFFFF",
    visibility: {
      web: { nonMember: false, memberSegment: "status:free,status:-free" },
      email: { memberSegment: "status:free,status:-free" },
    },
  },
};

function paragraph(text: string) {
  return {
    children: [{ detail: 0, format: 0, mode: "normal", style: "", text, type: "text", version: 1 }],
    direction: "ltr",
    format: "",
    indent: 0,
    type: "paragraph",
    version: 1,
  };
}

function documentWith(children: unknown[]) {
  return JSON.stringify({
    root: { children, direction: "ltr", format: "", indent: 0, type: "root", version: 1 },
  });
}

export function buildLexicalParagraph(text: string) {
  return documentWith([paragraph(text)]);
}

export function lexicalBuilder(paragraphs: (count: number) => string) {
  return function buildLexical(...cards: CardSpec[]) {
    if (!cards.length) {
      return buildLexicalParagraph(paragraphs(3));
    }

    const children = [];
    for (const spec of cards) {
      const [type, overrides]: [string, Record<string, unknown>] =
        typeof spec === "string" ? [spec, {}] : Object.entries(spec)[0];
      const base = defaults[type];
      if (!base) {
        throw new Error(
          `Unknown card type: "${type}". Register it in CARD_DEFAULTS in lexical.ts.`,
        );
      }
      const card = { ...base, ...overrides };
      children.push(paragraph(`Before ${card.type}`), card, paragraph(`After ${card.type}`));
    }
    return documentWith(children);
  };
}
