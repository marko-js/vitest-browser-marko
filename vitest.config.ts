import marko from "@marko/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [marko()],
  test: {
    projects: [
      {
        test: {
          name: "server",
          environment: "node",
          include: ["test/server.test.ts"],
        },
      },
      {
        test: {
          include: ["test/*.test.ts"],
          exclude: ["test/server.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [
              {
                browser: "chromium",
                exclude: ["test/{test-id,server}.test.ts"],
              },
              {
                browser: "chromium",
                name: "custom-test-id",
                include: ["test/test-id.test.ts"],
                locators: { testIdAttribute: "data-custom-test-id" },
              },
            ],
          },
        },
      },
    ],
  },
});
