import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { ADMIN, aiSwitchedOn, api, login } from "./helpers";

// Faults fixed in 1.29.0, each driven where a person met it:
//   - editing a sub-page whose parent is outside the picker's first 50 pages
//     used to save it at the top level;
//   - Ask broke the page on any refusal, and a failed search read as "No
//     documents matched";
//   - cells copied from Excel pasted as a picture of themselves;
//   - one declared incident read as two issues on Status.
//
// The router's prefetches, which counted as Help Center views and as pages
// support viewed, are in helpdesk-help-centre.spec and support-access.spec.

const STAMP = Date.now();

test.describe("the document editor", () => {
  const ids: { space: number; other: number; docs: number[] } = { space: 0, other: 0, docs: [] };
  let db: Client;
  const title = (t: string) => `${t} ${STAMP}`;

  async function doc(space: number, name: string, parent: number | null = null): Promise<number> {
    const r = await db.query("INSERT INTO documents (space_id, title, slug, status, content, summary, author, parent_id, position) VALUES ($1, $2, $3, 'draft', 'Text.', '', 'e2e', $4, 1) RETURNING id", [
      space,
      title(name),
      `sf-${STAMP}-${Math.random().toString(36).slice(2, 9)}`,
      parent,
    ]);
    ids.docs.push(r.rows[0].id);
    return r.rows[0].id;
  }

  test.beforeAll(async () => {
    db = new Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e" });
    await db.connect();
    for (const k of ["space", "other"] as const) {
      ids[k] = (await db.query("INSERT INTO spaces (slug, name, visibility) VALUES ($1, $2, 'internal') RETURNING id", [`sf-${k}-${STAMP}`, `Small faults ${k} ${STAMP}`])).rows[0].id;
    }
  });
  test.afterAll(async () => {
    await db.query("DELETE FROM documents WHERE space_id = ANY($1)", [[ids.space, ids.other]]);
    await db.query("DELETE FROM spaces WHERE id = ANY($1)", [[ids.space, ids.other]]);
    await db.end();
  });

  const parentOf = async (id: number) => (await db.query("SELECT parent_id, space_id FROM documents WHERE id = $1", [id])).rows[0];
  const save = async (page: Page) => {
    const put = page.waitForResponse((r) => r.request().method() === "PUT" && /\/api\/documents\/\d+$/.test(r.url()));
    await page.getByRole("button", { name: /^Save/ }).first().click();
    expect((await put).status()).toBe(200);
  };

  test("a sub-page keeps a parent outside the first 50; another space clears it", async ({ page }) => {
    await login(page, ADMIN);
    const nestedBefore = (await api(page, "/api/admin/settings")).body?.nested_pages_enabled ?? false;
    await api(page, "/api/admin/settings", { method: "PATCH", body: { nested_pages_enabled: true } });
    try {
      for (let i = 0; i < 55; i++) await doc(ids.space, `A page ${String(i).padStart(2, "0")}`);
      const parent = await doc(ids.space, "Zebra handbook");
      const child = await doc(ids.space, "Zebra feeding", parent);

      const listed = page.waitForResponse((r) => r.url().includes("/api/documents/lookup?space="));
      await page.goto(`/doc/${child}/edit`);
      await listed;
      await expect(page.locator("#main").getByText(title("Zebra handbook"))).toBeVisible();
      await page.getByLabel("Document title").fill(title("Zebra feeding times"));
      await save(page);
      expect((await parentOf(child)).parent_id).toBe(parent);

      // Another space clears it; back in its own space it is offered again; saved elsewhere it is top level.
      await page.goto(`/doc/${child}/edit`);
      await page.getByRole("button", { name: /^Details/ }).click();
      const space = page.locator("select").filter({ has: page.locator(`option[value="${ids.other}"]`) }).first();
      const clear = page.getByRole("button", { name: "Clear parent page (top level)" });
      await expect(clear).toBeVisible();
      await space.selectOption(String(ids.other));
      await expect(clear).toHaveCount(0);
      await space.selectOption(String(ids.space));
      await expect(page.locator("#main").getByText(title("Zebra handbook"))).toBeVisible();
      await space.selectOption(String(ids.other));
      await save(page);
      expect(await parentOf(child)).toEqual({ parent_id: null, space_id: ids.other });
    } finally {
      await api(page, "/api/admin/settings", { method: "PATCH", body: { nested_pages_enabled: nestedBefore } });
    }
  });

  test("cells from Excel paste as cells; a screenshot still pastes as a picture", async ({ page }) => {
    await login(page, ADMIN);
    const id = await doc(ids.space, "Paste here");
    await page.goto(`/doc/${id}/edit`);
    const editor = page.locator(".ProseMirror").first();
    await expect(editor).toBeVisible();
    let uploads = 0;
    await page.route("**/api/documents/*/attachments**", async (r) => {
      if (r.request().method() === "POST") uploads++;
      await r.continue();
    });
    const paste = (data: Record<string, string>) =>
      editor.evaluate(async (el, data) => {
        const c = document.createElement("canvas");
        c.width = c.height = 4;
        const png = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/png"));
        const dt = new DataTransfer();
        for (const [type, value] of Object.entries(data)) dt.setData(type, value);
        dt.items.add(new File([png], "image.png", { type: "image/png" }));
        (el as HTMLElement).focus();
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      }, data);

    await paste({
      "text/html": "<html><body><table><tr><td>Region</td><td>Total</td></tr><tr><td>North</td><td>1200</td></tr></table></body></html>",
      "text/plain": "Region\tTotal\nNorth\t1200",
    });
    await expect(editor.locator("table")).toContainText("1200");
    await expect(editor.locator("img")).toHaveCount(0);
    expect(uploads).toBe(0);

    await editor.press("Control+End");
    await paste({});
    await expect(editor.locator("img:not(.ProseMirror-separator)")).toHaveCount(1);
  });
});

test.describe("Search and Ask say what went wrong", () => {
  const Q = "how do I reset my password";
  // The answers are the routes' below: nothing is asked of a real AI.
  let aiOff = async () => {};
  test.beforeAll(async () => {
    aiOff = await aiSwitchedOn();
  });
  test.afterAll(() => aiOff());
  const refuse = async (page: Page, path: string, status: number, body: string, contentType = "application/json") =>
    page.route(path, (r) => r.fulfill({ status, contentType, body }));

  test("a refused question shows the server's words and can be asked again", async ({ page }) => {
    await login(page, ADMIN);
    await refuse(page, "**/api/ai-search", 429, JSON.stringify({ error: "Too many requests — slow down a moment." }));
    await page.goto(`/search?q=${encodeURIComponent(Q)}`);
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    const alert = page.locator("main").getByRole("alert");
    await expect(alert).toContainText("Too many requests — slow down a moment.");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.unroute("**/api/ai-search");
    await page.route("**/api/ai-search", (r) => r.fulfill({ json: { answer: "Use Forgot password.", sources: [], people: [], mode: "ai" } }));
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Use Forgot password.")).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

  test("an ended session offers signing in again, and comes back to the question", async ({ page }) => {
    await login(page, ADMIN);
    await refuse(page, "**/api/ai-search", 401, JSON.stringify({ error: "Authentication required." }));
    await page.goto(`/search?q=${encodeURIComponent(Q)}`);
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    const alert = page.locator("main").getByRole("alert");
    await expect(alert).toContainText("Your session has ended.");
    const href = await alert.getByRole("link", { name: "Sign in again" }).getAttribute("href");
    expect(new URL(new URLSearchParams(href!.split("?")[1]).get("next")!, "http://x").searchParams.get("q")).toBe(Q);
  });

  test("a failed search is an error with Try again, never 'No documents matched'", async ({ page }) => {
    await login(page, ADMIN);
    await refuse(page, "**/api/search?q=*", 502, "<html>Bad gateway</html>", "text/html");
    await page.goto(`/search?q=${encodeURIComponent(Q)}`);
    const alert = page.locator("main").getByRole("alert");
    await expect(alert).toContainText("The search didn't go through.");
    await expect(page.getByText("No documents matched")).toHaveCount(0);
    await expect(page.getByText("0 matching documents")).toHaveCount(0);
    await page.unroute("**/api/search?q=*");
    await page.route("**/api/search?q=*", (r) => r.fulfill({ json: { hits: [] } }));
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("No documents matched")).toBeVisible();
    await expect(alert).toHaveCount(0);
  });
});

test("Status: one declared incident is one issue", async ({ page }) => {
  await login(page, ADMIN);
  const name = `Phones ${STAMP}`;
  const headline = page.locator("main").getByText(/service issues? right now|All tracked services are operational/);
  const count = async () => {
    await page.goto("/status");
    return Number(/^(\d+) service/.exec((await headline.textContent()) ?? "")?.[1] ?? 0);
  };
  const made = await api(page, "/api/admin/status", { method: "POST", body: { name, provider: "manual", source_url: "" } });
  const serviceId = made.body.service?.id ?? made.body.id;
  let incident = 0;
  try {
    const before = await count();
    incident = (await api(page, "/api/status/incidents", { method: "POST", body: { action: "declare", service_id: serviceId, title: "Phones are down", severity: "outage" } })).body.id;
    expect(await count()).toBe(before + 1);
  } finally {
    if (incident) await api(page, "/api/status/incidents", { method: "POST", body: { action: "resolve", incident_id: incident } });
    await api(page, `/api/admin/status?id=${serviceId}`, { method: "DELETE" });
  }
});

test("the button that clears a filter sits inside the filter's box", async ({ page }) => {
  await login(page, ADMIN);
  await page.goto("/admin/users");
  const filter = page.getByLabel("Filter users");
  await filter.fill("e2e");
  const box = (await filter.boundingBox())!;
  const clear = (await page.getByRole("button", { name: "Clear filter" }).boundingBox())!;
  expect(clear.y).toBeGreaterThanOrEqual(box.y);
  expect(clear.y + clear.height).toBeLessThanOrEqual(box.y + box.height + 1);
  expect(clear.x).toBeGreaterThan(box.x + box.width / 2);
  expect(clear.x + clear.width).toBeLessThanOrEqual(box.x + box.width);
});
