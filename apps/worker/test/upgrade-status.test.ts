import { expect, test } from "vitest";
import { upgradeStatus } from "../src/auth/upgrades";
import type { StaffRole } from "../src/auth/roles";

const maximum = "a".repeat(64);

test("The default adapter returns only status and the requested unknown job", async () => {
  for (const role of ["Owner", "Administrator"] as const) {
    const status = upgradeStatus(role);
    expect(status.status).toBe(200);
    expect(status.headers.get("cache-control")).toContain("no-store");
    expect(status.headers.has("x-cache-invalidate")).toBe(false);
    expect(await status.json()).toEqual({
      upgrades: [{ supported: false, reason: "not-configured" }],
    });
    for (const id of ["0", "job-1", maximum]) {
      const job = upgradeStatus(role, id);
      expect(job.status).toBe(200);
      expect(job.headers.has("x-cache-invalidate")).toBe(false);
      expect(await job.json()).toEqual({ upgrades: [{ id, state: "unknown" }] });
    }
  }
});

test("Read and browse permissions stay restricted across role changes", async () => {
  const roles: StaffRole[] = ["Editor", "Super Editor", "Author", "Contributor"];
  for (const role of roles) {
    for (const id of [undefined, "job-1"]) {
      const response = upgradeStatus(role, id);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ errors: [{ type: "NoPermissionError" }] });
    }
  }
});

test("Malformed job IDs are refused before the adapter reads a job", async () => {
  for (const id of ["-job", "JOB", "a_b", maximum + "a"]) {
    const response = upgradeStatus("Owner", id);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ errors: [{ type: "ValidationError" }] });
  }
});
