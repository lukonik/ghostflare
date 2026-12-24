import { decodeHTMLStrict } from "entities";
import { z } from "zod";
import { isUploadedAsset } from "../media/assets";
import { isUploadedImage } from "../media/path";
import { cardHtml, escapeHtml, textContent } from "./card-html";

const src = z.string().default("");
// Apply FileNode defaults only to the rendering view. Older documents can
// explicitly store null in place of any of these optional properties.
const fileText = z
  .string()
  .nullish()
  .transform((value) => value ?? "");
const file = z.object({
  type: z.literal("file"),
  src: fileText,
  fileTitle: fileText,
  fileCaption: fileText,
  fileName: fileText,
  fileSize: z
    .number()
    .int()
    .nonnegative()
    .nullish()
    .transform((value) => value ?? 0),
});
const playback = {
  src,
  duration: z.number().nonnegative().default(0),
  thumbnailSrc: src,
};
const audio = z.object({
  type: z.literal("audio"),
  ...playback,
  title: z.string().default(""),
});
const dimension = z.number().int().positive().nullable().default(null);
const video = z.object({
  type: z.literal("video"),
  ...playback,
  customThumbnailSrc: src,
  caption: z.string().default(""),
  cardWidth: z.enum(["regular", "wide", "full"]).default("regular"),
  width: dimension,
  height: dimension,
  loop: z.boolean().default(false),
});
export const mediaCards = [file, audio, video] as const;
type MediaCard = z.infer<(typeof mediaCards)[number]>;

// Koenig FileNode.formattedFileSize uses binary units, rounded to whole numbers.
function fileSize(bytes: number) {
  if (!bytes) return "0 Byte";
  const unit = Math.floor(Math.log2(bytes) / 10);
  return Math.round(bytes / 1024 ** unit) + " " + ["Bytes", "KB", "MB", "GB", "TB", "PB"][unit];
}

const download =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><title>download-circle</title><path d="M8.25 14.25 12 18l3.75-3.75M12 6.75V18"></path><circle cx="12" cy="12" r="11.25"></circle></svg>';

function renderFile(node: z.infer<typeof file>) {
  const field = (name: string, value: string) =>
    `<div class="kg-file-card-${name}">${textContent(value)}</div>`;
  return (
    '<div class="kg-card kg-file-card">' +
    `<a class="kg-file-card-container" href="${escapeHtml(node.src)}" title="Download" download="">` +
    '<div class="kg-file-card-contents">' +
    field("title", node.fileTitle) +
    field("caption", node.fileCaption) +
    '<div class="kg-file-card-metadata">' +
    field("filename", node.fileName) +
    field("filesize", fileSize(node.fileSize)) +
    `</div></div><div class="kg-file-card-icon">${download}</div></a></div>`
  );
}

// Unrestricted file cards in a newsletter take the reader back to the
// article. Only the web card downloads the asset directly.
function emailFile(node: z.infer<typeof file>, postUrl: string) {
  const href = escapeHtml(postUrl);
  const label = (value: string) => textContent(decodeHTMLStrict(value));
  const table = '<table cellspacing="0" cellpadding="0" border="0" width="100%"><tbody><tr>';
  function row(name: string, content: string, style: string) {
    return (
      table +
      '<td valign="top">' +
      `<a href="${href}" class="kg-file-${name}" style="display: block; width: 100%; padding-left: 12px; overflow-wrap: anywhere; text-decoration: none; ${style}">${content}</a>` +
      "</td></tr></tbody></table>"
    );
  }
  const title =
    node.fileTitle &&
    row(
      "title",
      label(node.fileTitle),
      "padding-top: 8px; font-size: 17px; font-weight: bold; line-height: 1.3; color: #15212a;",
    );
  const caption =
    node.fileCaption &&
    row(
      "description",
      label(node.fileCaption),
      "padding-top: 2px; font-size: 15px; line-height: 1.4; color: rgba(0,0,0,.6);",
    );
  const filename = `<span class="kg-file-name" style="font-weight: 500; color: #15212a;">${label(node.fileName)}</span>`;
  const meta = row(
    "meta",
    filename + " • " + fileSize(node.fileSize),
    "padding-top: 4px; padding-bottom: 8px; font-size: 13px; line-height: 1.4; color: #ff1a75;",
  );
  const size = title || caption ? 24 : 20;
  const padding = size === 20 ? " padding: 4px 0;" : "";
  return (
    '<table cellspacing="0" cellpadding="4" border="0" class="kg-file-card" width="100%" style="border-collapse: separate; margin: 0 0 1.5em; border-radius: 3px; background-color: rgba(255,255,255,.25); border: 1px solid rgba(0,0,0,.12);">' +
    '<tbody><tr><td valign="top" style="font-size: 18px;">' +
    table +
    '<td valign="middle" style="vertical-align: middle;">' +
    title +
    caption +
    meta +
    "</td>" +
    '<td width="80" valign="middle" align="center" class="kg-file-thumbnail" bgcolor="#FF1A75" style="vertical-align: middle; text-align: center; border-radius: 2px; background-color: #ff1a75;">' +
    `<a href="${href}" style="display: block;"><img src="https://static.ghost.org/v4.0.0/images/download-icon-darkmode.png" width="${size}" height="${size}" style="border: none; margin-top: 6px; width: ${size}px; max-width: ${size}px; height: ${size}px;${padding}"></a>` +
    "</td></tr></tbody></table></td></tr></tbody></table>"
  );
}

const icons = {
  play: '<path d="M0 1.56A1.56 1.56 0 0 1 2.25.16l20.89 10.45a1.56 1.56 0 0 1 0 2.78L2.25 23.84A1.56 1.56 0 0 1 0 22.44Z"></path>',
  pause:
    '<rect x="3" y="1" width="7" height="22" rx="1.5"></rect><rect x="14" y="1" width="7" height="22" rx="1.5"></rect>',
  unmute: '<path d="M5 7h2l7-5q1.3-.8 1.3 1v18q0 1.8-1.3 1l-7-5H5q-3 0-3-3v-4q0-3 3-3Z"></path>',
  mute: '<path d="M2 16V8h5l8-6v4ZM9 17l6-6v11ZM0 22 22 0l2 2L2 24Z"></path>',
};
const placeholder =
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><path d="M3 1h15l4 4v16q0 2-2 2H3q-2 0-2-2V3q0-2 2-2ZM9 16V9l7-1v6"></path><circle cx="7.5" cy="16" r="1.5"></circle><circle cx="14.5" cy="14" r="1.5"></circle></svg>';

function button(type: "audio" | "video", icon: keyof typeof icons, label: string, large = false) {
  const hidden = icon === "pause" || icon === "mute" ? ` kg-${type}-hide` : "";
  const name = `kg-${type}-${large ? "large-" : ""}${icon}-icon${hidden}`;
  return `<button class="${name}" aria-label="${label}"><svg viewBox="0 0 24 24">${icons[icon]}</svg></button>`;
}

// Keep Ghost's public selectors for themes and Content API consumers. Audio
// carries seconds until loadedmetadata, video starts with a formatted time.
function controls(type: "audio" | "video", seconds: number) {
  const prefix = "kg-" + type;
  const time =
    type === "audio"
      ? seconds
      : Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
  const range = (name: string, initial: number) =>
    `<input type="range" class="${prefix}-${name}-slider" aria-label="${name === "seek" ? "Seek" : "Volume"}" max="100" value="${initial}">`;
  return (
    `<div class="${prefix}-player">` +
    button(type, "play", "Play " + type) +
    button(type, "pause", "Pause " + type) +
    `<span class="${prefix}-current-time">0:00</span>` +
    `<div class="${prefix}-time">/<span class="${prefix}-duration">${time}</span></div>` +
    range("seek", 0) +
    `<button class="${prefix}-playback-rate" aria-label="Adjust playback speed">1×</button>` +
    button(type, "unmute", "Unmute") +
    button(type, "mute", "Mute") +
    range("volume", 100) +
    "</div>"
  );
}

function renderAudio(node: z.infer<typeof audio>) {
  const hide = " kg-audio-hide";
  return (
    '<div class="kg-card kg-audio-card">' +
    `<img src="${escapeHtml(node.thumbnailSrc)}" alt="audio-thumbnail" class="kg-audio-thumbnail${node.thumbnailSrc ? "" : hide}">` +
    `<div class="kg-audio-thumbnail placeholder${node.thumbnailSrc ? hide : ""}">${placeholder}</div>` +
    '<div class="kg-audio-player-container">' +
    `<audio src="${escapeHtml(node.src)}" preload="metadata"></audio>` +
    `<div class="kg-audio-title">${textContent(node.title)}</div>` +
    controls("audio", node.duration) +
    "</div></div>"
  );
}

// A transparent poster leaves the real thumbnail visible until playback.
const poster = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
function renderVideo(node: z.infer<typeof video>, origin: string) {
  const caption = node.caption && cardHtml(node.caption, origin, "caption");
  const classes = `kg-card kg-video-card kg-width-${node.cardWidth}${caption ? " kg-card-hascaption" : ""}`;
  const thumb = escapeHtml(node.thumbnailSrc);
  const custom = escapeHtml(node.customThumbnailSrc);
  const ratio = node.width && node.height ? `${node.width} / ${node.height}` : "16 / 9";
  const loop = node.loop ? ' loop="" autoplay="" muted=""' : "";
  return (
    `<figure class="${classes}" data-kg-thumbnail="${thumb}" data-kg-custom-thumbnail="${custom}">` +
    '<div class="kg-video-container">' +
    `<video src="${escapeHtml(node.src)}" poster="${poster}" width="${node.width}" height="${node.height}"${loop} playsinline="" preload="metadata" ` +
    `style="aspect-ratio: ${ratio}; background: transparent url('${custom || thumb}') 50% 50% / cover no-repeat;"></video>` +
    `<div class="kg-video-overlay">${button("video", "play", "Play video", true)}</div>` +
    `<div class="kg-video-player-container${node.loop ? " kg-video-hide" : ""}">` +
    controls("video", node.duration) +
    "</div></div>" +
    (caption ? `<figcaption>${caption}</figcaption>` : "") +
    "</figure>"
  );
}

export function renderMediaCard(node: MediaCard, origin: string, postUrl?: string) {
  if (!node.src.trim()) {
    // Even an omitted web card is reopened by Admin from the saved JSON.
    if (
      (node.type !== "file" && node.thumbnailSrc) ||
      (node.type === "video" && (node.customThumbnailSrc || node.caption))
    )
      throw new Error("Incomplete media card");
    return "";
  }
  if (!isUploadedAsset(node.src, origin, node.type)) throw new Error("Invalid asset URL");
  if (node.type === "file") return postUrl ? emailFile(node, postUrl) : renderFile(node);
  // Only canonical local paths can enter image attributes and CSS url().
  for (const url of [node.thumbnailSrc, node.type === "video" && node.customThumbnailSrc]) {
    if (url && !isUploadedAsset(url, origin, "thumbnail") && !isUploadedImage(url, origin))
      throw new Error("Invalid media thumbnail");
  }
  return node.type === "audio" ? renderAudio(node) : renderVideo(node, origin);
}
