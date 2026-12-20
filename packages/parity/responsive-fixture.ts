import { readFileSync } from "node:fs";
import type { Page } from "playwright";

export const responsiveImage = {
  name: "Ferry panorama.png",
  mimeType: "image/png",
  width: 1800,
  height: 700,
};

export async function createResponsiveImage(
  page: Page,
  { name, mimeType, width, height } = responsiveImage,
) {
  const source = readFileSync(new URL("./ferry.png", import.meta.url)).toString("base64");
  const png = await page.evaluate(
    async ({ source, mimeType, width, height }) => {
      const image = new Image();
      image.src = `data:${mimeType};base64,${source}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.drawImage(image, 0, 0, width, height);
      return canvas.toDataURL(mimeType).split(",")[1];
    },
    { source, mimeType, width, height },
  );
  return { name, mimeType, buffer: Buffer.from(png, "base64") };
}

// Sample the sky, sun, water and dock away from edges where filters differ.
const landmarks = [
  [0.5, 0.1],
  [0.66, 0.47],
  [0.75, 0.75],
  [0.1, 0.72],
];

export async function decodeImage(
  page: Page,
  bytes: Uint8Array,
  mimeType: string,
  samples = landmarks,
) {
  return page.evaluate(
    async ({ base64, mimeType, samples }) => {
      const imageBytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([imageBytes], { type: mimeType }));
      const { width, height } = bitmap;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const pixels = samples.map(([x, y]) =>
        Array.from(context.getImageData(x * width, y * height, 1, 1).data),
      );
      return { width, height, pixels };
    },
    { base64: Buffer.from(bytes).toString("base64"), mimeType, samples },
  );
}

export function imageSizeUrl(src: string, width: number) {
  return src.replace("/content/images/", `/content/images/size/w${width}/`);
}
