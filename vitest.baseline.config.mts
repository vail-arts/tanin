import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// `npm run baseline`: measures the engine against naive baselines and writes docs/BASELINE_RESULTS.md.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["bench/**/*.report.ts"],
    environment: "node",
    testTimeout: 600_000,
  },
});
