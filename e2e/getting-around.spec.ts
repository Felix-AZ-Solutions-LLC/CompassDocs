import { test, expect, type Page } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

// Getting around (1.29.2): the icon rail and its panel, favorites, Ctrl K on
// the page you're on, the dashboard's order and its real search box, the full
// lists, pins on Links, and the Status page's note and edit.

const rail = (page: Page) => page.getByRole("navigation", { name: "Main" });
const sidebar = (page: Page) => page.getByRole("complementary", { name: "Sidebar" });
const favorites = (page: Page) => page.getByRole("navigation", { name: "Favorites" });
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
/** The sidebar says so once the page is live. */
const ready = (page: Page) => expect(page.locator("aside[data-app-sidebar][data-live]")).toBeVisible();
const OPEN = "Open the side panel";
const CLOSE = "Close the side panel";

async function openPalette(page: Page) {
  await ready(page);
  await page.keyboard.press("Control+k");
  await expect(palette(page).getByRole("combobox")).toBeFocused();
}

async function makeSpace(page: Page, name: string): Promise<{ id: number; slug: string }> {
  const slug = name.toLowerCase().replace(/\s+/g, "-");
  const made = await api(page, "/api/admin/spaces", { method: "POST", body: { name, slug, icon: "🧭", description: "Getting around", visibility: "internal" } });
  const id = made.body?.space?.id ?? made.body?.id;
  expect(id, "space created").toBeTruthy();
  return { id, slug };
}
const docs: number[] = [];
async function makeDoc(page: Page, space_id: number, title: string, status: "draft" | "published" = "published"): Promise<number> {
  const made = await api(page, "/api/documents", { method: "POST", body: { title, space_id, type: "knowledge", status, content: "Some words." } });
  expect(made.status, `created "${title}"`).toBeLessThan(300);
  docs.push(made.body.doc.id);
  return made.body.doc.id;
}

test.describe("getting around", () => {
  let page: Page;
  const s = Date.now();
  let space = { id: 0, slug: "" };
  let other = { id: 0, slug: "" };
  let doc = 0;
  const TITLE = `Compass bearings ${s}`;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await login(page, ADMIN);
    space = await makeSpace(page, `Navigation ${s}`);
    other = await makeSpace(page, `Elsewhere ${s}`);
    doc = await makeDoc(page, space.id, TITLE);
  });
  test.afterAll(async () => {
    // A space goes only when nothing is left in it, the Trash included.
    for (const id of docs) {
      await api(page, `/api/documents/${id}`, { method: "DELETE" });
      await api(page, `/api/trash/${id}`, { method: "DELETE" });
    }
    for (const x of [space, other]) if (x.id) await api(page, `/api/admin/spaces/${x.id}`, { method: "DELETE" });
    await page.close();
  });

  test("the rail names every section; the panel follows it, and stays closed when closed", async () => {
    await page.goto("/");
    await ready(page);
    await expect(rail(page).getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    await expect(rail(page).getByText("Spaces", { exact: true })).toBeVisible();
    // Directory, Links, News and Status are one click away in the bar, not on the rail.
    await expect(rail(page).getByRole("button", { name: "Essentials" })).toBeHidden();
    const essentials = page.locator("[data-app-bar]").getByRole("navigation", { name: "Essentials" });
    for (const [name, address] of [["Directory", "directory"], ["Links", "links"], ["News", "news"], [/^Status/, "status"]] as const) {
      await essentials.getByRole("link", { name }).click();
      await page.waitForURL(`**/${address}`);
      await expect(essentials.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
      await expect(essentials.locator("[aria-current]")).toHaveCount(1);
    }
    await rail(page).getByRole("button", { name: /^My work/ }).click();
    await expect(sidebar(page).getByRole("link", { name: "My drafts" })).toBeVisible();
    // Analytics and Trash are folded under My work.
    await sidebar(page).getByRole("button", { name: "Manage", exact: true }).click();
    await sidebar(page).getByRole("link", { name: "Trash" }).click();
    await page.waitForURL("**/trash");
    await expect(sidebar(page).getByRole("link", { name: "Trash" })).toHaveAttribute("aria-current", "page");

    // A space is one click further than it was, and its pages are right there.
    await rail(page).getByRole("button", { name: "Spaces" }).click();
    await sidebar(page).getByRole("link", { name: `Navigation ${s}` }).click();
    await page.waitForURL(`**/spaces/${space.slug}`);
    await sidebar(page).getByRole("link", { name: TITLE }).click();
    await page.waitForURL(`**/doc/${doc}`);
    await expect(sidebar(page).getByRole("link", { name: TITLE })).toHaveAttribute("aria-current", "page");

    // Nothing in the rail or the bar moves when the panel slides away; the page takes the room.
    const places = () => page.locator(".nav-rail :is(a, button)").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }));
    const before = await places();
    const wide = (await page.locator("#main").boundingBox())!.width;
    await sidebar(page).getByRole("button", { name: CLOSE }).click();
    await expect(page.locator("#nav-panel")).toHaveCount(0);
    expect(await places()).toEqual(before);
    expect((await page.locator("#main").boundingBox())!.width).toBeGreaterThan(wide + 200);
    await page.reload();
    await expect(page.locator("#nav-panel")).toHaveCount(0);
    // Drawn closed by the server, so nothing folds away as the page loads.
    expect(await (await page.request.get("/directory")).text()).not.toContain('id="nav-panel"');
    await sidebar(page).getByRole("button", { name: OPEN }).click();
    await expect(page.locator("#nav-panel")).toBeVisible();
    // The key does the same, and so does the section you're in.
    await ready(page);
    await page.keyboard.press("[");
    await expect(page.locator("#nav-panel")).toHaveCount(0);
    await page.goto("/");
    await ready(page);
    await rail(page).getByRole("link", { name: "Dashboard" }).click();
    await expect(page.locator("#nav-panel")).toBeVisible();
    // What was just read is there, on the way back.
    await expect(page.getByRole("navigation", { name: "Recently opened" }).getByRole("link", { name: TITLE })).toBeVisible();
  });

  test("every section and Settings fit in a short window, and the picture's menu has the rest", async () => {
    await page.setViewportSize({ width: 1280, height: 640 });
    try {
      await page.goto("/");
      await ready(page);
      await expect(rail(page).getByRole("link", { name: "Settings" })).toBeInViewport({ ratio: 1 });
      expect(await rail(page).evaluate((n) => n.scrollHeight - n.clientHeight)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: /, account menu$/ }).click();
      const menu = page.getByRole("menu", { name: "Account menu" });
      for (const name of ["Your account", "What's new", /^Theme/, "Sign out"]) await expect(menu.getByRole("menuitem", { name })).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    } finally {
      await page.setViewportSize({ width: 1280, height: 720 });
    }
  });

  test("a star keeps a document in the panel and in Ctrl K; Undo puts it back", async () => {
    await page.goto(`/doc/${doc}`);
    await ready(page);
    const star = page.getByRole("button", { name: "Favorite", exact: true }).first();
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await expect(favorites(page).getByRole("link", { name: TITLE })).toBeVisible();
    await page.goto("/links");
    await expect(favorites(page).getByRole("link", { name: TITLE })).toBeVisible();
    await openPalette(page);
    await expect(palette(page).getByRole("group", { name: "Favorites" }).getByRole("option", { name: new RegExp(TITLE) })).toBeVisible();
    await page.keyboard.press("Escape");

    await favorites(page).getByRole("link", { name: TITLE }).hover();
    await favorites(page).getByRole("button", { name: `Remove ${TITLE} from favorites` }).click();
    await expect(favorites(page).getByRole("link", { name: TITLE })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(favorites(page).getByRole("link", { name: TITLE })).toBeVisible();
  });

  test("Ctrl K works on the document you're on: it moves, and Undo moves it back", async () => {
    await page.goto(`/doc/${doc}`);
    await openPalette(page);
    const here = palette(page).getByRole("group", { name: "On this page" });
    for (const name of [/^Edit this document/, /^Move to another space/, /^Version history/, /^Copy link/, /^Print/]) {
      await expect(here.getByRole("option", { name })).toBeVisible();
    }
    await here.getByRole("option", { name: /^Move to another space/ }).click();
    const dialog = page.getByRole("dialog", { name: "Move to another space" });
    await dialog.getByLabel("Space").selectOption({ label: `Elsewhere ${s}` });
    await dialog.getByRole("button", { name: "Move" }).click();
    await expect(page.getByText(`Moved to Elsewhere ${s}.`)).toBeVisible();
    expect((await api(page, `/api/documents/${doc}`)).body.doc.space_id).toBe(other.id);
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect.poll(async () => (await api(page, `/api/documents/${doc}`)).body.doc.space_id).toBe(space.id);
  });

  test("Ctrl K never ends in nothing, and finds a settings page", async () => {
    await page.goto("/");
    await openPalette(page);
    await page.keyboard.type(`zzqx${s}`);
    await expect(palette(page).getByText("No matches.", { exact: true })).toBeVisible();
    await expect(palette(page).getByRole("option", { name: /^Ask / })).toBeVisible();
    await palette(page).getByRole("option", { name: /^Search everything for/ }).click();
    await page.waitForURL(/\/search\?q=zzqx\d+$/);
    await expect(page.getByLabel("search by keyword")).toHaveValue(`zzqx${s}`);

    await openPalette(page);
    await page.keyboard.type("backups");
    await palette(page).getByRole("group", { name: "Settings" }).getByRole("option", { name: /^Backups/ }).first().click();
    await page.waitForURL(/\/admin\/backups/);
  });

  test("the dashboard's box is typed in, and what needs you comes before the news", async () => {
    const note = await api(page, "/api/admin/announcements", { method: "POST", body: { title: `Plain news ${s}`, body: "x", level: "info" } });
    expect(note.status).toBeLessThan(300);
    try {
      // Three drafts are on the dashboard; the fourth is behind "All".
      for (let i = 1; i <= 4; i++) await makeDoc(page, space.id, `Unfinished ${i} ${s}`, "draft");
      await page.goto("/");
      await page.getByRole("link", { name: /^All \d+ drafts$/ }).click();
      await page.waitForURL("**/my-drafts");
      await page.getByLabel("Filter my drafts").fill(String(s));
      await expect(page.locator("#main").getByRole("row")).toHaveCount(5);
      await expect(page.locator("#main").getByRole("link", { name: `Unfinished 1 ${s}` })).toBeVisible();

      await page.goto("/due-for-review");
      await expect(page.getByRole("heading", { level: 1, name: "Due for review" })).toBeVisible();

      await page.goto("/");
      const attention = page.getByRole("heading", { name: /^Needs your attention/ });
      if (await attention.count()) {
        const [a, n] = await Promise.all([attention.boundingBox(), page.getByText(`Plain news ${s}`).boundingBox()]);
        expect(a!.y).toBeLessThan(n!.y);
      }
      await page.getByLabel("search by keyword").fill("compass bearings");
      await page.keyboard.press("Enter");
      await page.waitForURL(/\/search\?q=compass\+bearings$/);
      await expect(page.locator("#main").getByRole("link", { name: new RegExp(TITLE) }).first()).toBeVisible();
    } finally {
      const id = note.body?.announcement?.id ?? note.body?.id;
      if (id) await api(page, `/api/admin/announcements/${id}`, { method: "DELETE" });
    }
  });

  test("Links: filter, pin, and Undo an unpin", async () => {
    const made = await api(page, "/api/admin/links", { method: "POST", body: { title: `Tide tables ${s}`, url: "https://example.com/tides", description: "Harbor" } });
    const id = made.body?.link?.id ?? made.body?.id;
    try {
      await page.goto("/links");
      await ready(page);
      await page.getByLabel("Filter links").fill(`harbor ${s}`);
      const pin = page.getByRole("button", { name: `Pin Tide tables ${s}` });
      await expect(page.locator("#main .card-grid > div")).toHaveCount(1);
      await pin.click();
      await expect(pin).toHaveAttribute("aria-pressed", "true");
      await pin.click();
      await expect(pin).toHaveAttribute("aria-pressed", "false");
      await page.getByRole("button", { name: "Undo" }).first().click();
      await expect(pin).toHaveAttribute("aria-pressed", "true");
    } finally {
      if (id) await api(page, `/api/admin/links/${id}`, { method: "DELETE" });
    }
  });

  test("Status: a service is edited in place, and an incident ends with a note", async () => {
    const made = await api(page, "/api/admin/status", { method: "POST", body: { name: `Phones ${s}`, provider: "manual", source_url: "" } });
    const id = made.body.service.id;
    try {
      await api(page, "/api/status/incidents", { method: "POST", body: { action: "declare", service_id: id, title: `Static ${s}`, severity: "degraded" } });
      await page.goto("/status");
      await ready(page);
      await page.getByRole("button", { name: `Edit Phones ${s}` }).focus();
      await page.keyboard.press("Enter");
      const edit = page.getByRole("dialog", { name: `Edit Phones ${s}` });
      await edit.getByLabel("Name").fill(`Desk phones ${s}`);
      await edit.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText(`Desk phones ${s} — Static ${s}`)).toBeVisible();

      const card = page.locator("div.rounded-xl", { hasText: `Static ${s}` }).last();
      await card.getByRole("button", { name: "Mark resolved" }).click();
      const done = page.getByRole("dialog", { name: `Resolve "Static ${s}"` });
      await done.getByLabel("Closing note (optional)").fill("A new cable.");
      await done.getByRole("button", { name: "Mark resolved" }).click();
      await expect(page.getByRole("listitem").filter({ hasText: `Static ${s}` }).getByText("A new cable.")).toBeVisible();
    } finally {
      await api(page, `/api/admin/status?id=${id}`, { method: "DELETE" });
    }
  });
});

test("on a phone the rail stays, and the panel is a drawer beside it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await login(page, ADMIN);
  await ready(page);
  const aside = page.locator("aside[data-app-sidebar]");
  expect((await aside.boundingBox())!.width).toBeLessThan(80);
  await page.getByRole("button", { name: OPEN }).click();
  const drawer = page.getByRole("dialog", { name: "Main navigation" });
  await expect(drawer.getByRole("navigation", { name: "Favorites" })).toBeVisible();
  const box = (await page.locator("#nav-panel").boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  // The bar has no room for them here, so Essentials is on the rail.
  await expect(page.locator("[data-app-bar]").getByRole("link", { name: "Directory" })).toBeHidden();
  await rail(page).getByRole("button", { name: "Essentials" }).click();
  await drawer.getByRole("link", { name: "Directory" }).click();
  await page.waitForURL("**/directory");
  await expect(drawer).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
