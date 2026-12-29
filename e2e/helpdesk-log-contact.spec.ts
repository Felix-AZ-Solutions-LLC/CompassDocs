import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { ADMIN, login, api } from "./helpers";
import { setUndoSeconds } from "./global-setup";

// Log contact (1.30.0): an agent called, left a voicemail or wrote from
// somewhere else, and the ticket says so and stops waiting. The rules are
// test/helpdesk-contact-log; this is the tab, its buttons, Undo, the entry
// in the conversation and a phone's width. Three tickets, removed after.
// Licensed rig only.

const slow = expect.configure({ timeout: 60_000 });
const DB = process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e";

async function undoSeconds(n: number): Promise<void> {
  const db = new Client({ connectionString: DB });
  await db.connect();
  try {
    await setUndoSeconds(db, n);
  } finally {
    await db.end();
  }
}

test.describe("log contact (licensed)", () => {
  test.describe.configure({ mode: "serial" });
  const stamp = Date.now().toString(36);
  let teamId = 0;
  const tickets: number[] = [];

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ADMIN);
    test.skip((await api(page, "/api/helpdesk/admin/settings")).status === 402, "helpdesk is not licensed in this build");
    if (!teamId) {
      const team = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `E2E Contact ${stamp}`, icon: "building", members: [] } });
      expect(team.status, JSON.stringify(team.body)).toBe(201);
      teamId = team.body.team.id;
      for (const s of ["Phone", "Voicemail", "Undo"]) {
        const t = await api(page, "/api/helpdesk/tickets", {
          method: "POST",
          body: { subject: `${s} ${stamp}`, body: "The label printer jams on the second page.", team_id: teamId, priority: "normal", requester: { name: "Dana Whitfield", email: `dana.${stamp}@example.test` } },
        });
        expect(t.status, JSON.stringify(t.body)).toBe(201);
        tickets.push(t.body.ticket.number);
      }
    }
  });

  test.afterAll(async ({ browser }) => {
    await undoSeconds(0);
    const page = await browser.newPage();
    await login(page, ADMIN);
    for (const n of tickets) await api(page, `/api/helpdesk/tickets/${n}`, { method: "DELETE" });
    if (teamId) await api(page, `/api/helpdesk/admin/teams/${teamId}`, { method: "DELETE" });
    await page.close();
  });

  const box = (page: Page) => page.locator('section[aria-label="Reply"]');
  const said = (page: Page) => box(page).getByRole("textbox", { name: "What was said" });
  const way = (page: Page, name: string) => box(page).getByRole("radio", { name, exact: true });
  async function open(page: Page, n: number) {
    await page.goto(`/desk/tickets/${n}`);
    await slow(box(page)).toBeVisible();
    await box(page).getByRole("radio", { name: "Log contact" }).click();
    await expect(page.getByTestId("log-contact")).toBeVisible();
  }
  const ticket = async (page: Page, n: number) => (await api(page, `/api/helpdesk/tickets/${n}`)).body;
  const conversation = (page: Page) => page.getByRole("list", { name: "Conversation" });

  test("a call: it needs a line, then it is the answer, agents only", async ({ page }) => {
    const n = tickets[0];
    await open(page, n);
    await expect(way(page, "Called")).toBeChecked();
    await box(page).getByRole("button", { name: "Log it" }).click();
    await expect(box(page).getByRole("alert")).toHaveText("Write down what was said. One line is enough.");
    await expect(said(page)).toBeFocused();

    await said(page).fill("Walked her through clearing the tray.");
    await expect(box(page).getByRole("alert")).toHaveCount(0);
    await box(page).getByLabel("When").selectOption({ label: "15 minutes ago" });
    await box(page).getByRole("button", { name: "Log it" }).click();
    const entry = conversation(page).getByRole("listitem").filter({ hasText: "Called Dana" });
    await slow(entry).toContainText("Walked her through clearing the tray.");
    await expect(entry).toContainText("Agents only");
    await expect(entry).toContainText("written down");
    await expect(page.getByTestId("contact-chip")).toHaveText("Answered by phone");
    await expect(said(page)).toHaveValue("");
    const d = await ticket(page, n);
    expect(d.ticket.status).toBe("open");
    expect(d.ticket.first_replied_at).toBeTruthy();
    expect(d.messages.filter((m: { kind: string }) => m.kind === "public")).toHaveLength(1);
  });

  test("a voicemail waits on them and says when the ticket comes back, at a phone's width too", async ({ page }) => {
    const n = tickets[1];
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, n);
    await way(page, "Left voicemail").click();
    await expect(box(page).getByRole("button", { name: "Log it" })).toHaveCount(0);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide).toBeLessThanOrEqual(0);
    await box(page).getByRole("button", { name: "Log and wait on Dana" }).click();
    const entry = conversation(page).getByRole("listitem").filter({ hasText: "Left Dana a voicemail" });
    await slow(entry).toContainText("Comes back on");
    await expect(page.getByTestId("contact-chip")).toHaveText("Left a voicemail");
    expect((await ticket(page, n)).ticket.status).toBe("pending");
  });

  test("Undo puts the way and the words back; l opens the tab", async ({ page }) => {
    test.setTimeout(180_000);
    await undoSeconds(20);
    const n = tickets[2];
    await open(page, n);
    await way(page, "In person").click();
    await said(page).fill("Stopped by the front desk.");
    await box(page).getByRole("button", { name: "Log and solve" }).click();
    const waiting = page.getByTestId("pending-sends");
    await slow(waiting).toContainText("Your contact is about to be logged.");
    await waiting.getByRole("button", { name: "Undo" }).click();
    await slow(said(page)).toHaveValue("Stopped by the front desk.");
    await expect(way(page, "In person")).toBeChecked();
    expect((await ticket(page, n)).messages.some((m: { contact?: string }) => m.contact)).toBe(false);

    await box(page).getByRole("radio", { name: /^Reply/ }).click();
    await page.locator("#ticket-subject").click();
    await page.keyboard.press("l");
    await slow(said(page)).toBeFocused();
    await expect(said(page)).toHaveValue("Stopped by the front desk.");
  });
});
