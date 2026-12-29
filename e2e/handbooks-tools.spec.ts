import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.29.9 on handbooks: documents are dragged from the library into their
// place (and rows, and by the grip's menu), a phone opens the library over
// the page, publishing tells the readers when asked to and only them, the
// reader finds words inside the handbook and lands on them, "Continue" goes
// back to where a person stopped, and a handbook is duplicated for next year.

const s = `${Date.now()}`;
const READER = { username: `e2e_hb_tools_${Date.now()}`, password: "E2eHbTools!12345" };
const title = (n: string) => `${n} ${s}`;
const LONG = "Filler so that the page scrolls.\n\n".repeat(40);

const made: { docs: number[]; handbooks: number[]; group?: number } = { docs: [], handbooks: [] };

async function policy(page: Page, name: string, content: string): Promise<number> {
  const r = await api(page, "/api/documents", { method: "POST", body: { space_id: 1, title: title(name), type: "policy", status: "published", content, tags: [] } });
  expect(r.status, `${name} created`).toBe(201);
  made.docs.push(r.body.doc.id);
  return r.body.doc.id;
}

async function handbook(page: Page, name: string, body: Record<string, unknown> = {}): Promise<{ id: number; section: number }> {
  const r = await api(page, "/api/handbooks", {
    method: "POST",
    body: { title: title(name), space_id: null, introduction: "", audience: "groups", group_ids: [made.group], confirm_whole: false, require_signature: false, ...body },
  });
  expect(r.status, `${name} created`).toBe(201);
  made.handbooks.push(r.body.handbook.id);
  return { id: r.body.handbook.id, section: r.body.handbook.sections[0].id };
}

const order = (page: Page) => page.locator("li[data-doc]").evaluateAll((els) => els.map((el) => el.getAttribute("data-title") ?? ""));

test.describe.serial("handbook tools", () => {
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ADMIN);
    const user = await api(page, "/api/admin/users", { method: "POST", body: { ...READER, role: "viewer", name: "E2E Handbook Tools" } });
    expect(user.status, "reader created").toBe(201);
    const group = await api(page, "/api/admin/groups", { method: "POST", body: { name: `E2E HB tools ${s}` } });
    made.group = group.body?.group?.id;
    expect(made.group, "group created").toBeTruthy();
    const member = await api(page, `/api/admin/groups/${made.group}`, { method: "PATCH", body: { addUserId: user.body.user.id } });
    expect(member.status, "reader in the group").toBe(200);
    await page.close();
  });

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ADMIN);
    for (const id of made.handbooks) await api(page, `/api/handbooks/${id}`, { method: "DELETE" });
    for (const id of made.docs) {
      await api(page, `/api/documents/${id}`, { method: "DELETE" });
      await api(page, `/api/trash/${id}`, { method: "DELETE" });
    }
    if (made.group) await api(page, `/api/admin/groups/${made.group}`, { method: "DELETE" });
    await page.close();
  });

  test("drag documents in, move them, add from a phone, publish and tell its readers", async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await ctx.newPage();
    const readerCtx = await browser.newContext();
    try {
      await login(page, ADMIN);
      const a = await policy(page, "Apples", "## Purpose\n\nApples.");
      await policy(page, "Bananas", "## Purpose\n\nBananas.");
      await policy(page, "Cherries", "## Purpose\n\nCherries.");
      const h = await handbook(page, "Fruit handbook 2026");
      await api(page, `/api/handbooks/${h.id}/contents`, { method: "PUT", body: { sections: [{ id: h.section, title: "Basics", doc_ids: [a] }, { title: "Later", doc_ids: [] }] } });

      await page.goto(`/handbooks/${h.id}/edit`);
      // Contents first: the details are one line that says what they are set to.
      const details = page.getByRole("button", { name: /^Details/ });
      await expect(details).toHaveAttribute("aria-expanded", "false");
      await expect(details).toContainText(`E2E HB tools ${s}`);
      await expect(page.getByLabel("Title")).toHaveCount(0);

      await page.getByRole("searchbox", { name: "Search documents" }).fill(s);
      const library = page.getByRole("list", { name: "Search results" });
      const apples = page.locator("li[data-doc]", { hasText: title("Apples") });
      // Above Apples.
      await library.getByRole("listitem").filter({ hasText: title("Bananas") }).dragTo(apples, { targetPosition: { x: 60, y: 4 } });
      await expect.poll(() => order(page)).toEqual([title("Bananas"), title("Apples")]);
      // By its grip, into the empty section.
      await page.getByRole("button", { name: `Move ${title("Bananas")}`, exact: true }).dragTo(page.getByRole("heading", { name: "2 · Later" }));
      await expect.poll(() => order(page)).toEqual([title("Apples"), title("Bananas")]);
      // The same from the menu, with the keyboard.
      await page.getByRole("button", { name: `Move ${title("Apples")}`, exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("menuitem", { name: "Move to section…" }).click();
      const move = page.getByRole("dialog", { name: `Move "${title("Apples")}" to a section` });
      await move.getByLabel("Section").selectOption({ label: "2 · Later" });
      await move.getByRole("button", { name: "Move" }).click();
      await expect.poll(() => order(page)).toEqual([title("Bananas"), title("Apples")]);
      await page.keyboard.press("Control+s");
      await expect(page.getByText("Handbook saved.")).toBeVisible();

      // A phone: Add here opens the library over the page.
      await page.setViewportSize({ width: 375, height: 800 });
      await page.reload();
      await page.getByRole("button", { name: "Add here, in Basics" }).click();
      const dialog = page.getByRole("dialog", { name: "Your documents" });
      await dialog.getByRole("searchbox", { name: "Search documents" }).fill(title("Cherries"));
      await dialog.getByRole("checkbox", { name: new RegExp(title("Cherries")) }).check();
      await dialog.getByRole("button", { name: "Add 1 to Basics" }).click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => order(page)).toEqual([title("Cherries"), title("Bananas"), title("Apples")]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "no sideways scroll at 375px").toBeLessThanOrEqual(0);

      // Publish: the changes are saved, the one reader is counted and told.
      await page.getByRole("button", { name: "Publish handbook" }).click();
      const publish = page.getByRole("dialog", { name: "Publish this handbook?" });
      await expect(publish.getByText("1 person besides you can open it from then on.")).toBeVisible();
      await expect(publish.getByRole("switch", { name: /^Tell that person/ })).toHaveAttribute("aria-checked", "true");
      await publish.getByRole("button", { name: "Publish", exact: true }).click();
      await expect(page.getByText("Handbook published. Telling 1 person.")).toBeVisible();

      const reader = await readerCtx.newPage();
      await login(reader, READER);
      await expect
        .poll(async () => JSON.stringify((await api(reader, "/api/notifications")).body).includes(`published the handbook \\"${title("Fruit handbook 2026")}`))
        .toBe(true);
    } finally {
      await readerCtx.close();
      await ctx.close();
    }
  });

  test("find words inside it, and continue where you stopped", async ({ browser }) => {
    test.setTimeout(90_000);
    const adminCtx = await browser.newContext();
    const readerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const admin = await adminCtx.newPage();
      await login(admin, ADMIN);
      const first = await policy(admin, "Leave", "## Vacation days\n\nEveryone gets 25 vacation days.");
      const second = await policy(admin, "Office", `## Desks\n\n${LONG}## Plants\n\nThe quokkaplant is watered on Mondays.\n\n${LONG}`);
      const h = await handbook(admin, "Office handbook", { introduction: "Welcome." });
      await api(admin, `/api/handbooks/${h.id}/contents`, { method: "PUT", body: { sections: [{ id: h.section, title: "Basics", doc_ids: [first, second] }] } });
      await api(admin, `/api/handbooks/${h.id}/publish`, { method: "POST", body: { publish: true } });

      const page = await readerCtx.newPage();
      await login(page, READER);
      await page.goto(`/handbooks/${h.id}`);
      await expect(page.getByRole("link", { name: /^Start reading/ })).toBeVisible();
      const nav = page.getByRole("navigation", { name: "Handbook contents" });
      const box = nav.getByRole("searchbox", { name: "Find in this handbook" });
      await box.fill("quokkaplant");
      const found = nav.getByRole("list", { name: "Found in this handbook" });
      const kept = page.waitForResponse((r) => r.url().endsWith(`/api/handbooks/${h.id}/place`));
      await found.getByRole("link", { name: /^Plants/ }).click();
      await page.waitForURL((u) => u.pathname === `/handbooks/${h.id}/${second}` && u.hash === "#plants");
      await expect(page.getByText("The quokkaplant is watered on Mondays.").last()).toBeInViewport();
      await expect(box).toHaveValue("quokkaplant");
      expect((await kept).status()).toBe(204);

      // Nothing in it asks for a confirmation, and the way back is offered all the same.
      await page.goto(`/handbooks/${h.id}`);
      const on = page.getByRole("link", { name: `Continue: ${title("Office")}` });
      await expect(on).toHaveAttribute("href", `/handbooks/${h.id}/${second}#plants`);
      await expect(page.getByRole("link", { name: "Start from the beginning" })).toBeVisible();
    } finally {
      await readerCtx.close();
      await adminCtx.close();
    }
  });

  test("a handbook that asks nobody says so, and is duplicated for next year", async ({ page }) => {
    await login(page, ADMIN);
    const doc = await policy(page, "Plums", "## Purpose\n\nPlums.");
    const h = await handbook(page, "Plum handbook");
    await api(page, `/api/handbooks/${h.id}/contents`, { method: "PUT", body: { sections: [{ id: h.section, title: "Basics", doc_ids: [doc] }] } });
    await page.goto("/handbooks");
    const row = page.getByRole("row", { name: new RegExp(title("Plum handbook")) });
    await expect(row).not.toContainText("0% confirmed");
    await row.getByRole("button", { name: `More actions for ${title("Plum handbook")}` }).click();
    await page.getByRole("menuitem", { name: "Duplicate…" }).click();
    const ask = page.getByRole("dialog", { name: `Duplicate "${title("Plum handbook")}"` });
    await expect(ask.getByLabel("Name of the copy")).toHaveValue(`Copy of ${title("Plum handbook")}`);
    await ask.getByRole("button", { name: "Duplicate" }).click();
    await expect(page).toHaveURL(new RegExp(`/handbooks/(?!${h.id}/)\\d+/edit$`));
    made.handbooks.push(Number(page.url().match(/handbooks\/(\d+)\//)![1]));
    await expect(page.getByRole("heading", { level: 1, name: `Copy of ${title("Plum handbook")}` })).toBeVisible();
    await expect.poll(() => order(page)).toEqual([title("Plums")]);
  });
});
