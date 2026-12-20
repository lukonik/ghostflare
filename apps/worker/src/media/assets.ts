// Ghost's uploads allowlists (core/shared/config/overrides.json) and
// getStorageContentType. Files are validated by extension alone. Never trust
// the caller's content type when serving them on the publication origin.
const files = new Set(
  `7z aac ai aif aiff apkg arw avif avi blend bmp bz2 cr2 cr3 css csv deb dng doc docx
  eot epub eps fb2 fbx flac geojson gif glb gltf gpx gz heic heif html ics ipynb ipuz jpeg jpg
  js json jsonld key kml m4a m4v md mid midi mkv mobi mov mp3 mp4 nef np3 numbers obj odp ods
  odt ogv opus orf otf pages paprikarecipes pdf png ppt pptx psd py raf rar rpm rtf rw2 skp stl
  svg tar tgz tif tiff toml tsv ttf txt vcf wav webm webp woff woff2 xcf xls xlsb xlsm xlsx xml
  yaml zip`.split(/\s+/),
);
const raster = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};
const playable = { mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "video/mp4" };
const fileTypes = new Map(
  Object.entries({
    ...raster,
    ...playable,
    html: "text/plain",
    js: "text/plain",
    css: "text/plain",
    xml: "text/plain",
    txt: "text/plain",
    pdf: "application/pdf",
    json: "application/json",
    mov: "video/quicktime",
    wav: "audio/wave",
    otf: "font/otf",
    woff: "font/woff",
    woff2: "font/woff2",
  }),
);

// Media and thumbnails use independent extension and MIME allowlists.
// LocalMediaStorage serves both with express.static's extension-derived MIME.
const mediaTypes = new Map(
  Object.entries({
    ...playable,
    wav: "audio/wav",
    ogg: "audio/ogg",
    ogv: "video/ogg",
    webm: "video/webm",
  }),
);
const thumbnailTypes = new Map(
  Object.entries({
    ...raster,
    ico: "image/x-icon",
    svg: "image/svg+xml",
    svgz: "image/svg+xml",
  }),
);
export const mediaMimes = new Set([
  ...mediaTypes.values(),
  "audio/vnd.wav",
  "audio/wave",
  "audio/x-wav",
  "application/ogg",
  "audio/x-m4a",
]);
export const thumbnailMimes = new Set([...thumbnailTypes.values(), "image/vnd.microsoft.icon"]);

export function assetType(kind: "files" | "media" | "thumbnail", extension: string) {
  const ext = extension.toLowerCase();
  if (kind === "files") {
    if (files.has(ext)) return fileTypes.get(ext) ?? "application/octet-stream";
    return;
  }
  return (kind === "media" ? mediaTypes : thumbnailTypes).get(ext);
}

// Ghost accepts .hidden.txt on upload, but express.static returns 404 for
// dotfiles. Keep those names out of public downloads and rendered card URLs.
export function assetPath(pathname: string) {
  const match = /^\/content\/(media|files)\/(\d{4}\/\d{2}\/)([\w@-][\w@.-]*)\.([a-zA-Z0-9]+)$/.exec(
    pathname,
  );
  if (!match) return;
  const [, folder, date, stem, ext] = match;
  const thumbnail =
    folder === "media" && /_thumb(?:-\d+)?$/.test(stem) && thumbnailTypes.has(ext.toLowerCase());
  const type = assetType(folder === "files" ? "files" : thumbnail ? "thumbnail" : "media", ext);
  if (!type) return;
  const kind =
    folder === "files"
      ? "file"
      : thumbnail
        ? "thumbnail"
        : type.startsWith("audio/")
          ? "audio"
          : "video";
  return { key: pathname.slice("/content/".length), folder, date, stem, type, kind };
}

export function isUploadedAsset(
  value: string,
  origin: string,
  kind: "file" | "audio" | "video" | "thumbnail",
) {
  return value.startsWith(origin + "/") && assetPath(value.slice(origin.length))?.kind === kind;
}
