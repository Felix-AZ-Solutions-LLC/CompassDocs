import { test, expect, type Locator, type Page } from "@playwright/test";
import { ADMIN, api, layout, login, withPerson } from "./helpers";

// "Back brings you where you were" (1.29.0, STYLEGUIDE §Lists keep their place) in a real browser:
//   filters     what is typed reaches the address after a pause without losing the box; a link away and Back keeps
//               it; the default leaves the address plain; filters never add a step to Back
//   a space     its layout and sort are in the address, and a shared link shows them over the browser's usual one
//   old links   a value nobody knows shows the page's default
//   scroll      Back and a reload return to the same place in the app's scrolling pane, a link to a new page starts
//               at its top, and a #heading is where it was
//   audit log   filtered by the server, from the address
//   desk        (licensed) the calendar's day, the queue's scroll; skipped on a community build (402)

const see = expect.configure({ timeout: 45_000 });
const stamp = Date.now().toString(36);
const main = (page: Page) => page.locator("#main");
const top = (pane: Locator) => pane.evaluate((el) => Math.round(el.scrollTop));
const query = (page: Page) => new URL(page.url()).searchParams;

/** Follow one of the app's own links, by the router: the page isn't loaded again. */
async function follow(page: Page, link: Locator) {
  await page.evaluate(() => void ((window as unknown as { stayed: boolean }).stayed = true));
  await link.click();
}
const stayed = (page: Page) => page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed === true);

async function newSpace(page: Page): Promise<{ id: number; slug: string }> {
  const made = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `Back ${stamp}${Math.random().toString(36).slice(2, 5)}`, description: "" } });
  expect([200, 201], JSON.stringify(made.body)).toContain(made.status);
  return made.body.space ?? made.body;
}

async function newDoc(page: Page, space: number, title: string, content: string): Promise<number> {
  const made = await api(page, "/api/documents", { method: "POST", body: { space_id: space, title, type: "article", status: "published", content } });
  expect([200, 201], JSON.stringify(made.body)).toContain(made.status);
  return made.body.doc.id as number;
}

const LONG = Array.from({ length: 30 }, (_, i) => `## Part ${i + 1}\n\n${"A line of this part of the document. ".repeat(12)}`).join("\n\n");

test("a filter survives Back and a reload, and never adds a step", async ({ page }) => {
  await login(page, ADMIN);
  await page.goto("/account");
  await page.goto("/admin/users");
  const box = page.getByLabel("Filter users");
  await see(box).toBeVisible();
  await box.pressSequentially(ADMIN.username, { delay: 20 });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(ADMIN.username);
  await expect.poll(() => query(page).get("q")).toBe(ADMIN.username);

  await page.reload();
  await see(box).toHaveValue(ADMIN.username);

  await follow(page, page.locator("a[href='/admin/audit']:visible").first());
  await page.waitForURL("**/admin/audit");
  await page.goBack();
  await page.waitForURL(/\/admin\/users\?q=/);
  await see(box).toHaveValue(ADMIN.username);
  expect(await stayed(page)).toBe(true);

  await box.fill("");
  await expect.poll(() => new URL(page.url()).search).toBe("");
  // Everything typed replaced one entry: one Back leaves the list.
  await page.goBack();
  await page.waitForURL("**/account");
});

test("a space's layout and sort are in the address, for Back and for a shared link", async ({ page, browser }) => {
  await login(page, ADMIN);
  const space = await newSpace(page);
  for (const t of ["Banana", "Apple", "Cherry"]) await newDoc(page, space.id, `${t} ${stamp}`, "One line.");
  const titles = (p: Page) => p.locator("#main tbody tr").allInnerTexts().then((rows) => rows.map((r) => /(Apple|Banana|Cherry)/.exec(r)?.[1]).filter(Boolean));

  await page.goto(`/spaces/${space.slug}`);
  await layout(page, "Table");
  await page.locator("#main thead").getByRole("button", { name: "Title" }).click();
  await expect.poll(() => new URL(page.url()).search).toBe("?view=table&sort=title");
  expect(await titles(page)).toEqual(["Apple", "Banana", "Cherry"]);

  await follow(page, page.locator("#main tbody a", { hasText: "Banana" }).first());
  await page.waitForURL(/\/doc\//);
  await page.goBack();
  await expect.poll(() => titles(page), { timeout: 30_000 }).toEqual(["Apple", "Banana", "Cherry"]);
  expect(new URL(page.url()).search).toBe("?view=table&sort=title");

  // Someone else's browser, who has chosen no layout here.
  const other = await (await browser.newContext()).newPage();
  await login(other, ADMIN);
  await other.goto(page.url());
  await expect.poll(() => titles(other), { timeout: 30_000 }).toEqual(["Apple", "Banana", "Cherry"]);
  await other.goto(`/spaces/${space.slug}?view=sideways&sort=colour`);
  await see(other.getByRole("button", { name: "View: Front page" })).toBeVisible();
  await other.context().close();
});

test("Back and a reload return to the same place on the page; a new page starts at its top", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await login(page, ADMIN);
  const space = await newSpace(page);
  const second = await newDoc(page, space.id, `Second ${stamp}`, LONG);
  const first = await newDoc(page, space.id, `First ${stamp}`, `${LONG}\n\n[On to the second](/doc/${second})\n\n${LONG}`);

  await page.goto(`/doc/${first}`);
  const link = page.locator("#main").getByRole("link", { name: "On to the second" });
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const was = await top(main(page));
  expect(was).toBeGreaterThan(500);

  // It opens beside (1.37.0); the page itself is one more click.
  await link.click();
  await follow(page, page.getByRole("link", { name: "Open in full" }));
  await see(page.locator("h1", { hasText: `Second ${stamp}` })).toBeVisible();
  await expect.poll(() => top(main(page))).toBeLessThan(100);

  await page.goBack();
  await see(page.locator("h1", { hasText: `First ${stamp}` })).toBeAttached();
  await expect.poll(async () => Math.abs((await top(main(page))) - was), { timeout: 15_000 }).toBeLessThan(60);
  // With the second still beside it, as it was left.
  await see(page.locator("[data-beside]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-beside]")).toHaveCount(0);

  // The person's own scroll is never fought.
  await main(page).hover();
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(600);
  const now = await top(main(page));
  expect(now).toBeLessThan(was - 200);

  await page.reload();
  await see(page.locator("h1", { hasText: `First ${stamp}` })).toBeAttached();
  await expect.poll(async () => Math.abs((await top(main(page))) - now), { timeout: 15_000 }).toBeLessThan(60);

  // A #heading: its own place, and Back from it returns to the one before.
  const id = await page.locator("#main h2[id]").nth(8).getAttribute("id");
  const before = await top(main(page));
  await page.evaluate((id) => void (window.location.hash = id!), id);
  await expect.poll(() => page.locator(`#main h2[id="${id}"]`).evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBeLessThan(250);
  await page.goBack();
  await expect.poll(async () => Math.abs((await top(main(page))) - before), { timeout: 15_000 }).toBeLessThan(60);
});

test("the audit log is filtered from its address, and an old page number shows the first", async ({ page }) => {
  await login(page, ADMIN);
  await page.goto("/admin/audit");
  const category = page.locator("#main select");
  await see(category).toBeVisible();
  const wanted = await category.locator("option").nth(1).getAttribute("value");
  await category.selectOption(wanted!);
  await expect.poll(() => query(page).get("category")).toBe(wanted);
  await page.reload();
  await see(category).toHaveValue(wanted!);

  await page.goto("/admin/audit?category=no-such-thing&page=9999");
  await see(page.locator("#main")).toBeVisible();
  await page.goto("/admin/audit?page=9999");
  await see(page.getByRole("navigation", { name: "Pages" }).first()).toContainText("Showing 1–");
});

test("the Directory opens a shared view and search", async ({ page }) => {
  await login(page, ADMIN);
  await withPerson(page, async () => {
    await page.goto("/directory?view=list&q=zzz-nobody");
    await see(page.getByRole("radio", { name: "Table", exact: true })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByLabel("Search people")).toHaveValue("zzz-nobody");
    await page.goto("/directory?view=upside-down");
    await see(page.getByLabel("Search people")).toHaveValue("");
  });
});

test.describe("the desk (licensed)", () => {
  test("the calendar's day and the queue's place survive Back", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 480 });
    await login(page, ADMIN);
    const licensed = await api(page, "/api/helpdesk/me/notification-prefs");
    test.skip(licensed.status === 402 || licensed.status === 403, "no helpdesk on this build");

    await page.goto("/desk/calendar?view=day&date=2027-03-09");
    await page.goto("/desk/settings");
    await page.goBack();
    await page.waitForURL(/date=2027-03-09/);
    expect(query(page).get("view")).toBe("day");

    // Enough tickets to scroll the queue, on any database.
    const team = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `Back ${stamp}`, icon: "monitor", members: [] } });
    expect(team.status, JSON.stringify(team.body)).toBe(201);
    for (let i = 0; i < 8; i++) {
      const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `Queue ${i} ${stamp}`, body: "Raised at the desk.", team_id: team.body.team.id } });
      expect(t.status, JSON.stringify(t.body)).toBe(201);
    }
    await page.goto("/desk?view=open");
    const row = page.locator("section[aria-labelledby=queue-title] li[data-number]");
    await see(row.first()).toBeVisible();
    const list = page.locator("section[aria-labelledby=queue-title]").locator("xpath=descendant-or-self::*[contains(@class,'overflow-y-auto')]").first();
    const room = await list.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(room).toBeGreaterThan(200);
    await list.evaluate((el) => el.scrollTo(0, 180));
    await page.waitForTimeout(300);
    await page.reload();
    await see(row.first()).toBeVisible();
    await expect.poll(async () => Math.abs((await top(list)) - 180), { timeout: 15_000 }).toBeLessThan(40);
  });
});
