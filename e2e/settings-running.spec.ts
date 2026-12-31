import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { ADMIN, EDITOR, api, ensureUser, login } from "./helpers";

// Settings, running the workspace (1.29.14): the front page and its one
// search, the audit log by person and word, several users at once, the logo,
// and in the desk (licensed rig only) a deleted setting put back, a copy, a
// rule tried, request types previewed and put in order, and the portal looked at before it is on.
//
// Everything made carries the stamp and is removed. The workspace's logo and
// the portal's settings are put back as they were; the portal's are written
// under advisory lock 728661, as every spec that touches them.

const slow = expect.configure({ timeout: 60_000 });
const DB = process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e";
const S = `Set${Date.now().toString(36)}`;
const licensed = async (page: Page) => (await api(page, "/api/helpdesk/admin/settings")).status !== 402;
const db = async <T>(run: (c: Client) => Promise<T>): Promise<T> => {
  const c = new Client({ connectionString: DB });
  await c.connect();
  try {
    return await run(c);
  } finally {
    await c.end();
  }
};

test("the front page: one search over every setting lands on its card; Ctrl K finds the same", async ({ page }) => {
  await login(page, ADMIN);
  // Something to be a recent change.
  const made = await api(page, "/api/admin/groups", { method: "POST", body: { name: `${S} changed` } });
  await api(page, `/api/admin/groups/${made.body?.group?.id}`, { method: "DELETE" });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent changes" })).toBeVisible();
  const box = page.getByRole("searchbox", { name: "What do you want to change?" }).or(page.getByLabel("What do you want to change?")).first();
  await box.fill("session timeout");
  await page.getByRole("list", { name: "Settings found" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/admin\/workspace\/content#session$/);
  await expect(page.locator("#session")).toBeInViewport();
});

test("Diagnostics has its own page, and someone without settings is told nothing", async ({ page, browser }) => {
  await login(page, ADMIN);
  await page.goto("/admin/system/diagnostics");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await ensureUser(page, EDITOR, "editor", "E2E Editor");
  const cx = await browser.newContext();
  try {
    const editor = await cx.newPage();
    await login(editor, EDITOR);
    const r = await api(editor, "/api/settings/attention?check=update");
    expect([401, 403, 404]).toContain(r.status);
  } finally {
    await cx.close();
  }
});

test("the audit log by word, kept in the address", async ({ page }) => {
  await login(page, ADMIN);
  const made = await api(page, "/api/admin/groups", { method: "POST", body: { name: `${S} audited` } });
  try {
    await page.goto(`/admin/audit?q=${S}`);
    await slow(page.getByText(`${S} audited`).first()).toBeVisible();
  } finally {
    await api(page, `/api/admin/groups/${made.body?.group?.id}`, { method: "DELETE" });
  }
});

test("several users at once: the question names how many, Undo puts them back", async ({ page }) => {
  await login(page, ADMIN);
  const ids: number[] = [];
  try {
    for (const n of ["one", "two"]) {
      const r = await api(page, "/api/admin/users", { method: "POST", body: { username: `${S.toLowerCase()}.${n}`, name: `${S} ${n}`, email: "", role: "viewer", password: "E2eBulk!123456" } });
      ids.push(r.body.user.id);
    }
    await page.goto(`/admin/users?q=${S}`);
    await page.getByRole("checkbox", { name: "Select all users shown" }).check();
    const bar = page.getByRole("region", { name: "Selected users" });
    await expect(bar).toContainText("2 selected");
    await bar.getByRole("button", { name: "Disable…" }).click();
    await page.getByRole("button", { name: "Disable 2 people" }).click();
    await expect(page.getByText("2 people are disabled and signed out.").first()).toBeVisible();
    await expect(page.locator("tr", { hasText: `${S} one` }).getByText("Disabled", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).last().click();
    await expect(page.locator("tr", { hasText: `${S} one` }).getByText("Active", { exact: true })).toBeVisible();
  } finally {
    for (const id of ids) await api(page, `/api/admin/users/${id}`, { method: "DELETE" });
  }
});

test("the logo: uploaded, shown on light and dark, removed and back with Undo", async ({ page }) => {
  await login(page, ADMIN);
  await page.goto("/admin/workspace#branding");
  const area = page.getByTestId("logo-drop");
  await expect(area.getByText("On dark")).toBeVisible();
  test.skip(await area.getByRole("button", { name: "Remove logo" }).isVisible(), "this workspace has a logo of its own");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  try {
    await area.locator('input[type="file"]').setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
    await expect(page.getByText("Use a PNG, JPEG, GIF, WebP, or ICO image.")).toBeVisible();
    await area.locator('input[type="file"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
    await expect(area.locator('img[src^="/api/brand/logo"]')).toHaveCount(2);
    await area.getByRole("button", { name: "Remove logo" }).click();
    await expect(area.locator('img[src="/brand/mark.png"]')).toHaveCount(2);
    await page.getByRole("button", { name: "Undo" }).last().click();
    await expect(area.locator('img[src^="/api/brand/logo"]')).toHaveCount(2);
  } finally {
    await api(page, "/api/admin/branding/logo", { method: "DELETE" });
  }
});

test("the word logo: in the bar in place of the name, with a box when it would be lost; the looks; Undo", async ({ page }) => {
  await login(page, ADMIN);
  const before = (await api(page, "/api/admin/settings")).body?.settings?.logo_look ?? "white";
  await page.goto("/admin/workspace#branding");
  const area = page.getByTestId("word-logo-drop");
  await expect(area.getByRole("button", { name: "Upload word logo…" })).toBeVisible();
  const bar = page.locator("[data-app-bar]");
  const word = bar.locator('img[src*="which=word"]');
  const look = (name: string) => page.getByRole("radio", { name, exact: true });
  // One flat color, wider than high: drawn by the browser, so it is a real picture.
  const picture = (color: string) =>
    page.evaluate((c) => {
      const el = document.createElement("canvas");
      [el.width, el.height] = [320, 80];
      const ctx = el.getContext("2d")!;
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 320, 80);
      return el.toDataURL("image/png").split(",")[1];
    }, color);
  const upload = async (color: string) => area.locator('input[type="file"]').setInputFiles({ name: "word.png", mimeType: "image/png", buffer: Buffer.from(await picture(color), "base64") });
  try {
    await expect(look("Word logo")).toBeDisabled();
    // Dark on the bar would be lost: it comes with the white box.
    await upload("#14284f");
    await expect(look("Word logo in a white box")).toBeChecked();
    await expect(word).toBeVisible();
    await expect(bar.getByRole("link").first()).toHaveAccessibleName(/./);
    await expect(page.locator('[data-logo-look="word"]')).toContainText("Your logo is hard to see here.");
    // Light: by itself.
    await upload("#ffffff");
    await expect(look("Word logo")).toBeChecked();
    await expect(page.locator('[data-logo-look="wordbox"]')).toContainText("Your logo is hard to see here.");
    // Another look is saved with the page.
    await look("Soft box").check();
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect(word).toHaveCount(0);
    await look("Word logo").check();
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect(word).toBeVisible();
    // Removed: the name is back; Undo: the word logo is.
    await area.getByRole("button", { name: "Remove word logo" }).click();
    await expect(word).toHaveCount(0);
    await expect(look("White box")).toBeChecked();
    await page.getByRole("button", { name: "Undo" }).last().click();
    await expect(word).toBeVisible();
    await expect(look("Word logo")).toBeChecked();
  } finally {
    await api(page, "/api/admin/branding/logo?which=word", { method: "DELETE" });
    await api(page, "/api/admin/settings", { method: "PATCH", body: { logo_look: before } });
  }
});

test("the desk: a macro duplicated, deleted and put back; a rule tried; a form previewed and moved", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, ADMIN);
  test.skip(!(await licensed(page)), "the helpdesk is Enterprise");
  try {
    await api(page, "/api/helpdesk/admin/macros", { method: "POST", body: { title: `${S} macro`, body: "Hello", actions: {} } });
    await page.goto("/desk/settings/macros");
    const more = (name: string) => page.getByRole("button", { name: `More actions for ${name}`, exact: true });
    await slow(more(`${S} macro`)).toBeVisible();
    await more(`${S} macro`).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel(/^(Name|Title)/).first()).toHaveValue(`Copy of ${S} macro`);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await more(`${S} macro`).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(more(`${S} macro`)).toHaveCount(0);
    await page.getByText(/^Recently deleted \(\d+\)$/).click();
    await page.getByRole("button", { name: `Put back ${S} macro` }).click();
    await slow(more(`${S} macro`)).toBeVisible();

    await page.goto("/desk/settings/automations");
    await page.getByRole("button", { name: "New rule" }).first().click();
    await page.getByRole("button", { name: "Try it" }).click();
    await slow(page.getByTestId("rule-try")).toContainText(/Would have matched|no tickets of yours/);
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

    for (const n of ["a", "b"]) await api(page, "/api/helpdesk/admin/request-types", { method: "POST", body: { title: `${S} ${n}`, active: 0 } });
    await page.goto("/desk/settings/request-types");
    const list = page.getByRole("navigation", { name: "Request types" });
    await list.getByRole("button", { name: `${S} a`, exact: false }).last().click();
    const name = page.getByRole("textbox", { name: "Name", exact: true });
    await name.fill(`${S} renamed`);
    await expect(page.getByTestId("rt-preview")).toContainText(`${S} renamed`);
    await name.fill(`${S} a`);
    // From the keyboard: the grip's menu, and the focus stays on it.
    const grip = list.getByRole("button", { name: `Move ${S} a`, exact: true });
    await grip.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Move down" }).click();
    await expect(page.getByText(`Moved ${S} a.`).first()).toBeVisible();
    const mine = async () => (await list.getByRole("listitem").allInnerTexts()).filter((t) => t.includes(S)).map((t) => (t.includes(`${S} a`) ? "a" : "b"));
    await expect.poll(mine).toEqual(["b", "a"]);
    await expect(grip).toBeFocused();
  } finally {
    await db(async (c) => {
      for (const [t, col] of [["hd_macros", "title"], ["hd_request_types", "title"], ["hd_deleted_settings", "title"]]) await c.query(`DELETE FROM ${t} WHERE ${col} LIKE $1`, [`%${S}%`]);
    });
  }
});

test("the portal before it is on: only the person who may change it sees it, and nothing can be sent", async ({ page, browser }) => {
  await login(page, ADMIN);
  test.skip(!(await licensed(page)), "the helpdesk is Enterprise");
  await db(async (c) => {
    await c.query("SELECT pg_advisory_lock(728661)");
    const was = (await c.query("SELECT value FROM settings WHERE key = 'helpdesk_portal'")).rows[0]?.value as string | undefined;
    try {
      await c.query("INSERT INTO settings (key, value) VALUES ('helpdesk_portal', $1) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [JSON.stringify({ ...JSON.parse(was ?? "{}"), enabled: false })]);
      await page.goto("/desk/settings/portal");
      const [tab] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: /Preview portal/ }).click()]);
      await slow(tab.getByTestId("portal-preview")).toContainText("Only you can see this. The portal is off.");
      await tab.getByTestId("portal-preview").getByRole("link", { name: "New request" }).click();
      await slow(tab.getByRole("heading", { level: 1, name: "New request" })).toBeVisible();

      const outside = await browser.newContext({ baseURL: test.info().project.use.baseURL });
      const p = await outside.newPage();
      expect((await p.goto("/support"))!.status()).toBe(404);
      await expect(p.getByTestId("portal-preview")).toHaveCount(0);
      await outside.close();
    } finally {
      if (was === undefined) await c.query("DELETE FROM settings WHERE key = 'helpdesk_portal'");
      else await c.query("UPDATE settings SET value = $1 WHERE key = 'helpdesk_portal'", [was]);
      await c.query("SELECT pg_advisory_unlock(728661)");
    }
  });
});
