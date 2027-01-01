import { test, expect } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// The editor shares the reader's measure (1.9.0), and a document being read has
// its contents in the bar at the bottom (1.37.0), marking the heading you are
// reading, its actions in reach after scrolling, and the way on at its end.
// reading-width.spec covers the widths.

const LONG = `Body text long enough to reach the measure. ${"Lorem ipsum dolor sit amet consectetur adipiscing elit. ".repeat(12)}`;

const SECTIONS = `${LONG}

## First section

${LONG}

| Region | Owner | Q1 | Q2 | Q3 | Q4 | Target | Variance | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EMEA North | A. Rahman | 1,240 | 1,380 | 1,410 | 1,502 | 5,400 | +132 | On track | Renewal cycle shifted |

## Second section

${LONG}

${LONG}

### A subsection

${LONG}

## Third section

${LONG}

${LONG}

${LONG}

## Last section

${LONG}
`;

test("the editor caps running text at the measure and keeps tables wide; the caret still lands", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1760, height: 1000 } });
  const page = await ctx.newPage();
  await login(page, ADMIN);
  let docId: number | undefined;
  try {
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: { space_id: 1, title: `E2E editor measure ${Date.now()}`, type: "technical", status: "draft", content: SECTIONS, tags: [] },
    });
    expect(made.status).toBe(201);
    docId = made.body?.doc?.id;
    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "full" } });

    await page.goto(`/doc/${docId}/edit`);
    const editor = page.locator(".tiptap").first();
    await editor.waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(1500);
    const box = (await editor.boundingBox())!;
    const column = box.width;
    const para = editor.locator("> p").first();
    const paraBox = (await para.boundingBox())!;
    const table = editor.locator("> .tableWrapper, > table").first();
    const tableWidth = (await table.boundingBox())!.width;
    // The text has the measure it is read with; the sheet at Full (1.38.0: Aa's, the
    // one it is read on) is wider than that by a clear margin.
    expect(paraBox.width, "running text is capped inside the Full column").toBeLessThan(column - 60);
    expect(tableWidth, "the table keeps the column").toBeGreaterThan(paraBox.width + 40);

    // Clicking in the empty space to the right of a capped paragraph still
    // places the caret in that paragraph (at the end of its nearest line).
    const before = (await para.textContent()) ?? "";
    await page.mouse.click(box.x + column - 40, paraBox.y + 12);
    await page.keyboard.type(" CARET");
    await expect(para).toContainText("CARET");
    expect(((await para.textContent()) ?? "").length).toBe(before.length + " CARET".length);
  } finally {
    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "normal" } });
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
    await ctx.close();
  }
});

test("Contents opens from the bar at the bottom, marks the current heading, and lands deep links", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await login(page, ADMIN);
  let docId: number | undefined;
  try {
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: { space_id: 1, title: `E2E toc ${Date.now()}`, type: "knowledge", status: "published", content: SECTIONS, tags: [] },
    });
    expect(made.status).toBe(201);
    docId = made.body?.doc?.id;
    await page.goto(`/doc/${docId}`);
    const bar = page.getByRole("group", { name: "Reading", exact: true });
    const contents = bar.getByRole("button", { name: "Contents" });
    const toc = page.getByRole("navigation", { name: "Table of contents" });
    await expect(bar).toContainText("1 of 5");
    await expect(toc, "nothing beside the text").toHaveCount(0);

    await contents.click();
    await expect(toc.getByRole("link")).toHaveCount(5);
    const first = toc.getByRole("link", { name: "First section" });
    await expect(first).toHaveAttribute("aria-current", "location");
    await expect(first, "the keyboard starts where the reader is").toBeFocused();
    await page.keyboard.press("Escape");
    await expect(toc).toHaveCount(0);
    await expect(contents).toBeFocused();

    // A choice closes it, scrolls there and takes the keyboard along.
    await contents.click();
    await toc.getByRole("link", { name: "Second section" }).click();
    await expect(toc).toHaveCount(0);
    await expect(page.locator("#second-section")).toBeFocused();
    await expect(bar).toContainText("2 of 5");
    await expect(page).toHaveURL(/#second-section$/);

    // At the end: the last section, the line full, and the bar in a place of
    // its own under the sheet.
    await page.locator("#main").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(bar).toContainText("5 of 5");
    await expect.poll(() => page.locator("[data-reading-progress] > div").evaluate((el) => el.getBoundingClientRect().width / el.parentElement!.getBoundingClientRect().width)).toBeCloseTo(1, 2);
    const [sheet, at] = [(await page.locator(".doc-sheet").last().boundingBox())!, (await bar.boundingBox())!];
    expect(at.y, "the bar covers nothing at the end").toBeGreaterThanOrEqual(sheet.y + sheet.height);

    // The title and the actions are still there.
    const top = page.getByRole("region", { name: "Document bar" });
    await expect(top.getByRole("link", { name: "Edit", exact: true })).toBeVisible();

    // A deep link lands on the heading even though ids are assigned on the
    // client after the page has loaded.
    await page.goto(`/doc/${docId}#third-section`);
    await expect.poll(() => page.locator("#third-section").evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(200);
    expect(await page.locator("#third-section").evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(0);
    await expect(bar).toContainText("4 of 5");

    // On a phone what the bar opens is over it, inside the screen.
    await page.setViewportSize({ width: 375, height: 700 });
    for (const [button, dialog] of [["Contents", "Contents"], ["Text size and width", "Text size and width"]]) {
      await bar.getByRole("button", { name: button }).click();
      const box = (await page.getByRole("dialog", { name: dialog }).boundingBox())!;
      expect(box.x, dialog).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, dialog).toBeLessThanOrEqual(375);
      expect(box.y + box.height, dialog).toBeLessThanOrEqual((await bar.boundingBox())!.y);
      await page.keyboard.press("Escape");
    }

    await page.emulateMedia({ media: "print" });
    await expect(bar).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  } finally {
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
    await ctx.close();
  }
});

test("a document on its sheet: one quiet line, small headings, the way on, sub-pages where the tree isn't", async ({ page }) => {
  await login(page, ADMIN);
  const s = Date.now();
  const made: number[] = [];
  const nested = (await api(page, "/api/admin/settings")).body?.nested_pages_enabled ?? false;
  await api(page, "/api/admin/settings", { method: "PATCH", body: { nested_pages_enabled: true } });
  const doc = async (title: string, content: string, parent?: number) => {
    const r = await api(page, "/api/documents", { method: "POST", body: { space_id: 1, title: `${title} ${s}`, type: "knowledge", status: "published", content, tags: ["paper"], ...(parent && { parent_id: parent }) } });
    expect(r.status).toBe(201);
    made.push(r.body.doc.id);
    return r.body.doc.id as number;
  };
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    const parent = await doc("Zz sheet", "Words.\n\n#### Fourth\n\n##### Fifth\n\n###### Sixth\n\nWords.");
    const child = await doc("Zz sheet under", "One line.", parent);
    await page.goto(`/doc/${parent}`);

    const line = page.locator("[data-doc-byline]");
    await expect(line).toHaveText(/^Knowledge ·Updated .+ by .+ ·1 min read$/);
    await expect(line, "never reviewed is never said").not.toContainText("eviewed");
    await expect(page.locator("[data-doc-notices]"), "an ordinary page has no notice").toHaveCount(0);
    await expect(page.getByRole("group", { name: "Reading", exact: true }), "no headings to go through, no bar").toHaveCount(0);

    // Levels 4 to 6 are heavier than the text around them.
    const weight = (sel: string) => page.locator(`.doc-read ${sel}`).first().evaluate((el) => Number(getComputedStyle(el).fontWeight));
    const text = await weight("p");
    for (const h of ["h4", "h5", "h6"]) expect(await weight(h), h).toBeGreaterThan(text);

    // The child is in the side panel's tree, and in the page only where the tree isn't.
    const under = page.getByRole("region", { name: "Sub-pages" });
    await expect(page.locator("aside[data-app-sidebar][data-panel='spaces']")).toBeVisible();
    await expect(under).toBeHidden();
    await page.setViewportSize({ width: 375, height: 800 });
    await expect(under.getByRole("link", { name: `Zz sheet under ${s}` })).toBeVisible();
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.locator("#main").evaluate((el) => el.scrollWidth - el.clientWidth), `nothing goes sideways at ${width}`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.getByRole("navigation", { name: "Previous and next" }).getByRole("link", { name: /^Next/ }).click();
    await page.waitForURL(`**/doc/${child}`);
    await page.getByRole("navigation", { name: "Previous and next" }).getByRole("link", { name: /^Previous/ }).click();
    await page.waitForURL(`**/doc/${parent}`);

    // Once somebody has reviewed it, every reader sees when.
    await api(page, `/api/documents/${parent}/review`, { method: "PATCH", body: { interval_days: 90 } });
    expect((await api(page, `/api/documents/${parent}/review`, { method: "POST", body: {} })).status).toBe(200);
    await page.reload();
    await expect(line).toContainText(/Last reviewed .+\d{4}$/);
  } finally {
    for (const id of made.reverse()) await api(page, `/api/documents/${id}`, { method: "DELETE" });
    await api(page, "/api/admin/settings", { method: "PATCH", body: { nested_pages_enabled: nested } });
  }
});
