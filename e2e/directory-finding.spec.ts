import { test, expect, type Page } from "@playwright/test";
import { ADMIN, EDITOR, api, ensureUser, login } from "./helpers";

// Finding people (1.29.12): the list and the person together, a search that forgives, several filters, copying, a
// correction from the profile to the editor and back, and favorites that follow the account.

const stamp = Date.now();
const jose = `José Findable${stamp}`;
const ann = `Ann Findable${stamp}`;
const cy = `Cy Findable${stamp}`;
let people: Record<string, number> = {};

const search = (page: Page) => page.getByRole("textbox", { name: "Search people" });
const pane = (page: Page, name: string) => page.getByRole("complementary", { name });
const view = (page: Page, name: string) => page.getByRole("radiogroup", { name: "Directory view" }).getByRole("radio", { name });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await login(page, ADMIN);
  await ensureUser(page, EDITOR, "editor", "E2E Editor");
  const add = async (key: string, body: object) => {
    people[key] = (await api(page, "/api/admin/directory/people", { method: "POST", body })).body.person.id;
  };
  await add("jose", { name: jose, title: "Clerk", department: `Tax ${stamp}`, office: `Chicago ${stamp}`, email: `jose${stamp}@e2e.test`, phone: "(602) 555-0142" });
  await add("ann", { name: ann, title: "Partner", department: `Tax ${stamp}`, office: `Phoenix ${stamp}`, email: `ann${stamp}@e2e.test`, phone: "602-555-0177" });
  await add("cy", { name: cy, title: "Clerk", department: `Audit ${stamp}`, office: `Chicago ${stamp}` });
  await page.context().close();
});
test.afterAll(async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await login(page, ADMIN);
  for (const id of Object.values(people)) await api(page, `/api/admin/directory/people/${id}`, { method: "DELETE" });
  await page.context().close();
});

test("search, open, and come back to the same place", async ({ page }) => {
  await login(page, ADMIN);
  await page.goto("/directory");
  await search(page).fill(`findable${stamp} jose`);
  await expect(page.getByRole("link", { name: new RegExp(jose) })).toHaveCount(1);
  await search(page).press("Enter");
  await expect(pane(page, jose).getByRole("heading", { name: jose })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`person=${people.jose}`));
  await expect(pane(page, jose).getByRole("button", { name: "Copy phone" })).toBeVisible();

  // To the full page, and back through its own link: the search and the person are as they were.
  await pane(page, jose).getByRole("link", { name: "Open the full page" }).click();
  await page.waitForURL(`**/directory/${people.jose}`);
  await page.locator("#main").getByRole("link", { name: "Directory", exact: true }).click();
  await expect(search(page)).toHaveValue(`findable${stamp} jose`);
  await expect(pane(page, jose)).toBeVisible();

  await search(page).fill("6025550177");
  await expect(page.getByRole("link", { name: new RegExp(ann) }).first()).toBeVisible();
});

test("Tax in Chicago: two filters, and the emails of who is left", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await login(page, ADMIN);
  await page.goto("/directory");
  await search(page).fill(`Findable${stamp}`);
  await page.getByRole("button", { name: /^Filter/ }).click();
  const menu = page.getByRole("dialog", { name: "Filter people" });
  await menu.getByRole("checkbox", { name: new RegExp(`Tax ${stamp}`) }).check();
  await menu.getByRole("checkbox", { name: new RegExp(`Chicago ${stamp}`) }).check();
  await page.keyboard.press("Escape");
  await expect(page.locator("a[data-person-link]")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("a[data-person-link]")).toHaveCount(1);
  await page.getByRole("button", { name: `Remove filter Department: Tax ${stamp}` }).click();
  await expect(page.locator("a[data-person-link]")).toHaveCount(2);
  await page.getByRole("button", { name: "Copy 1 email" }).click();
  if (browserName === "chromium") expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`jose${stamp}@e2e.test`);

  await page.getByRole("button", { name: /^Export/ }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /^This list as contacts/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.vcf$/);
  await view(page, "Table").click();
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(2);
});

test("a correction goes to the editor and the answer comes back", async ({ browser }) => {
  const editor = await (await browser.newContext()).newPage();
  await login(editor, EDITOR);
  await editor.goto(`/directory/${people.ann}`);
  await expect(editor.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "Suggest a correction" }).click();
  const form = editor.getByRole("dialog", { name: /What is wrong about Ann/ });
  await form.getByRole("combobox", { name: "What is wrong" }).selectOption("phone");
  await form.getByRole("textbox", { name: "It should say" }).fill("602-555-0178");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(editor.getByText(/You suggested a correction to Phone/)).toBeVisible();
  await expect(editor.getByRole("link", { name: "602-555-0177" })).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await login(admin, ADMIN);
  await admin.goto("/admin/directory");
  await admin.getByRole("button", { name: `Put it in: ${ann}: Phone` }).click();
  await expect(admin.getByText(/Phone is corrected/)).toBeVisible();
  await admin.goto(`/directory/${people.ann}`);
  await expect(admin.getByRole("link", { name: "602-555-0178" })).toBeVisible();
  await admin.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(admin.getByRole("heading", { name: `Edit ${ann}` })).toBeVisible();

  await editor.reload();
  await expect(editor.getByText(/You suggested a correction/)).toHaveCount(0);
  const bell = (await api(editor, "/api/notifications")).body;
  expect(JSON.stringify(bell)).toContain(`${ann}'s Phone is corrected`);
  await editor.context().close();
  await admin.context().close();
});

test("favorites: pins this browser had move to the account, can be renamed, and are there in another browser", async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  await login(first, ADMIN);
  await first.evaluate((id) => localStorage.setItem("compass_dir_mypins", JSON.stringify([id])), people.cy);
  await first.goto("/directory");
  await expect.poll(() => first.evaluate(() => localStorage.getItem("compass_dir_mypins"))).toBeNull();
  await first.goto(`/directory/${people.cy}`);
  await first.locator("#main").getByRole("button", { name: "Rename" }).click();
  await first.getByRole("textbox", { name: "Name in your favorites" }).fill(`Payroll ${stamp}`);
  await first.getByRole("button", { name: "Save", exact: true }).click();
  await expect(first.getByText(`In your favorites as Payroll ${stamp}`)).toBeVisible();

  const second = await (await browser.newContext()).newPage();
  await login(second, ADMIN);
  await second.goto("/directory");
  await expect(second.getByRole("region", { name: "Favorites" }).getByRole("link", { name: new RegExp(`Payroll ${stamp}`) })).toBeVisible();
  await search(second).fill(`payroll ${stamp}`);
  await expect(second.locator("a[data-person-link]")).toHaveCount(1);
  await api(second, `/api/favorites?kind=person&id=${people.cy}`, { method: "DELETE" });
  await first.context().close();
  await second.context().close();
});

test("on a phone the person opens over the list, and Back closes them", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await login(page, ADMIN);
  await page.goto("/directory");
  await search(page).fill(`Findable${stamp}`);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: new RegExp(ann) }).first().click();
  const over = page.getByRole("dialog", { name: ann });
  await expect(over.getByRole("heading", { name: ann })).toBeVisible();
  await expect(over.getByRole("link", { name: "Open the full page" })).toBeVisible();
  expect(await over.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await page.goBack();
  await expect(over).toHaveCount(0);
  await expect(search(page)).toHaveValue(`Findable${stamp}`);
});
