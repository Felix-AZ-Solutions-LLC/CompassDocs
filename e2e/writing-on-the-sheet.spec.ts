import { test, expect, type Page } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

// Writing on the sheet, covers, facts boxes and page breaks (1.38.0, STYLEGUIDE §A document being read):
//   the sheet   what is written stands where it will be read: same edge, same width, same size
//   a break     "/" puts one in, its name is a heading of the next sheet, in Contents and with a link of its own
//   a cover     one switch; the title, summary and quiet line once, the first sentence still in sight
//   the facts   a policy's box says what is kept and nothing else
//   training    a quiz comes through the rich editor to the letter

const see = expect.configure({ timeout: 45_000 });
const LINE = "A line that is long enough to fill the width of the text on any sheet there is, and then some more of it to be sure. ";

test.describe("writing on the sheet", () => {
  let space = 0;
  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    const made = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `Sheet ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, description: "" } });
    space = (made.body.space ?? made.body).id;
  });
  test.afterEach(async ({ page }) => {
    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "normal" } });
    await api(page, `/api/admin/spaces/${space}`, { method: "DELETE" });
  });
  const doc = async (page: Page, body: Record<string, unknown>, facts?: Record<string, unknown>) => {
    const r = await api(page, "/api/documents", { method: "POST", body: { space_id: space, type: "knowledge", status: "published", ...body } });
    expect([200, 201], JSON.stringify(r.body)).toContain(r.status);
    const id = r.body.doc.id as number;
    if (facts) expect((await api(page, `/api/documents/${id}`, { method: "PUT", body: facts })).status).toBe(200);
    return id;
  };
  /** The editor takes a click's place a moment after the click. */
  const caretAfter = async (page: Page, words: string) => {
    await page.locator(".tiptap p", { hasText: words }).click();
    await page.waitForTimeout(150);
    await page.keyboard.press("End");
  };
  const content = async (page: Page, id: number) => (await api(page, `/api/documents/${id}`)).body.doc.content as string;
  const open = async (page: Page, id: number) => {
    await page.goto(`/doc/${id}/edit`);
    await see(page.locator(".tiptap")).toBeVisible();
    await page.waitForTimeout(500);
  };

  test("the same edge, width and size as the page, at every width", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    const id = await doc(page, {
      title: "As it is read",
      type: "policy",
      cover: true,
      summary: "What it is about.",
      content: `${LINE.repeat(2)}\n\n## A heading\n\n- one\n- two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n::page-break[Next]\n\n${LINE.repeat(2)}\n`,
    }, { applies_to: "Everyone" });
    const look = () =>
      page.evaluate(() => {
        const at = (el: Element) => {
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), size: getComputedStyle(el).fontSize };
        };
        const one = (s: string) => at([...document.querySelectorAll(s)][0]);
        const words = [...document.querySelectorAll(".doc-prose > p")].filter((p) => p.textContent!.startsWith("A line"));
        return {
          sheet: one(".doc-sheet").w,
          title: one(".doc-cover :is(h1, textarea)"),
          facts: one(".doc-facts"),
          first: at(words[0]),
          last: at(words[1]),
          heading: one(".doc-prose > h2"),
          list: one(".doc-prose > ul"),
          table: one(".doc-prose table"),
        };
      });
    for (const width of ["normal", "wide", "full"]) {
      await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: width } });
      await page.goto(`/doc/${id}`);
      await see(page.locator(".doc-facts")).toBeVisible();
      const read = await look();
      for (const [name, el] of Object.entries({ title: read.title, facts: read.facts, last: read.last })) expect(el.x, `${width}: ${name} on the text's edge`).toBe(read.first.x);
      await open(page, id);
      const write = await look();
      const shift = write.first.x - read.first.x;
      expect(write.sheet, width).toBe(read.sheet);
      for (const k of ["title", "facts", "first", "last", "heading", "list", "table"] as const) {
        expect({ k, x: write[k].x - shift, w: write[k].w, size: write[k].size }, width).toEqual({ k, x: read[k].x, w: read[k].w, size: read[k].size });
        expect(Math.abs(write[k].h - read[k].h), `${width}: ${k} is as tall`).toBeLessThanOrEqual(2);
      }
    }
  });

  test("a page break from the keyboard: put in, named, read, linked to, taken out", async ({ page }) => {
    const id = await doc(page, { title: "In two parts", content: `## Before\n\n${LINE}\n\nThe end of it.` });
    await open(page, id);
    await caretAfter(page, "The end of it.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/page br");
    await expect(page.getByRole("option", { name: /^Page break/ })).toBeVisible();
    await page.keyboard.press("Enter");
    const name = page.getByLabel("Name of the new section");
    await expect(name).toBeFocused();
    await page.keyboard.type("After the break");
    await page.keyboard.press("Enter");
    await page.keyboard.type("What comes next.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await see(page).toHaveURL(new RegExp(`/doc/${id}$`));
    expect(await content(page, id)).toContain("The end of it.\n\n::page-break[After the break]\n\nWhat comes next.");

    const sheets = page.locator("#main article.doc-read");
    await see(sheets).toHaveCount(2);
    await expect(sheets.nth(1).getByRole("heading", { level: 2, name: "After the break" })).toBeVisible();
    await expect(sheets.nth(1)).toContainText("What comes next.");
    await page.getByRole("button", { name: "Contents" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "After the break" }).click();
    await expect(page).toHaveURL(/#after-the-break$/);
    await page.goto("about:blank");
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.goto(`/doc/${id}#after-the-break`);
    await see(sheets.nth(1).getByRole("heading", { name: "After the break" })).toBeInViewport();

    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, id);
    await page.getByLabel("Name of the new section").focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Backspace");
    await expect(page.locator("[data-page-break]")).toHaveCount(0);
    await page.getByRole("button", { name: "Save changes" }).click();
    await see(page).toHaveURL(new RegExp(`/doc/${id}$`));
    expect(await content(page, id)).not.toContain("page-break");
    await see(sheets).toHaveCount(1);
  });

  test("a cover: one switch, nothing said twice, and short", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const id = await doc(page, { title: "With a cover", summary: "Why it is here, in a line.", content: `The first sentence. ${LINE}` });
    await page.goto(`/doc/${id}`);
    await see(page.locator(".doc-sheet")).toBeVisible();
    await expect(page.locator(".doc-cover")).toHaveCount(0);
    await open(page, id);
    await page.getByRole("switch", { name: "Cover" }).click();
    await expect(page.locator(".doc-cover").getByLabel("Summary, on the cover")).toHaveValue("Why it is here, in a line.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await see(page).toHaveURL(new RegExp(`/doc/${id}$`));
    const cover = page.locator(".doc-cover");
    await see(cover).toBeVisible();
    await expect(cover.getByRole("heading", { level: 1, name: "With a cover" })).toBeVisible();
    await expect(cover).toContainText("Why it is here, in a line.");
    await expect(page.locator("#main").getByText("Why it is here, in a line.")).toHaveCount(1);
    await expect(page.locator("#main").getByText(/^Updated /)).toHaveCount(1);
    await expect(page.getByText("The first sentence.")).toBeInViewport();
  });

  test("a policy's facts box says what is kept, on its page and beside another", async ({ page }) => {
    const id = await doc(page, { title: "Remote work", type: "policy", content: "The rule.\n\n::page-break[The small print]\n\nMore." }, { applies_to: "All staff", summary_points: ["Ask **first**."] });
    const bare = await doc(page, { title: "Bare", type: "policy", content: `[To the policy](/doc/${id})` });
    await page.goto(`/doc/${id}`);
    const box = page.locator("#main .doc-facts");
    await see(box).toBeVisible();
    await expect(box.locator("dt")).toHaveText(["Applies to", "In short"]);
    await expect(box.locator("strong")).toHaveText("first");
    await page.goto(`/doc/${bare}`);
    await see(page.locator(".doc-sheet")).toBeVisible();
    await expect(page.locator("#main .doc-facts")).toHaveCount(0);
    await page.locator("#main article").getByRole("link", { name: "To the policy" }).click();
    const panel = page.locator("[data-beside]");
    await see(panel.locator(".doc-facts")).toContainText("All staff");
    await expect(panel.getByRole("heading", { name: "The small print" })).toBeVisible();
    await expect(panel).not.toContainText("page-break");
  });

  test("a quiz comes through the rich editor to the letter", async ({ page }) => {
    const quiz = ":::quiz\nWho do you call?\n\n- [ ] Nobody\n- [x] The service desk\n:::";
    const id = await doc(page, { title: "A lesson", content: `First words.\n\n${quiz}\n\nLast words.` });
    await open(page, id);
    await expect(page.locator("[data-training-block]")).toContainText("Markdown tab");
    await caretAfter(page, "First words.");
    await page.keyboard.type(" And more.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await see(page).toHaveURL(new RegExp(`/doc/${id}$`));
    const saved = await content(page, id);
    expect(saved).toContain("First words. And more.");
    expect(saved).toContain(quiz);
  });
});
