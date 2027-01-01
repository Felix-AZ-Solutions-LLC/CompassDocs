// Reading a document (1.29.3): the header's Edit, Copy link and More, a copy,
// what changed since the last visit, ticks that stay, a file replaced behind
// its link, an edited comment, and tags that search.

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN, EDITOR, api, ensureUser, login } from "./helpers";

const see = expect.configure({ timeout: 30_000 });
const s = Date.now();

test.describe.serial("reading a document", () => {
  let context: BrowserContext;
  let page: Page;
  let space: { id: number; slug: string };
  const docs: number[] = [];

  async function newDoc(title: string, content: string, extra: Record<string, unknown> = {}): Promise<number> {
    const r = await api(page, "/api/documents", { method: "POST", body: { space_id: space.id, title, type: "knowledge", status: "published", summary: "", content, tags: [], ...extra } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    docs.push(r.body.doc.id);
    return r.body.doc.id;
  }
  const more = (p: Page, title: string) => p.getByRole("button", { name: `More actions for ${title}` }).first();
  const pick = async (p: Page, title: string, item: string | RegExp) => {
    await more(p, title).click();
    await p.getByRole("menuitem", { name: item }).click();
  };

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    page = await context.newPage();
    await login(page, ADMIN);
    await ensureUser(page, EDITOR, "editor", "E2E Editor");
    const r = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `Reading ${s}`, slug: `reading-${s}`, icon: "📖", description: "", visibility: "internal" } });
    const id = r.body?.space?.id ?? r.body?.id;
    expect(id, "space created").toBeTruthy();
    space = { id, slug: `reading-${s}` };
  });
  test.afterAll(async () => {
    for (const id of docs) await api(page, `/api/documents/${id}`, { method: "DELETE" });
    await api(page, `/api/admin/spaces/${space.id}`, { method: "DELETE" });
    await context.close();
  });

  test("Edit in words, Copy link by its name, the rest named in More, at any width", async () => {
    const title = `Header ${s}`;
    const id = await newDoc(title, "Text.");
    await page.goto(`/doc/${id}`);
    const main = page.locator("#main");
    await see(main.getByRole("link", { name: "Edit", exact: true }).first()).toHaveAttribute("href", `/doc/${id}/edit`);
    await main.getByRole("button", { name: "Copy link", exact: true }).first().click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/doc/${id}$`));

    await more(page, title).click();
    const menu = page.getByRole("menu", { name: `More actions for ${title}` });
    for (const name of ["Print or save as PDF", "Version history", "Download as Markdown", "Duplicate", "New draft branch", "Move to Trash"]) {
      await expect(menu.getByRole("menuitem", { name, exact: true })).toBeVisible();
    }
    await expect(menu.getByRole("menuitem").last()).toHaveText("Move to Trash");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more(page, title)).toBeFocused();

    await page.setViewportSize({ width: 375, height: 800 });
    await more(page, title).click();
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test("Duplicate opens a draft of its own", async () => {
    const title = `Original ${s}`;
    const id = await newDoc(title, "Copy me.");
    await page.goto(`/doc/${id}`);
    await pick(page, title, "Duplicate");
    await see(page).toHaveURL(/\/doc\/\d+\/edit$/);
    const copy = Number(/\/doc\/(\d+)\/edit/.exec(page.url())![1]);
    docs.push(copy);
    expect(copy).not.toBe(id);
    const doc = (await api(page, `/api/documents/${copy}`)).body.doc;
    expect([doc.title, doc.status, doc.space_id]).toEqual([`Copy of ${title}`, "draft", space.id]);
  });

  test("what changed since the last visit: for the reader, not for who changed it", async ({ browser }) => {
    const title = `Changed ${s}`;
    const id = await newDoc(title, "First words.");
    const other = await browser.newContext();
    const reader = await other.newPage();
    try {
      await login(reader, EDITOR);
      const tracked = reader.waitForResponse((r) => r.url().endsWith("/api/track"));
      await reader.goto(`/doc/${id}`);
      await tracked;
      await expect(reader.getByText(/since you last read it/)).toHaveCount(0);

      const saved = await api(page, `/api/documents/${id}`, { method: "PUT", body: { content: "Second words." } });
      expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(300);
      await page.goto(`/doc/${id}`);
      await see(page.locator("h1")).toHaveText(title);
      await expect(page.getByText(/since you last read it/)).toHaveCount(0);

      await reader.goto(`/doc/${id}`);
      await see(reader.getByText("1 version since you last read it.")).toBeVisible();
      await reader.getByRole("link", { name: "See what changed" }).click();
      await see(reader).toHaveURL(new RegExp(`/doc/${id}/history\\?from=\\d+&to=current`));
      await see(reader.getByText("Second words.").first()).toBeVisible();
      await reader.goto(`/doc/${id}`);
      await see(reader.locator("h1")).toHaveText(title);
      await expect(reader.getByText(/since you last read it/)).toHaveCount(0);
    } finally {
      await other.close();
    }
  });

  test("ticks stay with their step, and Start over can be undone", async () => {
    const id = await newDoc(`Steps ${s}`, "- [ ] Back up\n- [ ] Reboot\n- [ ] Check");
    await page.goto(`/doc/${id}`);
    await page.getByRole("checkbox", { name: "Reboot" }).check();
    await see(page.getByText("1 of 3 done")).toBeVisible();
    await api(page, `/api/documents/${id}`, { method: "PUT", body: { content: "- [ ] Tell people\n- [ ] Back up\n- [ ] Reboot\n- [ ] Check" } });
    await page.reload();
    await see(page.getByText("1 of 4 done")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Reboot" })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Back up" })).not.toBeChecked();
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(page.getByText("0 of 4 done")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(page.getByRole("checkbox", { name: "Reboot" })).toBeChecked();
  });

  test("a file replaced and renamed behind its link", async () => {
    const id = await newDoc(`Files ${s}`, "Text.");
    await page.goto(`/doc/${id}`);
    const panel = page.getByRole("region", { name: "Attachments" });
    const file = (name: string, text: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
    await panel.locator('input[type="file"][multiple]').setInputFiles(file("guide.txt", "old"));
    const link = panel.getByRole("link", { name: /^guide\.txt/ });
    await see(link).toBeVisible();
    const href = (await link.getAttribute("href"))!;
    // 1.29.8: the name opens the file in a tab; Download is beside it, at the file's own address.
    expect(href).toMatch(/^\/api\/attachments\/\d+\?preview=1$/);
    const download = (await panel.getByRole("link", { name: "Download guide.txt" }).getAttribute("href"))!;
    const text = () => page.evaluate(async (u) => (await fetch(u)).text(), download);
    expect(await text()).toBe("old");

    await panel.getByRole("button", { name: "More actions for guide.txt" }).click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: "Replace the file…" }).click();
    await (await chooser).setFiles(file("guide-2.txt", "new"));
    await see(panel.getByRole("link", { name: /^guide-2\.txt/ })).toHaveAttribute("href", href);
    expect(await text()).toBe("new");
    await page.getByRole("button", { name: "Undo" }).first().click();
    await see(panel.getByRole("link", { name: /^guide\.txt/ })).toBeVisible();
    expect(await text()).toBe("old");

    await panel.getByRole("button", { name: "More actions for guide.txt" }).click();
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename the file" });
    await dialog.getByLabel("File name").fill("Handbook");
    await dialog.getByRole("button", { name: "Rename" }).click();
    await see(panel.getByRole("link", { name: /^Handbook\.txt/ })).toHaveAttribute("href", href);
  });

  test("your comment, edited", async () => {
    const id = await newDoc(`Said ${s}`, "Text.");
    await page.goto(`/doc/${id}`);
    const comments = page.locator("#comments");
    await comments.getByLabel("Add a comment").fill("Frist");
    await comments.getByRole("button", { name: "Comment", exact: true }).click();
    await see(comments.getByText("Frist")).toBeVisible();
    await comments.getByRole("button", { name: "Edit your comment" }).click();
    const box = comments.getByRole("textbox", { name: "Edit your comment" });
    await expect(box).toBeFocused();
    await box.fill("First");
    await comments.getByRole("button", { name: "Save", exact: true }).click();
    await see(comments.getByText("First", { exact: true })).toBeVisible();
    await expect(comments.getByText(/edited/)).toBeVisible();
    await expect(comments.getByRole("button", { name: "Edit your comment" })).toBeFocused();
  });

  test("a document with a button in it opens", async () => {
    const id = await newDoc(`With a button ${s}`, 'Words before.\n\n<a class="email-btn" href="https://example.com/go">Read more</a>\n');
    expect((await page.goto(`/doc/${id}`))?.status()).toBe(200);
    await see(page.getByRole("link", { name: "Read more" })).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("a tag finds the other pages with it", async () => {
    const tag = `on call ${s}`;
    const a = await newDoc(`Tagged one ${s}`, "Text.", { tags: [tag] });
    await newDoc(`Tagged two ${s}`, "Text.", { tags: [tag] });
    await newDoc(`Not tagged ${s}`, "Text.");
    await page.goto(`/doc/${a}`);
    await page.getByRole("link", { name: `#${tag}` }).click();
    await see(page).toHaveURL(/\/search\?/);
    await see(page.getByText(`Tagged two ${s}`)).toBeVisible();
    await expect(page.getByText(`Not tagged ${s}`)).toHaveCount(0);
  });
});
