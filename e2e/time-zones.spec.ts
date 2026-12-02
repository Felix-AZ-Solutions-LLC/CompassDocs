import { test, expect } from "@playwright/test";
import { ADMIN, api, ensureUser, login } from "./helpers";

// Times show in the viewer's own zone (lib/zone). Someone who never chose
// one follows their browser (Browser (automatic), the default): the page
// reports the browser's zone (BrowserZoneSync), the account keeps it, and
// the server renders their times there, named ("… MST"). Workspace default
// and a picked zone are the other two choices in Preferences.
//
// Its own person, so the other specs' accounts keep the suite's pinned UTC
// browser (playwright.config).

const PAT = { username: "e2e_phoenix", password: "E2ePhoenix!12345" };

test.describe("viewer time zones", () => {
  test.use({ timezoneId: "America/Phoenix" });

  test("a person who never chose sees their browser's zone, and can choose the workspace's", async ({ page, browser }) => {
    const adminCtx = await browser.newContext({ timezoneId: "UTC" });
    const admin = await adminCtx.newPage();
    await login(admin, ADMIN);
    await ensureUser(admin, PAT, "editor", "Pat Phoenix");
    const spaces = await api(admin, "/api/admin/spaces");
    const slug = spaces.body?.spaces?.[0]?.slug ?? spaces.body?.[0]?.slug;
    await adminCtx.close();

    await login(page, PAT);
    // A run before this one may have left a choice: start from Browser (automatic).
    expect((await api(page, "/api/account/preferences", { method: "PATCH", body: { timezone: "" } })).status).toBe(200);

    // The browser's zone reaches the account: reporting it again changes nothing.
    await expect
      .poll(async () => (await api(page, "/api/account/browser-zone", { method: "POST", body: { timezone: "America/Phoenix" } })).body?.refresh)
      .toBe(false);
    expect((await api(page, "/api/account/browser-zone", { method: "POST", body: { timezone: "Mars/Base" } })).status).toBe(400);

    await page.goto("/account/preferences");
    const zone = page.getByLabel("Time zone");
    await expect(zone).toHaveValue("");
    await expect(zone.locator("option:checked")).toHaveText("Browser (automatic): America/Phoenix");
    await expect(page.getByText("Times show in America/Phoenix (MST).")).toBeVisible();

    // The server renders this person's times in Phoenix, named.
    await page.goto(`/spaces/${slug}`);
    await page.getByText("Table", { exact: true }).first().click();
    const when = page.locator("time[datetime][data-tt]").first();
    await expect(when).toHaveAttribute("data-tt", / MST$/);

    // Workspace default: the workspace's zone (UTC in the suite), whatever the browser says.
    await page.goto("/account/preferences");
    await zone.selectOption("workspace");
    await expect(page.getByText("Times show in UTC.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Time zone")).toHaveValue("workspace");
    await page.goto(`/spaces/${slug}`);
    await page.getByText("Table", { exact: true }).first().click();
    await expect(page.locator("time[datetime][data-tt]").first()).toHaveAttribute("data-tt", / UTC$/);

    // Back to the default.
    expect((await api(page, "/api/account/preferences", { method: "PATCH", body: { timezone: "browser" } })).status).toBe(200);
    expect((await api(page, "/api/account/preferences", { method: "PATCH", body: { timezone: "Mars/Base" } })).status).toBe(400);
  });
});
