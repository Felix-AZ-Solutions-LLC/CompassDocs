import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { ADMIN, EDITOR, api, ensureUser, login } from "./helpers";

// Settings → System → Diagnostics (1.31.0): the full check, its report as a
// file, sending one from a workspace that can't send email, and an error in
// a browser that ends up in Recent errors without the page it was on.

const S = `Diag${Date.now().toString(36)}`;

test("the full check, the file, and what happens when email isn't set up", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, ADMIN);
  await page.goto("/admin/system/diagnostics");
  await page.getByRole("button", { name: "Run full check" }).click();
  await expect(page.getByRole("button", { name: "Run again" })).toBeVisible({ timeout: 60_000 });
  const group = page.locator("details", { hasText: /^Database/ });
  await group.locator("summary").click();
  await expect(group.locator("li", { hasText: "Tables up to date" })).toContainText("OK");
  const browser = page.locator("details", { hasText: /^This browser/ });
  await browser.locator("summary").click();
  await expect(browser.locator("li", { hasText: "Reaching the server" })).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download", exact: true }).first().click()]);
  expect(download.suggestedFilename()).toMatch(/^compassdocs-diagnostics-\d{4}-\d\d-\d\d-CD-[2-9A-Z]{8}\.json$/);
  const report = JSON.parse(readFileSync((await download.path())!, "utf8"));
  expect(report.format).toBe("compassdocs-diagnostics");
  expect(report.browser.facts.browser).toMatch(/^Chrome \d+ on /);
  expect(report.workspace.tables.length).toBeGreaterThan(200);
  // Failures of the check itself, not of what it looks at.
  expect(report.checks.filter((c: { detail: string }) => c.detail.startsWith("This check could not be made"))).toEqual([]);

  await page.getByRole("button", { name: "Send to support", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Send to support" });
  await expect(dialog.getByLabel("Send to")).toHaveValue("support@compassdocs.io");
  await dialog.getByText("See what is in the file").click();
  await expect(dialog.getByLabel("The report's text")).toContainText('"format": "compassdocs-diagnostics"');
  // Nobody is written to: an address that leads nowhere, and no mail server in the test workspace.
  await dialog.getByLabel("Send to").fill("nobody@example.test");
  await dialog.getByLabel("Answer me at").fill("admin@example.test");
  await dialog.getByLabel("What is going wrong?").fill("A test.");
  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(dialog.getByRole("alert")).toContainText("could not be sent");
  await expect(dialog.getByRole("link", { name: "Download" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: `Send report ${report.id} to support` })).toBeVisible();
});

test("an error in someone's browser is listed, without the page it was on; only admins see it", async ({ page, browser }) => {
  await login(page, ADMIN);
  await ensureUser(page, EDITOR, "editor", "E2E Editor");
  const cx = await browser.newContext();
  try {
    const editor = await cx.newPage();
    await login(editor, EDITOR);
    await editor.goto(`/account?${S}`);
    const told = editor.waitForResponse((r) => r.url().endsWith("/api/client-errors"));
    await editor.evaluate((m) => void setTimeout(() => { throw new TypeError(`${m} is not a function`); }, 0), S);
    expect((await told).status()).toBe(204);
    expect((await api(editor, "/api/admin/diagnostics/reports")).status).toBe(403);
    expect((await api(editor, "/api/admin/diagnostics/reports", { method: "POST", body: {} })).status).toBe(403);
  } finally {
    await cx.close();
  }
  await page.goto("/admin/system/diagnostics");
  const row = page.locator("li", { hasText: `${S} is not a function` });
  await expect(row).toContainText("Browser, /account");
  await expect(row).toContainText("Once");
});
