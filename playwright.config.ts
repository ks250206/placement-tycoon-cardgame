import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:4174";

export default defineConfig({
  testDir: "./e2e",
  // Leaves room for the first frame on a cold software renderer (see e2e/mobile-draft.spec.ts).
  timeout: 90_000,
  expect: { timeout: 10_000 },
  use: { baseURL, reducedMotion: "reduce" },
  projects: [
    { name: "iPhone WebKit", use: { ...devices["iPhone 13"] } },
    {
      name: "Android Chromium",
      use: {
        ...devices["Pixel 7"],
        launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
      },
    },
  ],
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 4174 --strictPort --bypass-lock",
    url: baseURL,
    gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
  },
});
