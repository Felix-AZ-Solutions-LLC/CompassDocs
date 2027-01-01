import { defineConfig } from "@playwright/test";

// E2E suite: runs against a real production build + PostgreSQL (see
// .github/workflows/e2e.yml). Single worker — specs share one database and
// exercise cross-user flows, so parallel workers would race each other.
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:3998",
    trace: "retain-on-failure",
    // The browser's zone is pinned, so a spec reads the same dates on any
    // machine: people follow their browser's zone by default (lib/zone),
    // and a spec that computes "today" in UTC would otherwise disagree
    // with the page on a laptop west or east of it. A spec about zones
    // sets its own (test.use({ timezoneId })).
    timezoneId: "UTC",
    // Sandboxed dev environments can pin a chromium binary; CI leaves this
    // unset and uses the browser `npx playwright install` fetched: the whole
    // one ("chromium"), as people have. Without a channel Playwright takes
    // its cut-down shell, which refuses notifications whatever is granted.
    ...(process.env.E2E_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH } }
      : { channel: "chromium" }),
  },
});
