import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  testMatch: /e2e\.spec\.ts/,
  timeout: 120000,
  expect: { timeout: 20000 },
  use: {
    baseURL: "http://127.0.0.1:4177",
    viewport: { width: 1280, height: 860 },
  },
  webServer: {
    command: "python3 -m http.server 4177 --bind 127.0.0.1",
    cwd: "dist",
    port: 4177,
    reuseExistingServer: false,
    timeout: 15000,
  },
});
