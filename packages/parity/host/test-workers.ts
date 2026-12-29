import { availableParallelism, totalmem } from "node:os";

interface WorkerOptions {
  memoryPerWorkerGB: number;
  cpusPerWorker?: number;
  min?: number;
  max?: number;
}

// Ghost tools/configs/test-workers, with injectable host measurements.
export function testWorkerCount(
  { memoryPerWorkerGB, cpusPerWorker = 1, min = 1, max = Infinity }: WorkerOptions,
  machine?: { cores: number; memory: number; limit: number },
) {
  const override = Math.floor(Number(process.env.TEST_WORKERS_COUNT));
  if (override >= 1) {
    return override;
  }

  const raw = process.env.GHOST_TEST_MACHINE_SHARE;
  const share = Number(raw || 1);
  if (!(share > 0 && share <= 1)) {
    throw new Error(`GHOST_TEST_MACHINE_SHARE must be greater than 0 and at most 1, got "${raw}"`);
  }

  const { cores, memory, limit } = machine ?? {
    cores: availableParallelism(),
    memory: totalmem(),
    limit: process.constrainedMemory?.() ?? 0,
  };
  const bytes = limit > 0 && limit < memory ? limit : memory;
  // Reserve one core for the runner and a third of available memory for the host.
  const byCpu = Math.floor((cores * share - 1) / cpusPerWorker);
  const byMemory = Math.floor((bytes * 0.67 * share) / (memoryPerWorkerGB * 1024 ** 3));
  return Math.max(min, Math.min(max, byCpu, byMemory));
}
