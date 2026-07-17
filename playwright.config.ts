import { defineConfig } from "@playwright/test";

const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  reporter: "line",
  use: {
    baseURL: externalBaseUrl ?? "http://127.0.0.1:5174",
    channel: "chrome",
    headless: true,
    viewport: { width: 1600, height: 1000 },
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
  webServer: externalBaseUrl ? undefined : {
      command: "pnpm dev --port 5174",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: true,
      timeout: 20_000,
    },
});
