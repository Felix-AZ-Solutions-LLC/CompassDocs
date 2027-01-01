import { test, expect, type Page } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

// A linked document opens beside the one being read (1.37.0, STYLEGUIDE §A linked document opens beside):
//   a click     slides it in and leaves the page where it is; Close, Escape and Back end it, with the focus on the link
//   inside      a link in it goes on in the same panel, an arrow goes back, and Back still closes it in one
//   in full     goes to the page; a click with Ctrl never opens the panel
//   a phone     a sheet over the page

const see = expect.configure({ timeout: 45_000 });
const stamp = Date.now().toString(36);
const LONG = Array.from({ length: 12 }, (_, i) => `## Part ${i + 1}\n\n${"A line of this part. ".repeat(20)}`).join("\n\n");

test.describe("linked documents", () => {
  let space = 0;
  let first = 0;
  let second = 0;
  let third = 0;
  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    const made = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `Beside ${stamp}${Math.random().toString(36).slice(2, 5)}`, description: "" } });
    space = (made.body.space ?? made.body).id;
    const doc = async (title: string, content: string) => {
      const r = await api(page, "/api/documents", { method: "POST", body: { space_id: space, title: `${title} ${stamp}`, type: "knowledge", status: "published", content } });
      expect([200, 201], JSON.stringify(r.body)).toContain(r.status);
      return r.body.doc.id as number;
    };
    third = await doc("Third", "The last one.");
    second = await doc("Second", `${LONG}\n\n[On to the third](/doc/${third})`);
    first = await doc("First", `${LONG}\n\n[To part 9 of the second](/doc/${second}#part-9)\n\n[To the second](/doc/${second})`);
  });
  test.afterEach(async ({ page }) => {
    await api(page, `/api/admin/spaces/${space}`, { method: "DELETE" });
  });
  const beside = (page: Page) => page.locator("[data-beside]");
  const link = (page: Page, name: string) => page.locator("#main article").getByRole("link", { name });

  test("opens, goes on, and closes where it began", async ({ page }) => {
    await page.goto(`/doc/${first}`);
    const to = link(page, "To the second");
    await to.scrollIntoViewIfNeeded();
    const was = await page.locator("#main").evaluate((el) => el.scrollTop);
    const length = await page.evaluate(() => history.length);
    await to.click();
    const panel = beside(page);
    await see(panel.getByRole("heading", { name: `Second ${stamp}` })).toBeVisible();
    await expect(panel).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`/doc/${first}$`));
    // The page's own bar stays whole, left of the panel.
    await expect.poll(async () => {
      const [bar, over] = [await page.locator(".read-bar").boundingBox(), await panel.boundingBox()];
      return bar && over ? bar.x + bar.width <= over.x : "no bar";
    }).toBe(true);
    expect(Math.abs((await page.locator("#main").evaluate((el) => el.scrollTop)) - was)).toBeLessThan(5);

    await panel.getByRole("link", { name: "On to the third" }).click();
    await see(panel.getByRole("heading", { name: `Third ${stamp}` })).toBeVisible();
    await panel.getByRole("button", { name: "Back to the document before" }).click();
    await see(panel.getByRole("heading", { name: `Second ${stamp}` })).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(length + 1);

    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(to).toBeFocused();
    await to.press("Enter");
    await see(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(to).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`/doc/${first}$`));
  });

  test("at a heading, then in full; Ctrl and a click is the browser's", async ({ page, context }) => {
    await page.goto(`/doc/${first}`);
    await link(page, "To part 9").click();
    const heading = beside(page).getByRole("heading", { name: "Part 9", exact: true });
    await see(heading).toBeInViewport();
    await beside(page).getByRole("link", { name: "Open in full" }).click();
    await page.waitForURL(`**/doc/${second}#part-9`);
    await see(page.locator("h1", { hasText: `Second ${stamp}` })).toBeAttached();
    await expect(beside(page)).toHaveCount(0);
    await page.goto(`/doc/${first}`);
    const tab = context.waitForEvent("page");
    await link(page, "To the second").click({ modifiers: ["ControlOrMeta"] });
    await (await tab).close();
    await expect(beside(page)).toHaveCount(0);
  });

  test("two texts with the same headings keep apart: contents, found words and section links act on their own", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(`/doc/${first}#find=${encodeURIComponent("line of this")}`);
    const found = page.getByRole("group", { name: "Found in this document" });
    await see(found).toContainText(/^1 of \d+ matches/);
    await link(page, "To part 9").click();
    const panel = beside(page);
    await see(panel.getByRole("heading", { name: "Part 9", exact: true })).toBeInViewport();
    await expect(found).toHaveCount(1);
    await expect(panel.getByRole("group", { name: "Found in this document" })).toHaveCount(0);
    // The page's own controls stay beside the panel, not under it.
    const inPanel = () => panel.evaluate((el) => el.scrollTop);
    const was = await inPanel();
    await found.getByRole("button", { name: "Next match" }).click();
    await expect(found).toContainText(/^2 of /);

    const nine = panel.getByRole("heading", { name: "Part 9", exact: true });
    await nine.hover();
    await nine.getByRole("button", { name: "Copy link to this section" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/doc/${second}#part-9$`));
    expect(await page.evaluate(() => document.querySelectorAll('[id="part-9"]').length)).toBe(1);
    expect(await inPanel()).toBe(was);
    // A section of the page is a place of its own in Back, without the panel.
    await page.getByRole("button", { name: "Contents" }).click();
    await page.getByRole("navigation", { name: "Table of contents" }).getByRole("link", { name: "Part 3", exact: true }).click();
    await expect(page.locator("#main article").getByRole("heading", { name: "Part 3", exact: true })).toBeInViewport();
  });

  test("a sheet over the page on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`/doc/${first}`);
    await link(page, "To the second").click();
    const panel = beside(page);
    await see(panel.getByRole("heading", { name: `Second ${stamp}` })).toBeVisible();
    await expect(panel).toHaveAttribute("aria-modal", "true");
    await expect.poll(async () => (await panel.boundingBox())!.width).toBe(390);
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
  });
});
