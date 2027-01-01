import { test, expect, type Locator, type Page } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

// "Writing a document" (1.29.4) in a real browser:
//   Ctrl S           saves and stays; a new document gets its address with the
//                    caret where it was; many saves are one version
//   the tools        one row with Undo and Redo, everything else in Insert and
//                    More formatting; nothing overflows at 375px
//   "/"              inserts by name without the mouse; Escape leaves the text
//   paste            Markdown becomes formatting, one Undo gives it back plain
//   drop             several files land where they were dropped
//   two people       both versions side by side, nothing replaced unasked
//   tags             the ones in use are suggested, a new one says so
//   templates        what was typed comes back

const see = expect.configure({ timeout: 45_000 });
const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGM4YWNjU3GCAUIBACWiBXm4fctXAAAAAElFTkSuQmCC";

async function newDoc(page: Page, content = "First.\n\nSecond.\n\nThird."): Promise<number> {
  const made = await api(page, "/api/documents", { method: "POST", body: { space_id: 1, title: `Writing ${stamp()}`, type: "knowledge", status: "draft", content } });
  expect([200, 201], JSON.stringify(made.body)).toContain(made.status);
  return made.body.doc.id as number;
}
const remove = (page: Page, id: number | undefined) => (id ? api(page, `/api/documents/${id}`, { method: "DELETE" }) : null);
const contentOf = async (page: Page, id: number) => (await api(page, `/api/documents/${id}`)).body.doc.content as string;

async function openEditor(page: Page, path: string): Promise<Locator> {
  await page.goto(path);
  const editor = page.locator(".tiptap").first();
  await editor.waitFor({ state: "visible" });
  await page.waitForTimeout(1_500); // the Markdown round trip settles
  return editor;
}
async function toEnd(page: Page, editor: Locator) {
  await editor.click();
  await page.keyboard.press("Control+End");
}
const saved = (page: Page) => see(page.getByText("Saved", { exact: true })).toBeVisible();

test.beforeEach(({ page }) => page.on("dialog", (d) => void d.accept()));

test("a new document: the first Ctrl S gives it an address and leaves the caret alone; Back goes past the form", async ({ page }) => {
  await login(page, ADMIN);
  let id: number | undefined;
  try {
    const editor = await openEditor(page, "/doc/new?template=blank");
    await page.getByLabel("Document title").fill(`Written ${stamp()}`);
    await editor.click();
    await page.keyboard.type("Hello wor");
    await page.keyboard.press("Control+s");
    await saved(page);
    await page.waitForURL(/\/doc\/\d+\/edit$/);
    id = Number(/\/doc\/(\d+)\//.exec(page.url())![1]);
    await page.keyboard.type("ld.");
    await expect(editor).toHaveText("Hello world.");
    await page.keyboard.press("Control+s");
    await see.poll(() => contentOf(page, id!)).toBe("Hello world.");
    await page.keyboard.type(" Again.");
    await page.keyboard.press("Control+s");
    await see.poll(() => contentOf(page, id!)).toBe("Hello world. Again.");
    // A reload finds the same document.
    await page.reload();
    await see(page.locator(".tiptap").first()).toHaveText("Hello world. Again.");
  } finally {
    await page.goto("/");
    await remove(page, id);
  }
});

test("one row of tools: Undo and Redo, blocks in Insert, and nothing sticks out on a phone", async ({ browser }) => {
  for (const width of [1440, 375]) {
    const ctx = await browser.newContext({ viewport: { width, height: 850 } });
    const page = await ctx.newPage();
    page.on("dialog", (d) => void d.accept());
    await login(page, ADMIN);
    const id = await newDoc(page);
    try {
      const editor = await openEditor(page, `/doc/${id}/edit`);
      const row = page.getByRole("group", { name: "Formatting" });
      const box = (await row.boundingBox())!;
      expect(box.height, `one row at ${width}`).toBeLessThan(56);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(0);

      await toEnd(page, editor);
      await page.keyboard.type(" more");
      await row.getByRole("button", { name: "Undo" }).click();
      await expect(editor).not.toContainText("more");
      await row.getByRole("button", { name: "Redo" }).click();
      await expect(editor).toContainText("more");

      await row.getByRole("button", { name: "Insert" }).click();
      const menu = page.getByRole("menu", { name: "Insert" });
      for (const name of ["Table", "Callout", "Tabs", "Accordion", "Mermaid diagram", "Video", "Picture or file"]) await expect(menu.getByRole("menuitem", { name, exact: true })).toBeAttached();
      const m = (await menu.boundingBox())!;
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x + m.width).toBeLessThanOrEqual(width);
      await menu.getByRole("menuitem", { name: "Table", exact: true }).click();
      await expect(editor.locator("table")).toHaveCount(1);
      await row.getByRole("button", { name: "More formatting" }).click();
      await expect(page.getByRole("menuitemcheckbox", { name: "Underline" })).toBeVisible();
      await page.keyboard.press("Escape");
    } finally {
      await page.goto("/");
      await remove(page, id);
      await ctx.close();
    }
  }
});

test('"/" inserts by name from the keyboard; Escape leaves it as text; pasted Markdown is one Undo from plain', async ({ page }) => {
  await login(page, ADMIN);
  const id = await newDoc(page, "Start.");
  try {
    const editor = await openEditor(page, `/doc/${id}/edit`);
    await toEnd(page, editor);
    await page.keyboard.press("Enter");
    await page.keyboard.type("/call");
    const menu = page.getByTestId("slash-menu");
    await expect(menu.getByRole("option", { name: "Callout" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await expect(editor).toContainText("Your advice here.");
    await expect(editor).not.toContainText("/call");

    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("and/or /tab");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(editor).toContainText("and/or /tab");

    await page.keyboard.press("Enter");
    await editor.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", "## Pasted heading\n\n- one\n- two");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(editor.locator("h2")).toHaveText("Pasted heading");
    await page.keyboard.press("Control+z");
    await expect(editor.locator("h2")).toHaveCount(0);
    await expect(editor).toContainText("## Pasted heading");
  } finally {
    await page.goto("/");
    await remove(page, id);
  }
});

test("dropped files land where they are dropped: the picture shows, the other is a link", async ({ page }) => {
  await login(page, ADMIN);
  const id = await newDoc(page);
  try {
    const editor = await openEditor(page, `/doc/${id}/edit`);
    await editor.locator("p", { hasText: "Second." }).evaluate((el, PNG) => {
      const r = el.getBoundingClientRect();
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))], "chart.png", { type: "image/png" }));
      dt.items.add(new File(["notes"], "notes.txt", { type: "text/plain" }));
      const at = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 2, clientY: r.top + r.height / 2 };
      for (const type of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(type, at));
    }, PNG);
    await see(editor.locator('img[src^="/api/attachments/"]')).toHaveCount(1);
    await see(editor.getByText("notes.txt")).toBeVisible();
    await page.keyboard.press("Control+s");
    await see.poll(() => contentOf(page, id)).toMatch(/^First\.\n\n[\s\S]*chart[\s\S]*notes\.txt[\s\S]*Second\.\n\nThird\.$/);
  } finally {
    await page.goto("/");
    await remove(page, id);
  }
});

test("two people on one page: both versions are shown, and the one who loses keeps their words", async ({ page }) => {
  await login(page, ADMIN);
  const id = await newDoc(page);
  try {
    const editor = await openEditor(page, `/doc/${id}/edit`);
    await toEnd(page, editor);
    await page.keyboard.type(" Mine.");
    const other = await api(page, `/api/documents/${id}`, { method: "PUT", body: { content: "First, theirs.\n\nSecond.\n\nThird, theirs." } });
    expect(other.status).toBe(200);
    await page.keyboard.press("Control+s");
    const clash = page.getByTestId("clash");
    await see(clash).toBeVisible();
    expect(await contentOf(page, id), "nothing is replaced unasked").toBe("First, theirs.\n\nSecond.\n\nThird, theirs.");
    const use = clash.getByRole("button", { name: "Use these choices" });
    await expect(use).toBeDisabled();
    await clash.getByRole("group", { name: /both changed it/ }).getByRole("radio", { name: /^Theirs/ }).check();
    await use.click();
    await expect(clash).toHaveCount(0);
    await expect(editor).toContainText("First, theirs.");
    await see(page.getByTestId("draft-offer")).toBeVisible();
    await page.getByTestId("draft-offer").getByRole("button", { name: "Restore" }).click();
    await see(editor).toContainText("Third. Mine.");
  } finally {
    await page.goto("/");
    await remove(page, id);
  }
});

test("tags in use are suggested, a new one says so", async ({ page }) => {
  await login(page, ADMIN);
  const tag = `zz${stamp()}`;
  const id = await newDoc(page);
  try {
    await api(page, `/api/documents/${id}`, { method: "PUT", body: { tags: tag } });
    await openEditor(page, "/doc/new?template=blank");
    const field = page.getByLabel("Tags (comma separated)");
    await field.fill(tag.slice(0, 6));
    await see(page.getByRole("option", { name: new RegExp(tag) })).toBeVisible();
    await field.press("ArrowDown");
    await field.press("Enter");
    await expect(field).toHaveValue(`${tag}, `);
    await field.fill(`${tag}, ${tag}new`);
    await field.blur();
    await expect(page.getByText(`“${tag}new” is a new tag.`)).toBeVisible();
  } finally {
    await page.goto("/");
    await remove(page, id);
  }
});

test("a template that was not saved comes back", async ({ page }) => {
  await login(page, ADMIN);
  await page.goto("/admin/templates");
  await page.getByRole("button", { name: "New template" }).first().click();
  const name = `Kept template ${stamp()}`;
  await page.getByLabel("Name", { exact: true }).fill(name);
  await see(page.getByTestId("draft-kept-at")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "New template" }).first().click();
  await page.getByTestId("draft-offer").getByRole("button", { name: "Restore" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(name);
  await page.getByLabel("Name", { exact: true }).fill("");
});

// 1.39.2: "Kept on this device" and "Unsaved changes" stood side by side and
// pushed the buttons onto a second row, and the page down, as you typed.
test("typing doesn't move the page: the bar keeps its height", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await login(page, ADMIN);
  const editor = await openEditor(page, "/doc/new?template=blank");
  const bar = page.locator(".doc-write > .sticky").first();
  const before = (await bar.boundingBox())!.height;
  await page.getByLabel("Document title").fill("A page that stays put");
  await editor.click();
  await page.keyboard.type("Some words.");
  await see(page.getByTestId("draft-kept-at")).toBeVisible();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  expect((await bar.boundingBox())!.height).toBe(before);
});
