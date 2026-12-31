import marko from "@marko/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Run from this directory: the compiler picks marko@5's translator from the
// package.json in the working directory.
export default defineConfig({
  plugins: [marko()],
  test: {
    projects: [
      {
        test: {
          name: "server",
          environment: "node",
          include: ["server.test.ts"],
        },
      },
      {
        test: {
          include: ["*.test.ts"],
          exclude: ["server.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
