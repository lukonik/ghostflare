import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

test("Keep distinct Admin files through the hundredth name collision", async () => {
  await withMemberPublication(
    async ({ page, password, origin }) => {
      const api = page.request;
      const upload = (name: string, ref: string) =>
        api.post(admin + "files/upload/", {
          multipart: {
            file: { name, mimeType: "text/plain", buffer: Buffer.from("Contents of " + ref) },
            ref,
          },
        });

      const name = "Tide chart.v2.txt";
      const denied = await upload(name, "anonymous");
      expect(denied.status()).toBe(403);
      expect((await denied.json()).errors[0].type).toBe("NoPermissionError");
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const invalid = await upload("Tide chart.v2.unknown", "unsupported");
      expect(invalid.status()).toBe(415);
      expect((await invalid.json()).errors[0].type).toBe("UnsupportedMediaTypeError");

      const stored = new Map<string, string>();
      const monthFolder = () =>
        "/content/files/" + new Date().toISOString().slice(0, 7).replace("-", "/") + "/";
      const before = monthFolder();
      let folder = "";
      for (const [input, stem, last] of [
        [name, "Tide-chart.v2", 101],
        ["Deck-1.txt", "Deck-1", 1],
        [".hidden.txt", ".hidden", 1],
      ] as const) {
        for (let i = 0; i <= last; i++) {
          const ref = input + "#" + i;
          const response = await upload(input, ref);
          expect(response.status(), ref).toBe(201);
          const payload = await response.json();
          if (i === 100 && import.meta.env.MODE === "changed") {
            payload.files[0].url = payload.files[0].url.replace("-100.txt", "-999.txt");
          }
          const url: string = payload.files[0].url;
          if (!folder) {
            expect(new URL(url).origin).toBe(origin);
            folder = new URL(".", url).pathname;
            expect([before, monthFolder()]).toContain(folder);
          }
          const path = folder + stem + (i ? "-" + i : "") + ".txt";
          expect(payload).toEqual({ files: [{ url: origin + path, ref }] });
          stored.set(path, "Contents of " + ref);
        }
      }

      if (worker) {
        // Only the Worker uses conditional creates. Either request can win.
        const refs = ["first", "second"];
        const replies = await Promise.all(refs.map((ref) => upload("Race.txt", ref)));
        const urls: string[] = [];
        for (const [index, reply] of replies.entries()) {
          expect(reply.status()).toBe(201);
          const payload = await reply.json();
          const url: string = payload.files[0].url;
          expect(payload).toEqual({ files: [{ url, ref: refs[index] }] });
          urls.push(url);
          stored.set(new URL(url).pathname, "Contents of " + refs[index]);
        }
        expect(urls.sort()).toEqual([origin + folder + "Race-1.txt", origin + folder + "Race.txt"]);
      }

      // Read every earlier object after the final write, without the Admin session.
      for (const [path, body] of stored) {
        const result = await fetch(origin + path, { redirect: "manual" });
        if (path.startsWith(folder + ".")) {
          expect(result.status, path).toBe(404);
          continue;
        }
        expect(result.status, path).toBe(200);
        const bytes = Buffer.from(await result.arrayBuffer());
        if (path.endsWith("-100.txt") && import.meta.env.MODE === "changed-body") bytes[0] ^= 1;
        expect(bytes, path).toEqual(Buffer.from(body));
      }
    },
    { port: 28400 },
  );
}, 180_000);
