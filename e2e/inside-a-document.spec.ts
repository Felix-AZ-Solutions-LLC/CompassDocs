// Inside a document (1.36.0): links that open the tab or accordion they lead
// into, a link to one section, a search that opens at the words, calm tables,
// pictures one after the other, what paper shows, the changed words of a
// comparison, and an attached PDF on the page.

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN, api, ensureUser, login } from "./helpers";

const see = expect.configure({ timeout: 30_000 });
const s = Date.now();
const VIEWER = { username: `inside_${s}`, password: "E2eViewer!12345" };
/** A word nothing else in the workspace has. */
const WORD = `quokka${s}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
const FILL = "Words that take some room on the page so that there is something to scroll past. ".repeat(12);
const LONG_TABLE = `| Name | Stock | Who |\n| --- | ---: | --- |\n${Array.from({ length: 40 }, (_, i) => `| Item ${i + 1} | ${(i * 37) % 41} | Tom |`).join("\n")}`;

const TEXT = `${FILL}

## Long list

${LONG_TABLE}

## Choose your kind

::::tabs
:::tab[Office staff]
### Office setup

Nothing special.
:::
:::tab[Teachers]
### Classroom setup

The **${WORD.slice(0, 4)}**${WORD.slice(4)} likes the projector.
:::
::::

:::details[From home]
### Shipping it

A second ${WORD} hides here.
:::

## The end

${FILL}

See [the shipping part](#shipping-it).

${FILL}
`;

test.describe.serial("inside a document", () => {
  let context: BrowserContext;
  let page: Page;
  let space: { id: number; slug: string };
  let doc = 0;
  const docs: number[] = [];

  async function newDoc(title: string, content: string, extra: Record<string, unknown> = {}): Promise<number> {
    const r = await api(page, "/api/documents", { method: "POST", body: { space_id: space.id, title, type: "knowledge", status: "published", summary: "", content, tags: [], ...extra } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    docs.push(r.body.doc.id);
    return r.body.doc.id;
  }
  async function attach(id: number, name: string, mimeType: string, buffer: Buffer): Promise<number> {
    const r = await context.request.post(`/api/documents/${id}/attachments`, { headers: { origin: new URL(page.url()).origin }, multipart: { file: { name, mimeType, buffer } } });
    expect(r.ok(), await r.text()).toBe(true);
    return (await r.json()).attachment.id;
  }
  const top = (p: Page, id: string) => p.locator(`#${id}`).evaluate((el) => (el.getClientRects().length ? el.getBoundingClientRect().top : -1));
  const inView = (p: Page, id: string) => expect.poll(() => top(p, id)).toBeGreaterThan(0).then(() => expect.poll(() => top(p, id)).toBeLessThan(260));

  test.beforeAll(async ({ browser }: { browser: Browser }) => {
    context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    page = await context.newPage();
    await login(page, ADMIN);
    await ensureUser(page, VIEWER, "viewer", "E2E Viewer");
    const r = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `Inside ${s}`, slug: `inside-${s}`, icon: "📖", description: "", visibility: "internal" } });
    const id = r.body?.space?.id ?? r.body?.id;
    expect(id, "space created").toBeTruthy();
    space = { id, slug: `inside-${s}` };
    doc = await newDoc(`Blocks ${s}`, TEXT);
  });
  test.afterAll(async () => {
    for (const id of docs) await api(page, `/api/documents/${id}`, { method: "DELETE" });
    await api(page, `/api/admin/spaces/${space.id}`, { method: "DELETE" });
    await context.close();
  });

  test("a link into a hidden tab or a closed accordion opens it and goes there", async () => {
    // From the contents list, from the text, and from the address.
    await page.goto(`/doc/${doc}`);
    await see(page.getByRole("heading", { name: "Office setup" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Classroom setup" })).toBeHidden();
    await page.getByRole("button", { name: "Contents", exact: true }).click();
    await page.getByRole("dialog", { name: "Contents" }).locator("a[href='#classroom-setup']").click();
    await expect(page.getByRole("heading", { name: "Classroom setup" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Office setup" })).toBeHidden();
    await inView(page, "classroom-setup");
    await page.getByRole("link", { name: "the shipping part" }).click();
    await inView(page, "shipping-it");

    await page.goto("/");
    await page.goto(`/doc/${doc}#shipping-it`);
    await see(page.getByRole("heading", { name: "Shipping it" })).toBeVisible();
    await inView(page, "shipping-it");
  });

  test("each heading copies the link to itself, by mouse and by keyboard, and is named by its words", async () => {
    await page.goto(`/doc/${doc}`);
    const heading = page.getByRole("heading", { name: "Choose your kind", exact: true });
    await see(heading).toBeVisible();
    await heading.hover();
    await heading.getByRole("button", { name: "Copy link to this section" }).click();
    await expect(page.getByText("Link copied").last()).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(new RegExp(`/doc/${doc}#choose-your-kind$`));
    await page.getByRole("heading", { name: "The end", exact: true }).getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/#the-end$/);
    await page.getByRole("button", { name: "Contents", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Contents" }).locator("a[href='#the-end']")).toHaveText("The end");
  });

  test("a result opens at the words, from the search page, a space and Ctrl K", async () => {
    // Found once the index has it.
    await see(async () => {
      await page.goto(`/search?q=${WORD}`);
      await expect(page.locator("#main").getByRole("link", { name: new RegExp(`Blocks ${s}`) })).toBeVisible({ timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
    const asked: string[] = [];
    page.on("request", (r) => void (r.url().includes(`/doc/${doc}`) && asked.push(r.url())));
    await page.locator("#main").getByRole("link", { name: new RegExp(`Blocks ${s}`) }).click();
    const bar = page.getByRole("group", { name: "Found in this document" });
    await see(bar).toContainText("1 of 2 matches");
    // In the second tab, in bold for half of the word.
    await expect(page.getByRole("heading", { name: "Classroom setup" })).toBeVisible();
    await bar.getByRole("button", { name: "Next match" }).click();
    await expect(bar).toContainText("2 of 2 matches");
    await expect(page.getByRole("heading", { name: "Shipping it" })).toBeVisible();
    await bar.getByRole("button", { name: "Previous match" }).click();
    await expect(bar).toContainText("1 of 2 matches");
    await bar.getByRole("button", { name: "Close" }).click();
    await expect(bar).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/doc/${doc}$`));
    expect(asked.filter((u) => u.split("#")[0].includes(WORD)), "the words stay out of what the server is asked").toEqual([]);

    await page.goto(`/spaces/${space.slug}?q=${WORD}`);
    await page.locator("#main").getByRole("link", { name: new RegExp(`Blocks ${s}`) }).click();
    await see(bar).toContainText("1 of 2 matches");

    // The same document again, from Ctrl K: only the part after the # changes.
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox").fill("projector");
    await see(page.getByRole("option", { name: new RegExp(`Blocks ${s}`) }).first()).toBeVisible();
    await page.getByRole("option", { name: new RegExp(`Blocks ${s}`) }).first().click();
    await see(bar).toContainText("1 match");
  });

  test("words that are not in the text open it at the top, without a control", async () => {
    await page.goto(`/doc/${doc}#find=zebra`);
    await see(page.getByRole("heading", { name: "Long list" })).toBeVisible();
    await see(page).toHaveURL(new RegExp(`/doc/${doc}$`));
    await expect(page.getByRole("group", { name: "Found in this document" })).toHaveCount(0);
  });

  test("a table sorts by keyboard in three steps, filters from ten rows, and its heading row stays in view", async () => {
    await page.goto(`/doc/${doc}`);
    const table = page.locator(".md-filter-table").first();
    const stock = table.getByRole("columnheader", { name: "Stock" });
    const first = table.locator("tbody tr").first().locator("td").first();
    await see(stock).toBeVisible();
    await stock.getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(stock).toHaveAttribute("aria-sort", "ascending");
    await expect(first).toHaveText("Item 1");
    await page.keyboard.press("Enter");
    await expect(stock).toHaveAttribute("aria-sort", "descending");
    await expect(first).toHaveText("Item 32");
    await page.keyboard.press("Enter");
    await expect(stock).not.toHaveAttribute("aria-sort", /./);
    await expect(first).toHaveText("Item 1");
    await table.getByRole("searchbox", { name: "Filter rows" }).fill("item 4");
    await expect(table.getByText("2 of 40 rows", { exact: true })).toBeVisible();
    await table.getByRole("searchbox").fill("");
    await table.getByText("Item 30", { exact: true }).scrollIntoViewIfNeeded();
    await page.locator("#main").evaluate((m) => m.scrollBy(0, 300));
    await expect.poll(async () => (await stock.boundingBox())!.y).toBeLessThan(200);
    expect((await stock.boundingBox())!.y).toBeGreaterThan(40);
    // Narrow: it scrolls sideways, and the row still stays.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.locator(".md-table-box").first().evaluate((b) => ((b.querySelector("table") as HTMLElement).style.minWidth = "700px"));
    await page.locator("#main").evaluate((m) => m.scrollBy(0, 40));
    await expect.poll(async () => (await table.getByRole("columnheader", { name: "Name" }).boundingBox())!.y).toBeGreaterThan(40);
    await expect.poll(async () => (await table.getByRole("columnheader", { name: "Name" }).boundingBox())!.y).toBeLessThan(200);
    await expect(table.locator(".md-table-box")).toHaveAttribute("data-fade", "end");
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  test("paper has every tab under its name, accordions open, and no controls", async () => {
    await page.goto(`/doc/${doc}`);
    await see(page.getByRole("heading", { name: "Office setup" })).toBeVisible();
    await page.emulateMedia({ media: "print" });
    try {
      await expect(page.getByRole("heading", { name: "Office setup" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Classroom setup" })).toBeVisible();
      expect(await page.locator(".md-tab").nth(1).evaluate((el) => getComputedStyle(el, "::before").content)).toBe('"Teachers"');
      await expect(page.getByRole("heading", { name: "Shipping it" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Teachers" })).toBeHidden();
      await expect(page.getByRole("searchbox", { name: "Filter rows" })).toBeHidden();
      await expect(page.getByRole("button", { name: "Copy link to this section" }).first()).toBeHidden();
    } finally {
      await page.emulateMedia({ media: null });
    }
    // Where a page can't style a closed accordion, it is opened for the printing and closed again.
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await expect(page.locator("details.md-details-box")).toHaveAttribute("open", "");
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await expect(page.locator("details.md-details-box")).not.toHaveAttribute("open", "");
  });

  test("pictures one after the other, by keyboard, focus back where it was", async () => {
    const id = await newDoc(`Pictures ${s}`, "x");
    const [a, b] = [await attach(id, "a.png", "image/png", PNG), await attach(id, "b.png", "image/png", PNG)];
    await api(page, `/api/documents/${id}`, { method: "PUT", body: { content: `![The dock](/api/attachments/${a})\n\n![The tag](/api/attachments/${b} "Under the lid")` } });
    await page.goto(`/doc/${id}`);
    const dock = page.getByRole("button", { name: "Enlarge picture: The dock" });
    await see(dock).toBeVisible();
    await dock.focus();
    await page.keyboard.press("Enter");
    const viewer = page.getByRole("dialog");
    await expect(viewer).toContainText("The dock · 1 of 2");
    await page.keyboard.press("ArrowRight");
    await expect(viewer).toContainText("Under the lid · 2 of 2");
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(dock).toBeFocused();
  });

  test("a comparison marks the words that changed", async () => {
    const id = await newDoc(`Compared ${s}`, "Claims over $50 need a receipt and a form.");
    await api(page, `/api/documents/${id}`, { method: "PUT", body: { content: "Claims over $75 need a receipt and a signed form." } });
    await page.goto(`/doc/${id}/history`);
    await see(page.locator("del.word-del")).toHaveText(["50"]);
    await expect(page.locator("ins.word-ins")).toHaveText(["75", "signed"]);
    await expect(page.locator("del.word-del")).toHaveCSS("text-decoration-line", "line-through");
  });

  test("a page about one PDF shows it; its editor decides otherwise; who can't read the page can't load it", async ({ browser }) => {
    const id = await newDoc(`Form ${s}`, "Print it, sign it, send it back.");
    const pdf = await attach(id, "leave-form.pdf", "application/pdf", PDF);
    const shown = page.getByRole("region", { name: "leave-form.pdf" });
    // The test browser has no PDF viewer of its own: with one, the page frames the file.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { get: () => true }));
    await page.route(`**/api/attachments/${pdf}?*preview=pdf*`, async (route) => {
      const r = await route.fetch();
      expect(r.status()).toBe(200);
      expect(r.headers()["content-type"]).toBe("application/pdf");
      expect(r.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
      await route.fulfill({ status: 200, contentType: "text/html", body: "<p>The PDF</p>" });
    });
    await page.goto(`/doc/${id}`);
    await see(shown).toBeVisible();
    await expect(shown.getByRole("link", { name: "Open leave-form.pdf in a new tab" })).toHaveAttribute("href", `/api/attachments/${pdf}?preview=1`);
    await expect(shown.frameLocator("iframe").getByText("The PDF")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(shown.locator("iframe")).toHaveCount(0);
    await expect(shown.getByRole("link", { name: "Open leave-form.pdf in a new tab" })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });

    const panel = page.getByRole("region", { name: "Attachments" });
    const choose = async (name: string) => {
      await panel.getByRole("button", { name: "More actions for leave-form.pdf" }).click();
      await page.getByRole("menuitem", { name }).click();
    };
    await choose("Don't show on the page");
    await expect(shown).toHaveCount(0);
    await choose("Show on the page");
    await see(shown).toBeVisible();

    // A draft in the same space: not for its readers, file included.
    const draft = await newDoc(`Draft form ${s}`, "Not yet.", { status: "draft" });
    const secret = await attach(draft, "secret.pdf", "application/pdf", PDF);
    const other = await browser.newContext();
    try {
      for (const p of [`/api/attachments/${secret}?preview=pdf`, `/api/attachments/${pdf}?preview=pdf`]) expect((await other.request.get(p)).status(), p).toBe(401);
      const reader = await other.newPage();
      await login(reader, VIEWER);
      await reader.goto(`/doc/${id}`);
      await see(reader.getByRole("region", { name: "leave-form.pdf" })).toBeVisible();
      await expect(reader.getByRole("menuitem", { name: "Don't show on the page" })).toHaveCount(0);
      expect((await api(reader, `/api/attachments/${pdf}`, { method: "PATCH", body: { on_page: false } })).status).toBe(403);
      expect((await other.request.get(`/api/attachments/${secret}?preview=pdf`)).status()).toBe(404);
      // Opened beside another document (1.37.0) it is named too, for who may read its page.
      expect((await api(reader, `/api/documents/${id}/beside`)).body.doc.pdfs).toEqual([{ id: pdf, filename: "leave-form.pdf" }]);
      expect((await api(reader, `/api/documents/${draft}/beside`)).status).toBe(404);
      await reader.goto(`/doc/${draft}`);
      await expect(reader.getByRole("region", { name: "secret.pdf" })).toHaveCount(0);
    } finally {
      await other.close();
    }
  });
});
