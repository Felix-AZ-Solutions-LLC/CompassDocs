import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { ADMIN, api, ensureUser, login } from "./helpers";

// What's new (lib/whats-new): the page opens once, on the first visit to a
// landing after an update, with what changed for that person. The suite's
// database is a fresh install, where nobody is ever sent there, so each test
// first makes its person one who last saw an older version
// (users.whats_new_seen). Everyone and admins in any build; the desk's part
// skips without a helpdesk license.

const MEMBER = { username: "e2e_whats_new", password: "E2eWhatsNew!12345" };
const read = (f: string) => JSON.parse(readFileSync(path.join(__dirname, "..", f), "utf8"));
const VERSION: string = read("package.json").version;
const OLDER = "1.20.0";

type Item = { for: string; needs?: string; title: string };
const num = (v: string) => v.split(".").reduce((n, x) => n * 1000 + Number(x), 0);
/** The newest item each audience gets in a community build. */
const newest = (audience: string): string =>
  (read("whats-new.json").releases as { version: string; items?: Item[] }[])
    .filter((r) => num(r.version) <= num(VERSION))
    .flatMap((r) => r.items ?? [])
    .find((i) => i.for === audience && !i.needs)!.title;

const SHOTS = process.env.E2E_SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `whats-new-${name}.png`), fullPage: true });
};

let db: Client;
const lastSaw = (username: string, version: string) => db.query("UPDATE users SET whats_new_seen = $2 WHERE username = $1", [username, version]);
const seen = async (username: string) => (await db.query("SELECT whats_new_seen AS s FROM users WHERE username = $1", [username])).rows[0]?.s;

const title = (page: Page) => page.getByRole("heading", { level: 1, name: "What's new in CompassDocs" });
const card = (page: Page, audience: string) => page.getByTestId(`whats-new-${audience}`);

test.describe("What's new", () => {
  test.beforeAll(async ({ browser }) => {
    db = new Client({ connectionString: process.env.DATABASE_URL || "postgresql://compass:compass@127.0.0.1:5432/compass_e2e" });
    await db.connect();
    const page = await browser.newPage();
    await login(page, ADMIN);
    await ensureUser(page, MEMBER, "viewer", "Wren Newell");
    await page.close();
  });
  test.afterAll(async () => {
    // The specs after this one land on the dashboard again.
    await lastSaw(ADMIN.username, VERSION);
    await db.end();
  });

  test("a new account is not told about an update", async ({ page }) => {
    // Past the forced password change first; login() would also step over a
    // What's new it met, so the visit that counts is made here.
    await login(page, MEMBER);
    await db.query("UPDATE users SET whats_new_seen = '' WHERE username = $1", [MEMBER.username]);
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("#main h1")).toBeVisible();
    await expect(title(page)).toHaveCount(0);
    expect(await seen(MEMBER.username)).toBe(VERSION);
  });

  test("after an update it opens at sign-in, once, and Continue goes on", async ({ page }) => {
    await lastSaw(MEMBER.username, OLDER);
    await page.goto("/login");
    await page.fill('input[autocomplete="username"]', MEMBER.username);
    await page.fill('input[autocomplete="current-password"]', MEMBER.password);
    await page.click('button[type="submit"]');
    await expect(title(page)).toBeVisible();
    await expect(page).toHaveURL(/\/whats-new\?from=1\.20\.0$/);
    await expect(page).toHaveTitle(/^What's new/);
    await expect(page.getByText(`Your workspace was updated to ${VERSION}.`)).toBeVisible();
    // Their own news only.
    await expect(card(page, "everyone")).toContainText(newest("everyone"));
    await expect(card(page, "admins")).toHaveCount(0);
    await expect(card(page, "agents")).toHaveCount(0);
    await shot(page, "member");
    expect(await seen(MEMBER.username)).toBe(VERSION);

    await page.getByRole("link", { name: "Continue to CompassDocs" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("#main h1")).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expect(title(page)).toHaveCount(0);
  });

  test("a link someone followed opens what it names; the dashboard is where it opens", async ({ page }) => {
    await login(page, MEMBER);
    await lastSaw(MEMBER.username, OLDER);
    await page.goto("/links");
    await expect(page).toHaveURL(/\/links$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // The sidebar has prefetched the dashboard by now: a prefetch is not a visit.
    await page.waitForLoadState("networkidle");
    expect(await seen(MEMBER.username)).toBe(OLDER);

    // A page load is answered with the redirect itself, and keeps what was asked for.
    const res = await page.request.get("/?latest=mine", { maxRedirects: 0, headers: { accept: "text/html" } });
    expect(res.status()).toBe(307);
    expect(res.headers()["location"]).toBe("/whats-new?from=1.20.0&next=%2F%3Flatest%3Dmine");
    // A frame never is.
    expect((await page.request.get("/", { maxRedirects: 0, headers: { accept: "text/html", "sec-fetch-dest": "iframe" } })).status()).toBe(200);
    expect(await seen(MEMBER.username)).toBe(OLDER);

    await page.getByRole("link", { name: "Dashboard" }).first().click();
    await expect(title(page)).toBeVisible();
    // Closing the tab instead of Continue: it was shown, so that was the once.
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("#main h1")).toBeVisible();
  });

  test("Continue only goes to a page of the app", async ({ page }) => {
    await login(page, MEMBER);
    for (const [next, href] of [["//evil.test", "/"], ["https://evil.test/", "/"], ["/api/auth/logout", "/"], ["/whats-new", "/"], ["/links", "/links"]]) {
      await page.goto(`/whats-new?next=${encodeURIComponent(next)}`);
      await expect(page.getByRole("link", { name: "Continue to CompassDocs" })).toHaveAttribute("href", href);
    }
  });

  test("an administrator has a card too, and reads it again from the account and the palette", async ({ page }) => {
    await login(page, ADMIN);
    await lastSaw(ADMIN.username, OLDER);
    await page.goto("/");
    await expect(title(page)).toBeVisible();
    await expect(card(page, "admins")).toContainText(newest("admins"));
    // What someone does for others first.
    await expect(page.locator("main section h2").first()).toHaveText("For admins");
    await shot(page, "admin");
    await page.getByRole("link", { name: "Continue to CompassDocs" }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/account");
    await page.getByRole("navigation", { name: "Account settings" }).getByRole("link", { name: "What's new" }).click();
    await expect(title(page)).toBeVisible();
    await expect(page.getByText(`Your workspace runs ${VERSION}.`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Earlier updates" })).toBeVisible();
    await shot(page, "again");
    await page.getByRole("link", { name: "Back to your account" }).click();
    await expect(page).toHaveURL(/\/account$/);

    // A key pressed before the page listens is dropped (e2e/palette.spec).
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(async () => {
      if (!(await palette.isVisible())) await page.keyboard.press("Control+k");
      await expect(palette).toBeVisible({ timeout: 1000 });
    }).toPass();
    await palette.getByRole("combobox").fill("what's new");
    await palette.getByRole("option", { name: /What's new/ }).first().click();
    await expect(title(page)).toBeVisible();
  });

  test("fits a phone, in dark mode", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await page.emulateMedia({ colorScheme: "dark" });
    await login(page, MEMBER);
    await page.goto(`/whats-new?from=${OLDER}`);
    await expect(title(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const box = (await page.getByRole("link", { name: "Continue to CompassDocs" }).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(40);
    expect(box.width).toBeGreaterThan(300);
    await shot(page, "phone-dark");
  });

  test("the desk: opens inside the desk, never over a ticket or for someone at work in it (licensed)", async ({ page }) => {
    await login(page, ADMIN);
    const me = await api(page, "/api/helpdesk/me/notification-prefs");
    test.skip(me.status === 402 || me.status === 403, "helpdesk is not licensed in this build");
    // A desk nobody has set up yet opens its checklist first.
    if (!(await api(page, "/api/helpdesk/admin/setup")).body?.setup_complete) {
      expect([200, 201, 409]).toContain((await api(page, "/api/helpdesk/admin/setup/starter", { method: "POST", body: {} })).status);
    }
    await lastSaw(ADMIN.username, OLDER);
    await page.goto("/desk/settings/notifications");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(title(page)).toHaveCount(0);
    await page.locator('a[href="/desk"]').first().click();
    await expect(page).toHaveURL(/\/desk$/);
    await expect(title(page)).toHaveCount(0);
    expect(await seen(ADMIN.username)).toBe(OLDER);

    await page.goto("/desk?source=pwa");
    await expect(title(page)).toBeVisible();
    await expect(page).toHaveURL(/\/desk\/whats-new\?from=1\.20\.0&next=%2Fdesk%3Fsource%3Dpwa$/);
    await expect(page.locator("main section h2")).toHaveText(["For admins", "For helpdesk agents", "For everyone"]);
    await shot(page, "desk");
    await page.getByRole("link", { name: "Continue to the desk" }).click();
    await expect(page).toHaveURL(/\/desk\?source=pwa$/);

    await page.getByRole("button", { name: /: (Available|Away|Offline)$/ }).click();
    const [again] = await Promise.all([page.waitForEvent("popup"), page.getByRole("menuitem", { name: "What's new" }).click()]);
    await expect(title(again)).toBeVisible();
    await expect(again).toHaveURL(/\/desk\/whats-new$/);
  });
});
