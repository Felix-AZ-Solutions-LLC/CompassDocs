import { test, expect, type Locator } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.9.1 (item D2), 1.38.0: the editor's details sit beside the sheet where
// there is room for both, and are one folded line over it where there isn't;
// the toolbar keeps one height wherever the caret is, and the Markdown pane
// grows with the document.

const CONTENT = `Intro paragraph.\n\n## First section\n\n${"Lorem ipsum dolor sit amet. ".repeat(20)}\n\n## Second section\n\nMore text.\n`;

test("the details beside the sheet where there is room, one line over it at Full; no extra aside", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 } });
  const page = await ctx.newPage();
  await login(page, ADMIN);
  let docId: number | undefined;
  try {
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: { space_id: 1, title: `E2E editor layout ${Date.now()}`, type: "knowledge", status: "draft", content: CONTENT, tags: [] },
    });
    docId = made.body?.doc?.id;

    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "normal" } });
    await page.goto(`/doc/${docId}/edit`);
    const editor = page.locator(".tiptap").first();
    await editor.waitFor({ state: "visible", timeout: 15000 });
    const space = page.locator('label:has(span:text-is("Space")) select');
    const eb = (await editor.boundingBox())!;
    const sb = (await space.boundingBox())!;
    expect(sb.x, "the Space control is to the right of the text").toBeGreaterThan(eb.x + eb.width);
    expect(Math.abs(sb.y - eb.y), "and level with it, not above it").toBeLessThan(250);
    await expect(page.getByLabel("Summary", { exact: true })).toBeVisible();
    // 1.29.4: what most saves leave alone is a line that opens.
    for (const line of ["Schedule", "Change note"]) await expect(page.getByRole("button", { name: new RegExp(`^${line}`) })).toBeVisible();
    await page.getByRole("button", { name: /^Change note/ }).click();
    await expect(page.getByLabel("Change note", { exact: true })).toBeVisible();
    // The rail is not an <aside>: the sidebar stays the one aside the
    // specs locate.
    expect(await page.locator("aside").count()).toBe(1);

    // Scrolling a long document keeps the properties on screen.
    for (let i = 0; i < 40; i++) await editor.press("End");
    await page.locator("#main").evaluate((el) => el.scrollTo(0, 1200));
    await page.waitForTimeout(200);
    await expect(space).toBeInViewport();
    await expect(page.getByRole("button", { name: /save/i }).first()).toBeInViewport();

    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "full" } });
    await page.goto(`/doc/${docId}/edit`);
    await editor.waitFor({ state: "visible", timeout: 15000 });
    const details = page.getByRole("button", { name: /^Details/ });
    await expect(details).toHaveAttribute("aria-expanded", "false");
    await expect(space).toBeHidden();
    await details.click();
    await expect(space).toBeVisible();
    expect((await space.boundingBox())!.y, "at Full the details are over the text").toBeLessThan((await editor.boundingBox())!.y);
  } finally {
    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "normal" } });
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
    await ctx.close();
  }
});

test("the toolbar keeps its height as the caret moves, and the Markdown pane grows", async ({ page }) => {
  await login(page, ADMIN);
  let docId: number | undefined;
  try {
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: { space_id: 1, title: `E2E toolbar ${Date.now()}`, type: "knowledge", status: "draft", content: CONTENT, tags: [] },
    });
    docId = made.body?.doc?.id;
    await page.goto(`/doc/${docId}/edit`);
    const editor = page.locator(".tiptap").first();
    await editor.waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(1000);
    const context = page.locator('[aria-label="Tools for the current block"]');
    await expect(context).toBeVisible();
    const toolbar = context.locator("..");
    await editor.locator("p").first().click();
    const inParagraph = (await toolbar.boundingBox())!;
    await expect(context).toContainText(/appear here/);
    await editor.locator("h2").first().click();
    await expect(context).toContainText("Highlight");
    const inHeading = (await toolbar.boundingBox())!;
    expect(inHeading.height, "the toolbar never changes height").toBe(inParagraph.height);
    const text = editor.locator("p").first();
    const before = (await text.boundingBox())!.y;
    await editor.locator("p").first().click();
    await expect(context).toContainText(/appear here/);
    expect((await text.boundingBox())!.y, "the text does not shift").toBe(before);

    // Markdown: the pane is as tall as its content. The pane is found by its
    // placeholder: the Change note (1.10.0) is a textarea too.
    await page.getByRole("button", { name: "Markdown" }).click();
    const ta = page.getByPlaceholder(/^# Start writing/);
    await ta.waitFor();
    const short = (await ta.boundingBox())!.height;
    await ta.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n\n" + "Another line.\n".repeat(40));
    await page.waitForTimeout(200);
    const tall = (await ta.boundingBox())!.height;
    expect(tall, "the textarea grew with the document").toBeGreaterThan(short + 300);
    const overflow = await ta.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(overflow, "nothing scrolls inside the pane").toBeLessThanOrEqual(2);
  } finally {
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
  }
});

// 1.44.7: the Save bar is pinned over the page, and was over the sidebar too: half of the button on a wide screen,
// most of the menu on a phone.
test("nothing of the sidebar is behind the Save bar, on a wide screen or a phone", async ({ page }) => {
  await login(page, ADMIN);
  // What is seen there: behind the open menu the page is inert, which hides it from elementFromPoint and not from the eye.
  const inFront = (control: Locator) =>
    control.evaluate((el) => {
      const off = [...document.querySelectorAll("[inert]")];
      for (const e of off) e.removeAttribute("inert");
      const r = el.getBoundingClientRect();
      const seen = [0.2, 0.5, 0.8].every((part) => el.contains(document.elementFromPoint(r.left + r.width * part, r.top + r.height * 0.7)));
      for (const e of off) e.setAttribute("inert", "");
      return seen;
    });
  const made = await api(page, "/api/documents", { method: "POST", body: { space_id: 1, title: `E2E editor sidebar ${Date.now()}`, type: "knowledge", status: "draft", content: CONTENT, tags: [] } });
  const docId = made.body?.doc?.id;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/doc/${docId}/edit`);
    await page.locator(".tiptap").first().waitFor({ state: "visible", timeout: 15000 });
    const handle = page.getByRole("button", { name: /^(Open|Close) the side panel$/ });
    for (let i = 0; i < 2; i++) {
      await expect.poll(() => inFront(handle), { message: (await handle.getAttribute("aria-label")) ?? "the handle" }).toBe(true);
      await handle.click();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open the menu" }).click();
    const menu = page.getByRole("dialog", { name: "Main navigation" });
    await expect.poll(() => inFront(menu.getByRole("link", { name: "Dashboard" }).first())).toBe(true);
  } finally {
    await api(page, `/api/documents/${docId}`, { method: "DELETE" });
  }
});
