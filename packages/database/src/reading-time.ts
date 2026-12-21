// Ghost's extra-attrs.forPost estimates the entire article before gating it.
// Keep that calculation inside the repository so no caller needs the hidden HTML.
export function readingTime(html: string, hasFeatureImage: boolean): number | undefined {
  if (!html) return;
  const text = html.replace(/<[^>]*>/g, " ");
  // @tryghost/helpers counts contiguous words, with a right-to-left fallback
  // and a per-character count for its East Asian character ranges.
  const tokens =
    text.match(
      /[a-zA-ZÀ-ÿ0-9_\u0392-\u03c9\u0410-\u04f9]+|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u309f\uac00-\ud7af]+/g,
    ) ??
    text.match(/[\u0600-\u06ff]+|[\u0591-\u05f4]+/g) ??
    [];
  let words = 0;
  for (const token of tokens) words += token.charCodeAt(0) >= 0x4e00 ? token.length : 1;
  const images = (html.match(/<img\b/gi)?.length ?? 0) + Number(hasFeatureImage);
  let seconds = (words * 60) / 275;
  for (let index = 0; index < images; index++) seconds += Math.max(12 - index, 3);
  return Math.round(seconds / 60);
}
