import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { isUploadedImage } from "../../media/path";
import { AdminError, adminRequest } from "../api";

const imageTypes = {
  mimeTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"],
  extensions: ["png", "jpg", "jpeg", "gif", "webp"],
};

const fileTypes = {
  image: imageTypes,
  file: { mimeTypes: [], extensions: [] },
  audio: {
    mimeTypes: [
      "audio/mp3",
      "audio/mpeg",
      "audio/ogg",
      "audio/wav",
      "audio/vnd.wav",
      "audio/wave",
      "audio/x-wav",
      "audio/mp4",
      "audio/x-m4a",
    ],
    extensions: ["mp3", "wav", "ogg", "m4a"],
  },
  video: {
    mimeTypes: ["video/mp4", "video/webm", "video/ogg"],
    extensions: ["mp4", "webm", "ogv"],
  },
  mediaThumbnail: imageTypes,
};

const media = { path: "media/upload/", method: "POST", resource: "media" };
const endpoints = {
  image: { path: "images/upload/", method: "POST", resource: "images" },
  file: { path: "files/upload/", method: "POST", resource: "files" },
  audio: media,
  video: media,
  mediaThumbnail: { path: "media/thumbnail/upload/", method: "PUT", resource: "media" },
};

export type UploadLabel = "image" | "file" | "audio" | "video" | "thumbnail";
export interface PendingUpload {
  label: UploadLabel;
  src?: string;
  stage: (url: string, onTimeout: () => void) => void;
  done: () => void;
}

export const StartUpload = createContext<
  ((label: UploadLabel, file: File) => PendingUpload | null) | null
>(null);

export const mediaMetadataTimeout = 15_000;
export const videoMetadataError = "Could not read the video file. Please choose the video again.";

export async function uploadFeatureImage(
  file: File,
  signal: AbortSignal,
  pending: PendingUpload,
  stage: (url: string) => void,
) {
  try {
    const body = new FormData();
    body.append("file", file);
    const { path, method } = endpoints.image;
    const result = JSON.parse(await adminRequest(path, method, body, signal));
    signal.throwIfAborted();
    const url = result?.images?.[0]?.url;
    if (typeof url !== "string" || !isUploadedImage(url, location.origin))
      throw new Error("Invalid feature image URL.");
    // Unlike a card, the URL goes directly into the live draft. Stage it
    // before releasing any pending shortcut, preview or navigation.
    stage(url);
  } finally {
    pending.done();
  }
}

function canReadAudio(file: File): Promise<boolean> {
  const audio = new Audio();
  const url = URL.createObjectURL(file);
  return new Promise((resolve) => {
    function finish(readable: boolean) {
      window.clearTimeout(timeout);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      resolve(readable);
    }
    const timeout = window.setTimeout(() => finish(false), mediaMetadataTimeout);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration));
    audio.onerror = () => finish(false);
    audio.src = url;
  });
}

type UploadOptions = { formData?: Record<string, string | Blob> };

function isUploadType(type: string): type is keyof typeof fileTypes {
  return Object.hasOwn(fileTypes, type);
}

export const fileUploader = {
  fileTypes,
  useFileUpload(type: string) {
    const startUpload = useContext(StartUpload);
    const active = useRef<PendingUpload | null>(null);
    const mounted = useRef(true);
    useEffect(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
        active.current?.done();
        active.current = null;
      };
    }, []);
    const [isLoading, setLoading] = useState(false);
    const [errors, setErrors] = useState<{ fileName: string; message: string }[]>([]);
    const upload = useCallback(
      async (files: FileList | File[], options?: UploadOptions) => {
        const file = files[0];
        // A dropped video's frame can finish decoding after card deletion.
        if (!mounted.current || !file || files.length !== 1 || !isUploadType(type) || !startUpload)
          return null;
        const label = type === "mediaThumbnail" ? "thumbnail" : type;
        const pending = startUpload(label, file);
        if (!pending) {
          setErrors([{ fileName: file.name, message: videoMetadataError }]);
          return null;
        }
        active.current?.done();
        active.current = pending;
        setLoading(true);
        setErrors([]);
        let message = `Could not upload the ${label}. Please try again.`;
        const fail = (message: string) => {
          pending.done();
          if (active.current === pending) setErrors([{ fileName: file.name, message }]);
          return null;
        };
        try {
          const { extensions }: { extensions: string[] } = fileTypes[type];
          const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
          if (
            type !== "image" &&
            extensions.length &&
            (!extension || !extensions.includes(extension))
          ) {
            return fail(
              `The file type you uploaded is not supported. Please use .${extensions.join(", .").toUpperCase()}`,
            );
          }
          const body = new FormData();
          body.append("file", file);
          for (const [name, value] of Object.entries(options?.formData ?? {})) {
            body.append(name, value);
          }
          const { path, method, resource } = endpoints[type];
          const result = JSON.parse(await adminRequest(path, method, body));
          if (active.current !== pending) return null;
          const url = result?.[resource]?.[0]?.url;
          if (typeof url === "string" && url) {
            // Ghost stores the file before Koenig reads its duration. An
            // unreadable recording leaves the picker empty and saves unblocked.
            if (type === "audio" && !(await canReadAudio(file))) {
              pending.done();
              return null;
            }
            if (active.current !== pending) return null;
            pending.stage(url, () =>
              fail("The upload could not be added to the card. Please try again."),
            );
            return [{ url, fileName: file.name }];
          }
        } catch (error) {
          if (error instanceof AdminError) {
            message =
              error.status === 415 &&
              (type === "file" || type === "image" || type === "mediaThumbnail")
                ? "Request contains an unknown or unsupported file type."
                : error.context || error.message;
          }
        } finally {
          if (active.current === pending) setLoading(false);
        }
        return fail(message);
      },
      [type, startUpload],
    );
    return {
      isLoading,
      upload,
      progress: isLoading ? 0 : 100,
      errors,
      filesNumber: isLoading ? 1 : 0,
    };
  },
};
