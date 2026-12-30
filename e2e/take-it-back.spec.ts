import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.29.0, two shared habits. "Take it back": Undo on the notice itself, on
// the pointer and on the keyboard (F8), for bulk changes, an unpublish, a
// disabled account and a person taken out of a group. "One main action, the
// rest in More": the More menu on the keyboard, and settings lists that come
// before their create form. What each Undo restores is test/take-back.

const s = Date.now();
const notice = (page: Page, text: string | RegExp) => page.locator("[data-toast]").filter({ hasText: text });

async function createUser(page: Page, tag: string): Promise<{ id: number; name: string; username: string }> {
  const username = `e2e_${tag}_${s}`;
  const name = `Tib ${tag} ${s}`;
  const r = await api(page, "/api/admin/users", { method: "POST", body: { username, name, password: "E2eTakeBack!12345", role: "viewer" } });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return { id: r.body.user.id, name, username };
}

async function createDoc(page: Page, spaceId: number, title: string, status = "published"): Promise<number> {
  const r = await api(page, "/api/documents", {
    method: "POST",
    body: { space_id: spaceId, title, type: "knowledge", status, content: "Body.", summary: "", tags: ["e2e"] },
  });
  expect(r.status).toBe(201);
  return r.body?.doc?.id ?? r.body?.document?.id;
}

/** For good: a space with documents in the Trash can't be deleted. */
async function purge(page: Page, id: number) {
  await api(page, `/api/documents/${id}`, { method: "DELETE" });
  await api(page, `/api/trash/${id}`, { method: "DELETE" });
}

const statusOf = async (page: Page, id: number) => {
  const r = await api(page, `/api/documents/${id}`);
  return (r.body?.doc ?? r.body)?.status;
};

test("a user row: one button and a More menu on the keyboard; Disable asks, then offers Undo, reached with F8", async ({ page }) => {
  await login(page, ADMIN);
  const u = await createUser(page, "disable");
  try {
    await page.goto("/admin/users");
    await page.getByLabel("Filter users").fill(u.username);
    const row = page.locator("tr", { hasText: `@${u.username}` });
    await expect(row.getByRole("button")).toHaveCount(2);
    await expect(row.getByRole("button", { name: "Reset password" })).toBeVisible();

    const more = row.getByRole("button", { name: `More actions for ${u.name}` });
    await more.focus();
    await page.keyboard.press("ArrowDown");
    const menu = page.getByRole("menu", { name: `More actions for ${u.name}` });
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(menu.getByRole("menuitem", { name: "Delete…" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Email…" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();

    await more.click();
    await menu.getByRole("menuitem", { name: "Disable…" }).click();
    // 1.29.14: it asks first, then tells, with Undo.
    const asked = page.getByRole("dialog", { name: `Disable ${u.name}?` });
    await asked.getByRole("button", { name: "Disable", exact: true }).click();
    await expect(asked).toHaveCount(0);
    const told = notice(page, `${u.name} is disabled and signed out.`);
    await expect(told).toBeVisible();
    await expect(row.getByText("Disabled", { exact: true })).toBeVisible();

    // F8 goes to Undo from a text field, and F8 again goes back to it.
    const filter = page.getByLabel("Filter users");
    await filter.focus();
    await page.keyboard.press("F8");
    const undo = told.getByRole("button", { name: "Undo" });
    await expect(undo).toBeFocused();
    await page.keyboard.press("F8");
    await expect(filter).toBeFocused();
    await page.keyboard.press("F8");
    await page.keyboard.press("Enter");
    await expect(notice(page, `${u.name} is active again and can sign in.`)).toBeVisible();
    await expect(told).toHaveCount(0);
    await expect(filter).toBeFocused();
    await expect(row.getByText("Active", { exact: true })).toBeVisible();
  } finally {
    await api(page, `/api/admin/users/${u.id}`, { method: "DELETE" });
  }
});

test("a person taken out of a group comes back with Undo; the group's Rename and Delete are in More", async ({ page }) => {
  await login(page, ADMIN);
  const u = await createUser(page, "group");
  const name = `E2E Tib group ${s}`;
  const made = await api(page, "/api/admin/groups", { method: "POST", body: { name } });
  const groupId = made.body?.group?.id;
  try {
    expect((await api(page, `/api/admin/groups/${groupId}`, { method: "PATCH", body: { addUserId: u.id } })).status).toBe(200);
    await page.goto("/admin/groups");
    await page.getByRole("button", { name: `More actions for ${name}` }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Rename", "Delete…"]);
    await page.keyboard.press("Escape");

    const card = page.locator("div.rounded-xl", { has: page.getByRole("button", { name: `More actions for ${name}` }) }).last();
    await card.getByRole("button", { name: "Members" }).click();
    const member = card.locator("li", { hasText: u.name });
    await member.getByRole("button", { name: "Remove from group" }).click();
    await expect(member).toHaveCount(0);
    await notice(page, `${u.name} removed from ${name}.`).getByRole("button", { name: "Undo" }).click();
    await expect(notice(page, `${u.name} is back in ${name}.`)).toBeVisible();
    await expect(member).toBeVisible();
  } finally {
    await api(page, `/api/admin/groups/${groupId}`, { method: "DELETE" });
    await api(page, `/api/admin/users/${u.id}`, { method: "DELETE" });
  }
});

test.describe("documents", () => {
  let spaceId = 0;
  let slug = "";
  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    const made = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `E2E Tib ${Date.now()}`, visibility: "internal" } });
    spaceId = made.body?.space?.id ?? made.body?.id;
    const all = await api(page, "/api/admin/spaces");
    slug = (all.body?.spaces ?? []).find((x: { id: number }) => x.id === spaceId)?.slug;
    expect(slug).toBeTruthy();
  });
  test.afterEach(async ({ page }) => {
    await api(page, `/api/admin/spaces/${spaceId}`, { method: "DELETE" });
  });

  test("a bulk unpublish is undone document by document; a bulk publish offers no Undo", async ({ page }) => {
    const live = await createDoc(page, spaceId, `Tib live ${s}`);
    const draft = await createDoc(page, spaceId, `Tib draft ${s}`, "draft");
    try {
      await page.goto(`/spaces/${slug}`);
      await page.getByRole("radiogroup", { name: "Space layout" }).getByRole("radio", { name: "Table" }).click();
      const pick = async () => {
        await page.getByLabel(`Select Tib live ${s}`).check();
        await page.getByLabel(`Select Tib draft ${s}`).check();
      };
      await pick();
      await page.getByRole("button", { name: "Unpublish", exact: true }).click();
      await notice(page, /^Updated \d documents?\./).getByRole("button", { name: "Undo" }).click();
      await expect(notice(page, /^Undone on \d documents?\.$/)).toBeVisible();
      // Each its own state, not one blanket value.
      expect(await statusOf(page, live)).toBe("published");
      expect(await statusOf(page, draft)).toBe("draft");

      await page.reload();
      await pick();
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      const published = notice(page, /^Updated \d documents?\./);
      await expect(published).toBeVisible();
      await expect(published.getByRole("button", { name: "Undo" })).toHaveCount(0);
    } finally {
      for (const id of [live, draft]) await purge(page, id);
    }
  });

  test("the editor's Unpublish still asks, then offers Undo", async ({ page }) => {
    const id = await createDoc(page, spaceId, `Tib editor ${s}`);
    try {
      await page.goto(`/doc/${id}/edit`);
      await page.getByRole("button", { name: "Unpublish" }).click();
      await page.getByRole("dialog", { name: /unpublish this document/i }).getByRole("button", { name: "Unpublish" }).click();
      await page.waitForURL(`**/doc/${id}`);
      await notice(page, "Unpublished. Readers can't open it.").getByRole("button", { name: "Undo" }).click();
      await expect(notice(page, "Published again. Nobody was notified.")).toBeVisible();
      expect(await statusOf(page, id)).toBe("published");
    } finally {
      await purge(page, id);
    }
  });
});

test("announcements: the list comes first, posting is behind a button, Take down offers Undo", async ({ page }) => {
  await login(page, ADMIN);
  const title = `E2E Tib notice ${s}`;
  try {
    await page.goto("/announcements");
    await expect(page.getByRole("button", { name: "Post announcement" })).toHaveCount(0);
    await page.getByRole("button", { name: "New announcement" }).click();
    await expect(page.getByLabel("Title", { exact: true })).toBeFocused();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Message").fill("Body.");
    await page.getByRole("button", { name: "Post announcement" }).click();
    await expect(notice(page, "Posted to the dashboards.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Post announcement" })).toHaveCount(0);

    await page.getByRole("button", { name: `More actions for ${title}` }).click();
    await page.getByRole("menuitem", { name: "Take down" }).click();
    await notice(page, `"${title}" is off the dashboards and out of News.`).getByRole("button", { name: "Undo" }).click();
    await expect(notice(page, "Put back.")).toBeVisible();
    await expect(page.getByRole("button", { name: `Edit ${title}` })).toBeVisible();
  } finally {
    const all = await api(page, "/api/admin/announcements");
    for (const a of all.body?.announcements ?? []) {
      if (a.title === title) await api(page, `/api/admin/announcements/${a.id}`, { method: "DELETE" });
    }
  }
});
