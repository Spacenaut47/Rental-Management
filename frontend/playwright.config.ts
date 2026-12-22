import { defineConfig, devices } from "@playwright/test";
import { emailSinkDirectory } from "./tests/emailSink";

const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:5173";
const backendURL = process.env.PLAYWRIGHT_BACKEND_URL || "http://127.0.0.1:5180";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  workers: process.env.CI ? 4 : 8,
  forbidOnly: true,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    trace: process.env.CI ? "on-first-retry" : "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run backend",
      url: `${backendURL}/openapi/v1.json`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        ASPNETCORE_ENVIRONMENT: "Development",
        RateLimiting__LoginPermitsPerMinute: "2000",
        RateLimiting__RefreshPermitsPerMinute: "2000",
        Email__PortalBaseUrl: baseURL,
        Email__TestSinkDirectory: emailSinkDirectory,
      },
    },
    {
      command: "npm run vite",
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
