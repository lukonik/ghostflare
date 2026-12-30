import { afterEach, expect, test, vi } from "vitest";
import { uploadFeatureImage } from "../src/admin/editor/upload";

const origin = "https://publication.test";
const image = origin + "/content/images/2026/04/pier.png";
const file = new File(["png"], "pier.png", { type: "image/png" });

afterEach(() => {
  vi.unstubAllGlobals();
});

function selection() {
  vi.stubGlobal("location", { origin });
  const controller = new AbortController();
  const events: string[] = [];
  const pending = {
    label: "image" as const,
    stage: () => {
      throw new Error("Feature URL must not wait for a body card.");
    },
    done: () => events.push("released"),
  };
  const start = () =>
    uploadFeatureImage(file, controller.signal, pending, (url) => events.push(url));
  return { controller, events, start };
}

function uploaded(url: string) {
  return Response.json({ images: [{ url }] }, { status: 201 });
}

test("release waiting saves only after staging the local image", async () => {
  const { events, start, controller } = selection();
  let finish!: (response: Response) => void;
  const upload = vi.fn(
    (_path: string, _options: RequestInit) =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal("fetch", upload);
  const saving = start();
  expect(events).toEqual([]);
  expect(upload).toHaveBeenCalledTimes(1);
  const [path, request] = upload.mock.calls[0];
  expect(path).toBe("/ghost/api/admin/images/upload/");
  expect(request.method).toBe("POST");
  expect(request.redirect).toBe("error");
  expect(request.signal).toBe(controller.signal);
  expect((request.body as FormData).get("file")).toBe(file);
  finish(uploaded(image));
  await saving;
  expect(events).toEqual([image, "released"]);
});

test("a late successful response after leaving the draft cannot stage an image", async () => {
  const { controller, events, start } = selection();
  vi.stubGlobal("fetch", async () => uploaded(image));
  const saving = start();
  controller.abort();
  await expect(saving).rejects.toMatchObject({ name: "AbortError" });
  expect(events).toEqual(["released"]);
});

test.each([
  [
    "lost session",
    () => Response.json({ errors: [{ message: "Session expired." }] }, { status: 401 }),
  ],
  ["missing image", () => Response.json({ images: [] }, { status: 201 })],
  ["remote origin", () => uploaded(image.replace("publication.test", "remote.test"))],
  ["unrelated path", () => uploaded(origin + "/ghost/")],
])("release without staging on %s and allow a fresh upload", async (_label, failed) => {
  const { events, start } = selection();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(failed()).mockResolvedValueOnce(uploaded(image)),
  );
  await expect(start()).rejects.toThrow();
  expect(events).toEqual(["released"]);
  await start();
  expect(events).toEqual(["released", image, "released"]);
});
