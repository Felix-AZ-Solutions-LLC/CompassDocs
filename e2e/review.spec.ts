import { test, expect, type Page } from "@playwright/test";
import { ADMIN, EDITOR, login, ensureUser, api } from "./helpers";

// 1.29.13: reviewing and keeping content healthy. The queue beside the change,
// a phone's page of its own, a reason that reaches the author, documents due
// for review checked with Undo, an answered suggestion, the inbox, Analytics
// and the folded notification settings.

const s = `${Date.now()}`;
const PHONE = { width: 375, height: 800 };

async function firstSpace(page: Page): Promise<number> {
  const spaces = await api(page, "/api/admin/spaces");
  return spaces.body?.spaces?.[0]?.id ?? spaces.body?.[0]?.id;
}
async function makeDoc(page: Page, title: string, content = "Meals up to $50 a day.") {
  const r = await api(page, "/api/documents", { method: "POST", body: { space_id: await firstSpace(page), title, type: "knowledge", status: "published", content, summary: "", tags: [] } });
  return (r.body?.doc?.id ?? r.body?.document?.id) as number;
}

test("send a change back with a reason: the author reads it, and the desktop and phone layouts work", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await login(admin, ADMIN);
  await ensureUser(admin, EDITOR, "editor", "E2E Editor");
  const editor = await (await browser.newContext()).newPage();
  await login(editor, EDITOR);
  const titles = [`E2E Meals ${s}`, `E2E Hotels ${s}`];
  const ids: number[] = [];
  try {
    for (const t of titles) {
      const id = await makeDoc(admin, t);
      ids.push(id);
      const edit = await api(editor, `/api/documents/${id}`, { method: "PUT", body: { title: t, content: "Meals up to $75 a day.\n\nReceipts needed over $25.", status: "published" } });
      expect(edit.body?.pending).toBe(true);
    }
    await admin.goto("/review");
    await admin.getByRole("link", { name: titles[0] }).click();
    const card = admin.getByRole("article", { name: titles[0] });
    await expect(card.getByText("Meals up to $75 a day.")).toBeVisible();
    await expect(card.getByRole("heading", { name: "2 changes" })).toBeVisible();
    await expect(admin).toHaveURL(/open=changes-\d+/);
    await card.getByRole("button", { name: "Send back" }).click();
    await expect(card.getByRole("alert")).toContainText("Say what needs to change");
    await expect(card.getByLabel("Note to E2E Editor")).toBeFocused();
    await card.getByLabel("Note to E2E Editor").fill("Finance has to agree first");
    await card.getByRole("button", { name: "Send back" }).click();
    await expect(card).toHaveCount(0);
    await expect(admin.getByRole("link", { name: titles[0] })).toHaveCount(0);

    await editor.goto("/notifications");
    const row = editor.getByRole("link", { name: new RegExp(`sent back "${titles[0]}"`) });
    await expect(row).toContainText("Finance has to agree first");
    await expect(row).toHaveAttribute("href", `/doc/${ids[0]}`);

    // On a phone the list is the page, and one opens as a page.
    await admin.setViewportSize(PHONE);
    await admin.goto("/review");
    const second = admin.getByRole("article", { name: titles[1] });
    await expect(admin.getByRole("article")).toHaveCount(0);
    await admin.getByRole("link", { name: titles[1] }).click();
    await expect(second).toBeVisible();
    await expect(admin.getByRole("link", { name: titles[1] })).toBeHidden();
    expect(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await admin.goBack();
    await expect(admin.getByRole("link", { name: titles[1] })).toBeVisible();
    await admin.getByRole("link", { name: titles[1] }).click();
    await second.getByRole("button", { name: "Approve" }).click();
    await expect(admin.locator('[role="status"]').getByText("Approved.", { exact: true })).toBeVisible();
    expect((await api(admin, `/api/documents/${ids[1]}`)).body?.doc?.content).toContain("$75");
  } finally {
    for (const id of ids) await api(admin, `/api/documents/${id}`, { method: "DELETE" });
    await admin.context().close();
    await editor.context().close();
  }
});

test("a change to the document while the reviewer reads is shown before anything is decided", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await login(admin, ADMIN);
  await ensureUser(admin, EDITOR, "editor", "E2E Editor");
  const editor = await (await browser.newContext()).newPage();
  await login(editor, EDITOR);
  const title = `E2E Moving target ${s}`;
  const id = await makeDoc(admin, title);
  try {
    await api(editor, `/api/documents/${id}`, { method: "PUT", body: { title, content: "Meals up to $75 a day.", status: "published" } });
    await admin.goto("/review");
    await admin.getByRole("link", { name: title }).click();
    const card = admin.getByRole("article", { name: title });
    await expect(card.getByRole("button", { name: "Approve" })).toBeVisible();
    await api(admin, `/api/documents/${id}`, { method: "PUT", body: { title, content: "Meals up to $60 a day.", status: "published" } });
    await card.getByRole("button", { name: "Approve" }).click();
    await expect(card.getByText(/The document changed while you were reading/)).toBeVisible();
    await expect(card.getByText("Meals up to $60 a day.")).toBeVisible();
    expect((await api(admin, `/api/documents/${id}`)).body?.doc?.content).toBe("Meals up to $60 a day.");
    await card.getByRole("button", { name: "Approve" }).click();
    await expect(card).toHaveCount(0);
    expect((await api(admin, `/api/documents/${id}`)).body?.doc?.content).toBe("Meals up to $75 a day.");
  } finally {
    await api(admin, `/api/documents/${id}`, { method: "DELETE" });
    await admin.context().close();
    await editor.context().close();
  }
});

test("a suggestion is answered, and whoever sent it hears back", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await login(admin, ADMIN);
  await ensureUser(admin, EDITOR, "editor", "E2E Editor");
  const editor = await (await browser.newContext()).newPage();
  await login(editor, EDITOR);
  const title = `E2E Runbook ${s}`;
  const id = await makeDoc(admin, title);
  try {
    expect((await api(editor, "/api/suggestions", { method: "POST", body: { document_id: id, body: "The phone number is wrong." } })).status).toBeLessThan(300);
    await admin.goto("/review?show=suggestions");
    await admin.getByRole("link", { name: title }).click();
    const card = admin.getByRole("article", { name: title });
    await expect(card.getByText("The phone number is wrong.")).toBeVisible();
    await card.getByRole("button", { name: "Mark done" }).click();
    await expect(card).toHaveCount(0);
    await editor.goto("/notifications?show=unread");
    const row = editor.getByRole("link", { name: new RegExp(`answered your suggestion for "${title}"`) });
    await expect(row).toContainText("Thanks, done.");
    await editor.getByRole("button", { name: new RegExp(`^Mark as read: .*${title}`) }).click();
    await editor.getByRole("button", { name: new RegExp(`^Keep as unread: .*${title}`) }).click();
    await expect(editor.getByRole("button", { name: new RegExp(`^Mark as read: .*${title}`) })).toBeVisible();
    await expect(editor.locator("#main").getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/account/notifications");
  } finally {
    await api(admin, `/api/documents/${id}`, { method: "DELETE" });
    await admin.context().close();
    await editor.context().close();
  }
});

test("Analytics leads with what to fix; Write this opens a draft with the title", async ({ page }) => {
  await login(page, ADMIN);
  const word = `wifi guest ${s}`;
  await api(page, `/api/search?q=${encodeURIComponent(word)}`);
  await page.goto("/analytics?days=7");
  const main = page.locator("#main");
  await expect(main.getByRole("radio", { name: "1 year" })).toBeVisible();
  const fix = await main.getByRole("heading", { name: "Searches with no results" }).boundingBox();
  const chart = await main.getByRole("heading", { name: "Views over time" }).boundingBox();
  expect(fix!.y).toBeLessThan(chart!.y);
  const csv = await page.request.get("/api/analytics/csv?what=pages&days=7");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const write = main.getByRole("link", { name: /^Write this: / }).first();
  if (await write.count()) {
    await write.click();
    await page.waitForURL(/\/doc\/new\?title=/);
  }
});

test("notification settings are one line a section until opened", async ({ page }) => {
  await login(page, ADMIN);
  await page.goto("/account/notifications");
  const line = page.getByRole("button", { name: /^Documents and comments/ });
  await expect(line).toHaveAttribute("aria-expanded", "false");
  await expect(line).toContainText("ell");
  await expect(page.getByRole("checkbox", { name: "Mentions by email" })).toHaveCount(0);
  await line.click();
  await expect(page.locator('input[aria-label="Mentions by email"]:visible')).toHaveCount(1);
  await page.goto("/account/notifications#notify-documents");
  await expect(line).toHaveAttribute("aria-expanded", "true");
});
