import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testWorkerCount } from "../test-workers";

const gb = 1024 ** 3;
const machine = { cores: 16, memory: 32 * gb, limit: 0 };
const admin = { memoryPerWorkerGB: 0.5, min: 2, max: 8 };

beforeEach(() => {
  vi.stubEnv("GHOST_TEST_MACHINE_SHARE", undefined);
  vi.stubEnv("TEST_WORKERS_COUNT", undefined);
});

afterEach(() => vi.unstubAllEnvs());

it("reserves a core after splitting the machine and floors the CPU budget", () => {
  expect(testWorkerCount(admin, { ...machine, cores: 6 })).toBe(5);
  vi.stubEnv("GHOST_TEST_MACHINE_SHARE", "0.5");
  expect(testWorkerCount({ ...admin, cpusPerWorker: 2 }, machine)).toBe(3);
});

it("limits memory to the smaller of host and positive container capacity", () => {
  const limited = { ...machine, limit: 3 * gb };
  expect(testWorkerCount({ memoryPerWorkerGB: 4 }, { ...machine, limit: 64 * gb })).toBe(5);
  expect(testWorkerCount(admin, limited)).toBe(4);
  expect(testWorkerCount(admin, { ...machine, limit: 3.75 * gb })).toBe(5);
  vi.stubEnv("GHOST_TEST_MACHINE_SHARE", "0.5");
  expect(testWorkerCount(admin, limited)).toBe(2);
});

it("applies Admin's minimum and maximum to computed counts", () => {
  expect(testWorkerCount(admin, machine)).toBe(8);
  expect(testWorkerCount(admin, { ...machine, limit: gb })).toBe(2);
  expect(testWorkerCount({ memoryPerWorkerGB: 4 }, { ...machine, cores: 1 })).toBe(1);
});

it.each(["0", "-1", "1.25", "invalid"])("rejects share %s", (share) => {
  vi.stubEnv("GHOST_TEST_MACHINE_SHARE", share);
  expect(() => testWorkerCount(admin, machine)).toThrow(
    `GHOST_TEST_MACHINE_SHARE must be greater than 0 and at most 1, got "${share}"`,
  );
});

it.each(["0", "-1", "0.99", "invalid"])("falls back for count %s", (count) => {
  vi.stubEnv("TEST_WORKERS_COUNT", count);
  expect(testWorkerCount(admin, { ...machine, limit: 3 * gb })).toBe(4);
});

it("honors explicit whole workers before validating share or clamping", () => {
  vi.stubEnv("GHOST_TEST_MACHINE_SHARE", "0");
  vi.stubEnv("TEST_WORKERS_COUNT", "9.7");
  expect(testWorkerCount(admin, machine)).toBe(9);
  vi.stubEnv("TEST_WORKERS_COUNT", "1");
  expect(testWorkerCount(admin, machine)).toBe(1);
});

it("resolves overrides and invalid shares before probing host memory", () => {
  const probe = vi.spyOn(process, "constrainedMemory");
  try {
    vi.stubEnv("GHOST_TEST_MACHINE_SHARE", "0");
    vi.stubEnv("TEST_WORKERS_COUNT", "1");
    expect(testWorkerCount(admin)).toBe(1);
    vi.stubEnv("TEST_WORKERS_COUNT", undefined);
    expect(() => testWorkerCount(admin)).toThrow("GHOST_TEST_MACHINE_SHARE");
    expect(probe).not.toHaveBeenCalled();
  } finally {
    probe.mockRestore();
  }
});
