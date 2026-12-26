import { defineConfig, devices } from "@playwright/test";

// Set EXAMPLE_PORT to run two checkouts side by side.
const origin = `http://127.0.0.1:${process.env.EXAMPLE_PORT ?? "4190"}`;

export default defineConfig({
  testDir: ".",
  testMatch: "dispatch.spec.ts",
  outputDir: "../.artifacts/example-results",
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined && process.env.CI !== "",
  timeout: 45_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: origin,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node scripts/serve-example.mjs",
    cwd: "..",
    url: origin,
    // A server already on the port may serve another checkout, so a run never reuses one.
    reuseExistingServer: false,
  },
});
