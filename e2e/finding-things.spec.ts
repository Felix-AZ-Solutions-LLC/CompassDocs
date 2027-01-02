import { test, expect, type Page } from "@playwright/test";
import { ADMIN, aiSwitchedOn, api, login } from "./helpers";

// Finding things (1.29.6): pages appear as you type and the AI answers when
// somebody presses Ask, once, and Back doesn't ask again; everyday words,
// files by name, the filter menus, and what to do when nothing is found. The
// answers are this spec's own (page.route): no AI is asked.

const s = Date.now();
const box = (page: Page) => page.locator("#main").getByLabel("search by keyword");
const answer = (page: Page) => page.getByRole("region", { name: "Answer", exact: true });
const askButton = (page: Page) => page.locator("#main").getByRole("button", { name: "Ask", exact: true });

test.describe("finding things", () => {
  test.describe.configure({ mode: "serial" });
  let page: Page;
  let aiOff = async () => {};
  let doc = 0;
  let space = { id: 0, slug: `finding-${s}` };
  let asked: { question: string; earlier?: unknown[] }[] = [];
  const TITLE = `Paid Time Off Policy ${s}`;

  test.beforeAll(async ({ browser }) => {
    aiOff = await aiSwitchedOn();
    page = await browser.newPage();
    await login(page, ADMIN);
    const made = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `Finding ${s}`, slug: space.slug, icon: "🔎", description: "", visibility: "internal" } });
    space = { ...space, id: made.body?.space?.id ?? made.body?.id };
    const d = await api(page, "/api/documents", { method: "POST", body: { space_id: space.id, title: TITLE, type: "policy", status: "published", content: `Everyone gets paid time off. Quokka${s}.` } });
    doc = d.body.doc.id;
    await page.route("**/api/ai-search", async (r) => {
      asked.push(r.request().postDataJSON());
      await r.fulfill({ json: { mode: "ai", answer: `Answer number ${asked.length}. [Doc 1]`, sources: [{ id: doc, title: TITLE, type: "policy", space_name: "Finding", space_icon: "🔎" }], people: [], asked: 1 } });
    });
    await page.route("**/api/ai-search/feedback", (r) => r.fulfill({ json: { ok: true } }));
  });
  test.beforeEach(() => {
    asked = [];
  });
  test.afterAll(async () => {
    if (doc) {
      await api(page, `/api/documents/${doc}`, { method: "DELETE" });
      await api(page, `/api/trash/${doc}`, { method: "DELETE" });
    }
    if (space.id) await api(page, `/api/admin/spaces/${space.id}`, { method: "DELETE" });
    await aiOff();
    await page.close();
  });

  test("typing finds by everyday words and asks nothing; Enter asks; Back doesn't ask again", async () => {
    await page.goto("/search");
    await box(page).pressSequentially(`vacation space:${space.slug}`);
    const row = page.getByRole("link", { name: new RegExp(TITLE) });
    await expect(row).toBeVisible();
    await expect(row).toContainText("“vacation” also means “");
    await expect(page.getByText("Ask “vacation”")).toBeVisible();
    expect(asked).toEqual([]);
    // The × is inside the box, at its end.
    const b = (await box(page).boundingBox())!;
    const x = (await page.getByRole("button", { name: "Clear the search" }).boundingBox())!;
    expect(x.y).toBeGreaterThanOrEqual(b.y);
    expect(x.y + x.height).toBeLessThanOrEqual(b.y + b.height + 1);
    expect(x.x).toBeGreaterThan(b.x + b.width / 2);

    await box(page).press("Enter");
    await expect(answer(page)).toContainText("Answer number 1.");
    expect(asked).toEqual([{ question: `vacation space:${space.slug}` }]);

    // The small number in the text leads to the source it stands for, as the source itself does.
    await expect(answer(page).getByRole("link", { name: `Source 1: ${TITLE}` })).toHaveAttribute("href", `/doc/${doc}`);
    await answer(page).getByRole("link", { name: TITLE, exact: true }).click();
    await page.waitForURL(`**/doc/${doc}`);
    await page.goBack();
    await expect(answer(page)).toContainText("Answer number 1.");
    await page.reload();
    await expect(answer(page)).toContainText("Answer number 1.");
    expect(asked).toHaveLength(1);

    await answer(page).getByLabel("Ask a follow-up").fill("And part-timers?");
    await answer(page).getByLabel("Ask a follow-up").press("Enter");
    await expect(answer(page)).toContainText("Answer number 2.");
    expect(asked[1].earlier).toEqual([{ question: "vacation", answer: "Answer number 1. [Doc 1]" }]);
    await answer(page).getByRole("button", { name: "No, this isn't right" }).last().click();
    await expect(answer(page).getByRole("button", { name: "No, this isn't right" }).last()).toHaveAttribute("aria-pressed", "true");
  });

  test("the dashboard: Enter searches, Ask asks, and nobody presses it twice", async () => {
    await page.goto("/");
    await box(page).fill(`Quokka${s}`);
    await box(page).press("Enter");
    await page.waitForURL(/\/search\?q=Quokka\d+$/);
    await expect(page.getByRole("link", { name: new RegExp(TITLE) })).toBeVisible();
    expect(asked).toEqual([]);

    await page.goto("/");
    await box(page).fill(`Quokka${s}`);
    await askButton(page).click();
    await expect(answer(page)).toContainText("Answer number 1.");
    await expect(page).toHaveURL(/\/search\?q=Quokka\d+$/);
    expect(asked).toHaveLength(1);
  });

  test("Ctrl K's Ask asks; the same address from outside only offers to", async () => {
    await page.goto("/links");
    await expect(page.locator("aside[data-app-sidebar][data-live]")).toBeVisible();
    await page.keyboard.press("Control+k");
    await page.keyboard.type(`Quokka${s}`);
    await page.getByRole("dialog", { name: "Command palette" }).getByRole("option", { name: /^Ask / }).click();
    await expect(answer(page)).toContainText("Answer number 1.");

    await page.goto(`/search?q=Quokka${s}+again&ask=1`);
    await expect(page.getByText(`Ask “Quokka${s} again”`)).toBeVisible();
    await expect(page.getByRole("heading", { name: /matching document/ })).toBeVisible();
    expect(asked).toHaveLength(1);
  });

  test("the menus write the filter; the arrow keys and Escape work in them", async () => {
    await page.goto(`/search?q=Quokka${s}`);
    const type = page.getByRole("button", { name: "Type", exact: true });
    await type.press("ArrowDown");
    const menu = page.getByRole("dialog", { name: "Filter by type" });
    await expect(menu.getByRole("button").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(type).toBeFocused();
    await type.click();
    await menu.getByRole("button", { name: "Policy" }).click();
    await expect(box(page)).toHaveValue(`Quokka${s} type:policy`);
    await expect(page).toHaveURL(/type%3Apolicy/);
    await expect(page.getByRole("link", { name: new RegExp(TITLE) })).toBeVisible();
  });

  test("a file is found by its name, with its document", async () => {
    const res = await page.request.post(`/api/documents/${doc}/attachments`, {
      headers: { origin: new URL(page.url()).origin },
      multipart: { file: { name: `holiday_calendar-${s}.txt`, mimeType: "text/plain", buffer: Buffer.from("Jan 1") } },
    });
    expect(res.status(), await res.text()).toBeLessThan(300);
    await page.goto(`/search?q=holiday+calendar+${s}`);
    const file = page.getByRole("listitem").filter({ hasText: `holiday_calendar-${s}.txt` });
    await expect(file.getByRole("link", { name: TITLE })).toHaveAttribute("href", `/doc/${doc}`);
  });

  test("nothing found: create it, with the name it was looked for by", async () => {
    await page.goto(`/search?q=badge+printer+zq${s}+type%3Asop`);
    await expect(page.getByText("No documents matched")).toBeVisible();
    await page.getByRole("button", { name: "Search without filters" }).click();
    await expect(box(page)).toHaveValue(`badge printer zq${s}`);
    await expect(page.getByRole("button", { name: "Report it as missing" })).toBeVisible();
    await page.getByRole("link", { name: "Create this document" }).click();
    await page.waitForURL(/\/doc\/new\?/);
    const blank = page.getByRole("link", { name: /^Blank document/ });
    if (await blank.count()) await blank.click();
    await expect(page.getByLabel("Document title")).toHaveValue(`Badge printer zq${s}`);
  });

  test("Settings: words that mean the same", async () => {
    await page.goto("/admin/workspace/content#search-words");
    const words = page.getByLabel(/^One group on each line/);
    const before = await words.inputValue();
    try {
      await words.fill(`flumph${s}, Quokka${s}\nalone`);
      await expect(page.getByText("“alone” is alone on its line")).toBeVisible();
      await page.locator("#search-words").getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator("#search-words").getByText("Saved")).toBeVisible();
      await page.goto(`/search?q=flumph${s}`);
      await expect(page.getByRole("link", { name: new RegExp(TITLE) })).toBeVisible();
    } finally {
      await api(page, "/api/admin/search-words", { method: "PUT", body: { words: before } });
    }
  });
});
