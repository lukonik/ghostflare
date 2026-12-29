import { defineConfig } from "vitest/config";
import { testWorkerCount } from "./test-workers";

export default defineConfig({
  test: {
    include: ["host/test/**/*.test.ts"],
    maxWorkers: testWorkerCount({ memoryPerWorkerGB: 0.5, min: 2, max: 8 }),
  },
});
