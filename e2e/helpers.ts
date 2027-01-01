import { expect, type Page } from "@playwright/test";
import { Client } from "pg";

// The admin comes from headless provisioning (COMPASSDOCS_ADMIN_USER /
// COMPASSDOCS_ADMIN_PASSWORD in the workflow); everyone else is created by
// ensureUser() through the admin API on first use.
export const ADMIN = { username: "e2e_admin", password: "E2eAdmin!12345" };
export const EDITOR = { username: "e2e_editor", password: "E2eEditor!12345" };

export async function login(page: Page, user: { username: string; password: string }) {
  await page.goto("/login");
  await page.fill('input[autocomplete="username"]', user.username);
  await page.fill('input[autocomplete="current-password"]', user.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(account\/password)?$|\/whats-new\?/);

  // Admin-created users must change their password on first login. Satisfy
  // the gate via the API, re-using the same value so credentials stay stable.
  if (page.url().includes("/account/password")) {
    const status = await page.evaluate(async (pw) => {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: pw, newPassword: pw }),
      });
      return res.status;
    }, user.password);
    if (status >= 400) throw new Error(`change-password gate failed (${status})`);
    await page.goto("/");
  }
  await page.waitForURL(/\/$|\/whats-new\?/);
  await expect(page.locator("h1")).toBeVisible();
  // A rig that keeps its database across versions: What's new opens once per
  // person (e2e/whats-new.spec tests that). A fresh database never shows it.
  if (new URL(page.url()).pathname === "/whats-new") {
    await page.goto("/");
    await page.waitForURL("**/");
    await expect(page.locator("h1")).toBeVisible();
  }
}

/** Lay a space's documents out another way, from its View menu (1.37.0). */
export async function layout(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: /^View: / }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("button", { name: `View: ${name}` })).toBeVisible();
}

/** Create a user via the admin API if it doesn't exist yet (idempotent). */
export async function ensureUser(
  adminPage: Page,
  user: { username: string; password: string },
  role: "viewer" | "editor" | "approver" | "admin",
  name: string
) {
  const status = await adminPage.evaluate(
    async ({ u, r, n }) => {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: u.username, password: u.password, role: r, name: n }),
      });
      return res.status;
    },
    { u: user, r: role, n: name }
  );
  // 201 created or a conflict-ish status when it already exists — both fine.
  if (![200, 201, 400, 409].includes(status)) {
    throw new Error(`ensureUser(${user.username}) unexpected status ${status}`);
  }
}

/** JSON fetch through the page's session cookie. */
export async function api(
  page: Page,
  path: string,
  init?: { method?: string; body?: unknown }
): Promise<{ status: number; body: any }> {
  return page.evaluate(
    async ({ path, method, body }) => {
      const res = await fetch(path, {
        method: method || "GET",
        headers: body !== undefined ? { "content-type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      let parsed: any = null;
      try {
        parsed = await res.json();
      } catch {
        /* non-JSON */
      }
      return { status: res.status, body: parsed };
    },
    { path, method: init?.method, body: init?.body }
  );
}

/**
 * 1.20.28: the signed-in agent's ticket order (newest first with the reply box on top is the default). A spec written
 * for the oldest-first conversation sets "oldest" and puts "newest" back when it is done. Unlicensed: nothing to set.
 */
export async function setTicketOrder(page: Page, order: "newest" | "oldest"): Promise<void> {
  const r = await api(page, "/api/helpdesk/me/notification-prefs", { method: "PUT", body: { ticket_order: order } });
  if (r.status !== 200 && r.status !== 402 && r.status !== 403) throw new Error(`setTicketOrder(${order}) unexpected status ${r.status}`);
}

/** 1.20.28: open a ticket's folded history ("Show N earlier messages"), when there is one. */
export async function showWholeConversation(page: Page): Promise<void> {
  const fold = page.getByTestId("conversation-fold").getByRole("button");
  if (await fold.count()) await fold.click();
  await expect(page.getByTestId("conversation-fold")).toHaveCount(0);
}

/**
 * The workspace as one with an AI key, for a spec that answers /api/ai-search
 * itself (page.route): nothing is asked of a real AI, but without a key the
 * search page has no Ask. Returns what puts the settings back.
 */
export async function aiSwitchedOn(): Promise<() => Promise<void>> {
  const keys = { ai_provider: "anthropic", anthropic_api_key: "sk-ant-e2e-never-called" };
  const db = new Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e" });
  await db.connect();
  const put = (key: string, value: string) => db.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, value]);
  const saved = (await db.query("SELECT key, value FROM settings WHERE key = ANY($1)", [Object.keys(keys)])).rows;
  for (const [k, v] of Object.entries(keys)) await put(k, v);
  return async () => {
    await db.query("DELETE FROM settings WHERE key = ANY($1)", [Object.keys(keys)]);
    for (const r of saved) await put(r.key, r.value);
    await db.end();
  };
}

/** Runs with somebody in the directory: one with nobody in it has no toolbar, so no search, views or Export. */
export async function withPerson(page: Page, run: () => Promise<void>): Promise<void> {
  const made = await api(page, "/api/admin/directory/people", { method: "POST", body: { name: "E2E Somebody" } });
  try {
    await run();
  } finally {
    await api(page, `/api/admin/directory/people/${made.body.person.id}`, { method: "DELETE" });
  }
}

/**
 * The helpdesk's starter set (teams, request types, workflows); a second run adds nothing.
 * Its "VPN and network" rule is then switched off: every later spec shares this database, and
 * the rule moves any ticket that says VPN or Wi-Fi out of the team the spec made it in.
 */
export async function starterSet(page: Page): Promise<void> {
  const made = await api(page, "/api/helpdesk/admin/setup/starter", { method: "POST", body: {} });
  expect([200, 201, 409], "starter set").toContain(made.status);
  const list = await api(page, "/api/helpdesk/admin/automations");
  const rule = (list.body.automations as { id: number; name: string; active: number }[]).find((a) => a.name === "VPN and network");
  if (!rule?.active) return;
  const off = await api(page, `/api/helpdesk/admin/automations/${rule.id}`, { method: "PATCH", body: { active: 0 } });
  expect(off.status, JSON.stringify(off.body)).toBe(200);
}
