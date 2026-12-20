export function content(text: string, paragraphs = 1) {
  const block = { direction: "ltr", format: "", indent: 0, version: 1 };
  const paragraph = {
    ...block,
    type: "paragraph",
    children: [
      { type: "extended-text", version: 1, detail: 0, format: 0, mode: "normal", style: "", text },
    ],
  };
  const children = Array(paragraphs).fill(paragraph);
  return {
    lexical: JSON.stringify({ root: { ...block, type: "root", children } }),
    html: `<p>${text}</p>`.repeat(paragraphs),
  };
}
