export const contentImagePath =
  /^\/content\/images\/\d{4}\/\d{2}\/[A-Za-z0-9_-]+\.(png|jpe?g|gif|webp)$/;

// Ghost's imageOptimization settings in shared/config/overrides.json.
export const contentImageWidths = [600, 1000, 1600, 2400] as const;
export const defaultMaxWidth = 2000;

export function isUploadedImage(value: string, origin: string) {
  try {
    const url = new URL(value);
    // Require a canonical local URL without credentials, a query or a fragment.
    return (
      url.origin === origin &&
      value === origin + url.pathname &&
      contentImagePath.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function resizedUrl(src: string, width: number, webp = false) {
  return src.replace(
    "/content/images/",
    `/content/images/size/w${width}/${webp ? "format/webp/" : ""}`,
  );
}
