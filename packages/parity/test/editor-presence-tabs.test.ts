import { setTimeout } from "node:timers/promises";
import { expect, test } from "vitest";
import { json, staffLogin } from "../comment-fixture";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

const mode = import.meta.env.MODE;
const absent = worker && mode !== "strict";
const a = "tab-one-0001";
const b = "tab-two-0002";
const path = admin + "presence/";

test("Owner editor tabs take, watch and release one draft without reviving a stale title", async () => {
  await withMemberPublication(
    async ({ page, password }) => {
      await staffLogin(page, fixture.email, password);
      const api = page.request;
      const {
        users: [owner],
      } = await json(await api.get(admin + "users/me/"), 200, "Read Owner");
      expect(owner.id).toMatch(/^[a-f0-9]{24}$/);
      const {
        config: { labs },
      } = await json(await api.get(admin + "config/"), 200, "Read effective Admin flags");
      // An absent flag is different from a publication configured to turn polling off.
      const flags = {
        polling: labs.editorPresencePolling,
        indicators: labs.editorPresence,
        lease: labs.editorLeaseV2,
      };
      console.log("Advertised flags", JSON.stringify(flags));
      expect.soft(flags, "Ordinary Admin flags").toStrictEqual({
        polling: absent ? undefined : true,
        indicators: absent ? undefined : true,
        lease: absent ? undefined : true,
      });

      const posts = admin + "posts/";
      const {
        posts: [created],
      } = await json(
        await api.post(posts, { data: { posts: [{ title: fixture.title, status: "draft" }] } }),
        201,
        "Create draft",
      );
      const url = posts + created.id + "/";
      const read = async () => {
        const {
          posts: [post],
        } = await json(await api.get(url), 200, "Read draft");
        expect(post).toMatchObject({ id: created.id, status: "draft" });
        return post;
      };
      const editing = { type: "post", id: created.id };
      const stale = await read();
      const latest = await read();
      expect(stale.title).toBe(fixture.title);
      expect(latest.updated_at).toBe(stale.updated_at);
      let serverTime = 1;
      async function poll(
        step: string,
        tab: string,
        lease: "hold" | "take" | "watch",
        mine: boolean | null,
      ) {
        const response = await api.post(path, {
          data: { presence: [{ editing, tab, lease }] },
          maxRedirects: 0,
        });
        const status = response.status();
        if (status === 404) {
          // No lease fields were returned. Change only the copied HTTP refusal at that step.
          const refusal =
            (mode === "changed-mine" && step === "A displaced") ||
            (mode === "changed-holder" && step === "A watches")
              ? 200
              : status;
          expect.soft(refusal, step + " missing poll").toBe(absent ? 404 : 200);
          expect.soft(await response.text(), step + " empty 404").toBe("");
          console.log(step, status, "no poll result");
          return;
        }
        const { presence } = await json(response, 200, step);
        expect.soft(status, step + " poll").toBe(absent ? 404 : 200);
        expect(presence).toHaveLength(1);
        const [result] = presence;
        expect(result.active, step + " no other staff").toEqual([]);
        expect(Number.isSafeInteger(result.serverTime), step + " numeric serverTime").toBe(true);
        expect(result.serverTime, step + " current server time").toBeGreaterThanOrEqual(serverTime);
        serverTime = result.serverTime;
        const observed = structuredClone(result.lease);
        if (mode === "changed-mine" && step === "A displaced") observed.mine = true;
        const actual = mode === "changed-holder" && step === "A watches" ? null : observed;
        expect
          .soft(actual, step + " lease")
          .toEqual(mine === null ? null : { userId: owner.id, mine });
        console.log(
          step,
          status,
          JSON.stringify({
            owner: result.lease?.userId === owner.id,
            mine: result.lease?.mine,
            peers: result.active.length,
            serverTime,
          }),
        );
      }
      async function leave(tab: string, step: string) {
        const response = await api.post(path + "leave/", {
          data: { presence: [{ resource: editing, tab }] },
          maxRedirects: 0,
        });
        expect.soft(response.status(), step).toBe(absent ? 404 : 204);
        expect.soft(await response.text(), step + " empty leave").toBe("");
        console.log(step, response.status());
      }
      const save = (title: string, updated_at: string) =>
        api.put(url, { data: { posts: [{ title, updated_at }] }, maxRedirects: 0 });
      try {
        await poll("A first", a, "hold", true);
        await poll("B waits", b, "hold", false);
        await poll("B takes", b, "take", true);
        await poll("A displaced", a, "hold", false);
        // The pin stores whole seconds. Make the winning write advance the initial revision.
        await setTimeout(Math.max(0, Date.parse(latest.updated_at) + 1000 - Date.now()));
        const title = "Afternoon harbor crossing";
        const {
          posts: [winner],
        } = await json(await save(title, latest.updated_at), 200, "Save current draft");
        expect(winner).toMatchObject({ title, status: "draft", id: created.id });
        expect(Date.parse(winner.updated_at)).toBeGreaterThan(Date.parse(stale.updated_at));
        console.log("Current save 200, draft revision advanced");
        await leave(a, "A leaves");
        await poll("A watches", a, "watch", false);
        await poll("B renews", b, "hold", true);
        await poll("B releases", b, "watch", null);
        await poll("A reacquires", a, "hold", true);
        const loser = "Outdated harbor crossing";
        const { errors } = await json(await save(loser, stale.updated_at), 409, "Stale write");
        expect(errors).toMatchObject([{ code: "UPDATE_COLLISION" }]);
        const persisted = await read();
        const observed = { ...persisted };
        if (mode === "changed-title") observed.title = loser;
        expect(observed.title, "Fresh winning title").toBe(title);
        expect(observed.updated_at).toBe(winner.updated_at);
        console.log(
          "Stale write 409 UPDATE_COLLISION, fresh read kept the winning title and revision",
        );
      } finally {
        try {
          await leave(a, "Clean up A");
        } finally {
          await leave(b, "Clean up B");
        }
      }
    },
    { port: 28625 },
  );
});
