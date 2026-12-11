import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "board", root: "packages/board", environment: "node" } },
      { test: { name: "server", root: "server", environment: "node" } },
      { test: { name: "web", root: "web", environment: "node" } },
    ],
    coverage: {
      provider: "v8",
      include: [
        "packages/board/src/**",
        "server/src/**",
        "web/src/freehand.ts",
        "web/src/presence.ts",
        "web/src/history.ts",
      ],
      exclude: ["server/src/main.ts"],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
