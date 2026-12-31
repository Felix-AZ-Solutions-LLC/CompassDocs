import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// An administrator names a Reader under "Who can edit" on a space; the Reader
// opens a document there, clicks Edit and edits it (1.34.0). The button
// showed, and clicking it dropped them on the Dashboard.

test("someone named under Who can edit clicks Edit, writes and saves; elsewhere the link takes them to the document", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, ADMIN);
  const stamp = randomUUID().slice(0, 8);
  const person = { username: `e2e_mayedit_${stamp}`, password: "E2eMayEdit!12345" };
  const spaceIds: number[] = [];
  let userId = 0;

  const space = async (which: string) => {
    const res = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `E2E ${which} ${stamp}`, slug: `e2e-${which}-${stamp}`, description: "", visibility: "internal" } });
    const id = res.body?.space?.id ?? res.body?.id;
    expect(id, `${which} space created`).toBeTruthy();
    spaceIds.push(id);
    const doc = await api(page, "/api/documents", {
      method: "POST",
      body: { space_id: id, title: `E2E ${which} page ${stamp}`, type: "knowledge", status: "published", content: "First words.", summary: "", tags: [] },
    });
    expect(doc.status).toBe(201);
    return { id, docId: doc.body.doc.id as number };
  };

  try {
    const mine = await space("theirs");
    const other = await space("other");
    const made = await api(page, "/api/admin/users", { method: "POST", body: { ...person, role: "viewer", name: "Mae Edits" } });
    expect(made.status).toBe(201);
    userId = made.body.user.id;

    // The way an administrator does it: Settings, Spaces, Edit, Who can edit.
    await page.goto(`/admin/spaces?edit=${mine.id}`);
    await page.getByRole("button", { name: "Only selected people or groups" }).click();
    await page.getByPlaceholder("Search people…").first().fill("Mae Edits");
    await page.getByRole("option", { name: /Mae Edits/ }).or(page.getByRole("button", { name: /Mae Edits/ })).first().click();
    const saved = page.waitForResponse((r) => r.url().endsWith(`/api/admin/spaces/${mine.id}`) && r.request().method() === "PATCH");
    await page.getByRole("button", { name: /^Save/ }).first().click();
    expect((await saved).status()).toBe(200);

    const theirs = await browser.newContext();
    const p = await theirs.newPage();
    await login(p, person);
    await p.goto(`/doc/${mine.docId}`);
    await p.locator(`a[href="/doc/${mine.docId}/edit"]:visible`).first().click();
    await expect(p).toHaveURL(new RegExp(`/doc/${mine.docId}/edit$`));
    await expect(p.locator("h1", { hasText: "Edit document" })).toBeVisible();

    const body = p.locator(".tiptap").first();
    await body.click();
    await p.keyboard.press("Control+End");
    await p.keyboard.type(" And the ones Mae added.");
    const put = p.waitForResponse((r) => r.url().endsWith(`/api/documents/${mine.docId}`) && r.request().method() === "PUT");
    await p.getByRole("button", { name: /^(Save changes|Submit for review)$/ }).first().click();
    expect((await put).status(), "the edit is taken").toBeLessThan(300);

    // Where they can't edit: no button, and an address typed by hand shows the document rather than the Dashboard.
    await p.goto(`/doc/${other.docId}`);
    await expect(p.getByRole("heading", { name: `E2E other page ${stamp}` })).toBeVisible();
    await expect(p.locator(`a[href="/doc/${other.docId}/edit"]`)).toHaveCount(0);
    await p.goto(`/doc/${other.docId}/edit`);
    await expect(p).toHaveURL(new RegExp(`/doc/${other.docId}$`));

    // New offers the one space they can write in.
    await p.goto("/doc/new?template=blank");
    await expect(p).toHaveURL(/\/doc\/new/);
    await expect(p.locator("h1", { hasText: "New document" })).toBeVisible();
    await theirs.close();
  } finally {
    if (userId) await api(page, `/api/admin/users/${userId}`, { method: "DELETE" });
    for (const id of spaceIds) await api(page, `/api/admin/spaces/${id}`, { method: "DELETE" });
    await ctx.close();
  }
});
