import { test, expect, type Browser, type Page } from "@playwright/test";
import { ADMIN, EDITOR, api, ensureUser, layout, login } from "./helpers";

// A space's page and the Trash (1.29.5) in a real browser:
//   front page   pin from the menu, what a reader sees, the same pin from the document's own menu
//   filters      in the address, kept by Back and in every layout
//   new          "New document" starts in the space on screen
//   tree         Move down and Undo from the keyboard, a real drag, an order that is still there after a reload
//   bulk         Move to Trash with Undo
//   Trash        who deleted it, a preview, everything selected and deleted for good

const see = expect.configure({ timeout: 45_000 });
const s = Date.now().toString(36);
const notice = (page: Page, text: string | RegExp) => page.locator("[data-toast]").filter({ hasText: text });
const list = (page: Page) => page.getByRole("region", { name: "Documents", exact: true });
const front = (page: Page) => page.getByRole("region", { name: "Front page" });

async function newDoc(page: Page, space: number, title: string, extra: Record<string, unknown> = {}): Promise<number> {
  const r = await api(page, "/api/documents", {
    method: "POST",
    body: { space_id: space, title, type: "knowledge", status: "published", content: `Words of ${title}.`, summary: "", tags: [], ...extra },
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.doc.id as number;
}

const nested = async (page: Page, on: boolean) => expect((await api(page, "/api/admin/settings", { method: "PATCH", body: { nested_pages_enabled: on } })).status).toBe(200);

test.describe("a space", () => {
  let space: { id: number; slug: string };
  let docs: Record<string, number>;

  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    const made = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `Front ${s}${Math.random().toString(36).slice(2, 5)}`, description: "" } });
    expect([200, 201], JSON.stringify(made.body)).toContain(made.status);
    space = made.body.space ?? made.body;
    docs = {};
    for (const t of ["Apple", "Banana", "Cherry"]) docs[t] = await newDoc(page, space.id, `${t} ${s}`);
    docs.Draft = await newDoc(page, space.id, `Draft ${s}`, { status: "draft", type: "sop" });
  });
  test.afterEach(async ({ page }) => {
    await nested(page, false);
    for (const id of Object.values(docs)) {
      await api(page, `/api/documents/${id}`, { method: "DELETE" });
      await api(page, `/api/trash/${id}`, { method: "DELETE" });
    }
    await api(page, `/api/admin/spaces/${space.id}`, { method: "DELETE" });
  });

  const tree = (page: Page) => list(page).getByRole("list", { name: "Pages" });
  const order = (page: Page) => tree(page).getByRole("link").allInnerTexts().then((all) => all.map((t) => /(Apple|Banana|Cherry|Draft)/.exec(t)?.[1]).join(" "));

  test("pinned in one click, and a reader finds it under Start here", async ({ page, browser }: { page: Page; browser: Browser }) => {
    await page.goto(`/spaces/${space.slug}`);
    await page.locator("#main").getByRole("button", { name: /^More actions for Front / }).click();
    await page.getByRole("menuitem", { name: "Pin a document…" }).click();
    const dialog = page.getByRole("dialog", { name: "Pin a document" });
    await dialog.getByPlaceholder("Search by title…").fill("Cher");
    await dialog.getByText(`Cherry ${s}`).click();
    await expect(notice(page, /^Pinned "Cherry/)).toBeVisible();
    await see(front(page).getByRole("heading", { name: "Start here" })).toBeVisible();

    // From the document: its More menu says it is pinned.
    await page.goto(`/doc/${docs.Banana}`);
    await page.getByRole("button", { name: /^More actions for / }).first().click();
    await page.getByRole("menuitem", { name: "Pin to the space's page" }).click();
    await expect(notice(page, /^Pinned "Banana/)).toBeVisible();

    await ensureUser(page, EDITOR, "editor", "E2E Editor");
    const other = await browser.newContext();
    try {
      const reader = await other.newPage();
      await login(reader, EDITOR);
      await reader.goto(`/spaces/${space.slug}`);
      const start = front(reader).getByRole("region", { name: "Start here" });
      await see(start.getByRole("link", { name: new RegExp(`Cherry ${s}`) })).toHaveAttribute("href", `/doc/${docs.Cherry}`);
      await expect(start.getByRole("link", { name: new RegExp(`Banana ${s}`) })).toBeVisible();
      await expect(reader.locator("#main").getByRole("button", { name: /^More actions for Front / })).toHaveCount(0);
    } finally {
      await other.close();
    }
  });

  test("the front page's style is the space's: chosen on the page, drawn at once, and the blue card keeps clear of the blue around it", async ({ page }) => {
    await page.goto(`/spaces/${space.slug}`);
    const card = page.locator("#main .bg-compass-800").first();
    // Inset on every side, with the side panel open, closed, and on a phone.
    const clear = async () => {
      const [c, m] = [(await card.boundingBox())!, (await page.locator("#main").boundingBox())!];
      expect(Math.min(c.x - m.x, c.y - m.y, m.x + m.width - (c.x + c.width))).toBeGreaterThanOrEqual(12);
    };
    await see(card).toBeVisible();
    await clear();
    // White ink around it, dark ink in the search box.
    const box = card.getByRole("textbox");
    expect(await box.evaluate((el) => getComputedStyle(el).color)).not.toBe(await box.evaluate((el) => getComputedStyle(el).backgroundColor));
    await page.getByRole("button", { name: "Close the side panel" }).click();
    await page.waitForTimeout(400);
    await clear();
    await page.setViewportSize({ width: 390, height: 800 });
    await clear();
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.locator("#main").getByRole("button", { name: /^More actions for Front / }).click();
    await page.getByRole("menuitem", { name: "Front page style…" }).click();
    const dialog = page.getByRole("dialog", { name: "Front page style" });
    await expect(dialog.getByRole("radio", { name: "Blue card" })).toBeChecked();
    await dialog.getByRole("radio", { name: "Blue card" }).press("ArrowDown");
    await expect(dialog.getByRole("radio", { name: "Open and white" })).toBeChecked();
    await dialog.getByText("Two halves").click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await see(card).toHaveCount(0);
    await expect(page.locator("#main").getByRole("heading", { level: 1 })).toContainText("Front ");
    await page.reload();
    await expect(card).toHaveCount(0);
  });

  test("filters are in the address: Back and another layout keep them; New document starts here", async ({ page }) => {
    await page.goto(`/spaces/${space.slug}?view=table`);
    await expect(page.locator("[data-app-bar]").getByRole("link", { name: "New document" })).toHaveAttribute("href", `/doc/new?space=${space.slug}`);
    const filters = page.getByRole("group", { name: "Filter documents" });
    await filters.getByRole("button", { name: /^Drafts/ }).click();
    await see(page).toHaveURL(/show=drafts/);
    await expect(list(page).locator("tbody tr")).toHaveCount(1);
    await list(page).getByRole("link", { name: new RegExp(`Draft ${s}`) }).click();
    await page.waitForURL(`**/doc/${docs.Draft}`);
    await page.goBack();
    await see(list(page).locator("tbody tr")).toHaveCount(1);
    await layout(page, "Cards");
    await expect(list(page).getByRole("link")).toHaveCount(1);
    await filters.getByRole("button", { name: /^All/ }).click();
    await see(page).not.toHaveURL(/show=/);
    await expect(list(page).getByRole("link")).toHaveCount(4);
  });

  test("pages in order: from the menu with the keyboard, by dragging, and after a reload", async ({ page }) => {
    // The Tree layout comes with nested pages, which a workspace switches on.
    await nested(page, true);
    await page.goto(`/spaces/${space.slug}?view=tree`);
    await see.poll(() => order(page)).toBe("Apple Banana Cherry Draft");
    const grip = page.getByRole("button", { name: `Move Apple ${s}`, exact: true });
    await grip.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Move down" }).press("Enter");
    await see.poll(() => order(page)).toBe("Banana Apple Cherry Draft");
    await expect(grip).toBeFocused();
    await notice(page, /^Moved "Apple/).getByRole("button", { name: "Undo" }).click();
    await see.poll(() => order(page)).toBe("Apple Banana Cherry Draft");

    // Onto the middle of a row: under it.
    const onto = tree(page).getByRole("link", { name: new RegExp(`Apple ${s}`) });
    await page.getByRole("button", { name: `Move Cherry ${s}`, exact: true }).dragTo(onto);
    await see.poll(() => order(page)).toBe("Apple Cherry Banana Draft");
    await see.poll(async () => (await api(page, `/api/documents/${docs.Cherry}`)).body?.doc?.parent_id).toBe(docs.Apple);
    await page.reload();
    await see.poll(() => order(page)).toBe("Apple Cherry Banana Draft");
  });

  test("several to the Trash and back; then a look, and all of them gone for good", async ({ page }) => {
    await page.goto(`/spaces/${space.slug}?view=table`);
    for (const t of ["Apple", "Banana"]) await page.getByLabel(`Select ${t} ${s}`).check();
    const bar = page.getByRole("region", { name: "Selected documents" });
    await bar.getByRole("button", { name: "Move to Trash" }).click();
    await notice(page, /^Moved 2 documents to the Trash\./).getByRole("button", { name: "Undo" }).click();
    await see(list(page).locator("tbody tr")).toHaveCount(4);

    for (const t of ["Apple", "Banana"]) await page.getByLabel(`Select ${t} ${s}`).check();
    await bar.getByRole("button", { name: "Move to Trash" }).click();
    await see(list(page).locator("tbody tr")).toHaveCount(2);

    await page.goto(`/trash?q=${s}`);
    const row = page.locator("tr", { hasText: `Apple ${s}` });
    await see(row).toContainText(/by /);
    await row.getByRole("button", { name: new RegExp(`Apple ${s}`) }).first().click();
    const look = page.getByRole("dialog");
    await see(look.getByText(`Words of Apple ${s}.`)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(look).toHaveCount(0);

    await page.getByLabel("Select all documents on this page").check();
    await page.getByRole("button", { name: "Delete permanently…" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
    await page.getByRole("dialog").getByRole("button", { name: "Delete permanently" }).click();
    await see(page.locator("tr", { hasText: `Apple ${s}` })).toHaveCount(0);
    expect((await api(page, `/api/documents/${docs.Apple}`)).status).toBe(404);
  });
});
