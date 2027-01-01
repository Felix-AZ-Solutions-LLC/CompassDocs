import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { ADMIN, login, api } from "./helpers";
import { setUndoSeconds } from "./global-setup";

// Working tickets on the desk (1.29.8): Undo while a reply waits on the
// server, the formatting buttons and Preview, On hold until a day, files that
// stay with a draft, the arrows and "After solving", a ticket for a caller
// without an account, pictures over the ticket, "See all results" and events
// added and moved on the Calendar, and the desk app's tabs. The rest of the suite runs with the wait
// off (e2e/global-setup.ts): this file turns it on for one test and off
// again. Seven tickets; all it makes is removed. Licensed rig only.

const slow = expect.configure({ timeout: 60_000 });
const DB = process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e";
// A 2 by 2 picture.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGMwSFgARAwQCgAfjgTBk8nEGwAAAABJRU5ErkJggg==", "base64");

async function undoSeconds(n: number): Promise<void> {
  const db = new Client({ connectionString: DB });
  await db.connect();
  try {
    await setUndoSeconds(db, n);
  } finally {
    await db.end();
  }
}

test.describe("working tickets (licensed)", () => {
  test.describe.configure({ mode: "serial" });
  const stamp = Date.now().toString(36);
  let teamId = 0;
  const tickets: number[] = [];

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ADMIN);
    test.skip((await api(page, "/api/helpdesk/admin/settings")).status === 402, "helpdesk is not licensed in this build");
    if (!teamId) {
      const team = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `E2E Working ${stamp}`, icon: "building", members: [] } });
      expect(team.status, JSON.stringify(team.body)).toBe(201);
      teamId = team.body.team.id;
      for (const s of ["Alpha", "Bravo", "Charlie"]) {
        const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `${s} ${stamp}`, body: "The label printer jams on the second page.", team_id: teamId, priority: "normal" } });
        expect(t.status, JSON.stringify(t.body)).toBe(201);
        tickets.push(t.body.ticket.number);
      }
    }
  });

  test.afterAll(async ({ browser }) => {
    await undoSeconds(0);
    const page = await browser.newPage();
    await login(page, ADMIN);
    await api(page, "/api/helpdesk/me/notification-prefs", { method: "PUT", body: { after_solve: "stay" } });
    for (const n of tickets) await api(page, `/api/helpdesk/tickets/${n}`, { method: "DELETE" });
    if (teamId) await api(page, `/api/helpdesk/admin/teams/${teamId}`, { method: "DELETE" });
    await page.close();
  });

  const box = (page: Page) => page.getByRole("textbox", { name: "Reply", exact: true });
  const reply = (page: Page) => page.locator('section[aria-label="Reply"]');
  async function open(page: Page, n: number, qs = "") {
    await page.goto(`/desk/tickets/${n}${qs}`);
    await slow(box(page)).toBeVisible();
  }
  const publicReplies = async (page: Page, n: number) => ((await api(page, `/api/helpdesk/tickets/${n}`)).body.messages as { kind: string; body: string }[]).filter((m) => m.kind === "public").length;

  test("formatting, Preview, files that stay with the draft, and Undo while the reply waits", async ({ page }) => {
    test.setTimeout(300_000);
    await undoSeconds(20);
    const n = tickets[0];
    await open(page, n);
    const before = await publicReplies(page, n);
    await box(page).fill("Please restart it");
    await box(page).selectText();
    await page.getByTestId("format-bar").getByRole("button", { name: "Bold", exact: true }).click();
    await expect(box(page)).toHaveValue("**Please restart it**");
    await page.getByTestId("format-bar").getByRole("button", { name: "Preview" }).click();
    await slow(page.getByTestId("reply-preview")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("reply-preview")).toHaveCount(0);

    // A file, another ticket, and back: the text and the file are still there.
    await reply(page).locator('input[type="file"]').setInputFiles({ name: "steps.png", mimeType: "image/png", buffer: PNG });
    await slow(reply(page).getByText("steps.png")).toBeVisible();
    await page.waitForTimeout(1_000);
    await open(page, tickets[1]);
    await expect(box(page)).toHaveValue("");
    await open(page, n);
    await expect(box(page)).toHaveValue("**Please restart it**");
    await slow(reply(page).getByText("steps.png")).toBeVisible();

    // Sent, taken back: nothing went out, and it is all in the box again.
    await reply(page).getByRole("button", { name: "Send", exact: true }).click();
    const waiting = page.getByTestId("pending-sends");
    await slow(waiting).toBeVisible();
    await expect(box(page)).toHaveValue("");
    await waiting.getByRole("button", { name: "Undo" }).click();
    await slow(box(page)).toHaveValue("**Please restart it**");
    await expect(reply(page).getByText("steps.png")).toBeVisible();
    expect(await publicReplies(page, n)).toBe(before);

    // Sent for good, once.
    await undoSeconds(0);
    await reply(page).getByRole("button", { name: "Send", exact: true }).click();
    await expect.poll(() => publicReplies(page, n), { timeout: 60_000 }).toBe(before + 1);
  });

  // 1.39.3: the box moved up when a held reply went out, so a click landed on what was under it.
  for (const order of ["newest", "oldest"] as const) {
    test(`the reply box stays put when a held reply goes out (${order} first)`, async ({ page }) => {
      test.setTimeout(180_000);
      const n = tickets[1];
      await api(page, "/api/helpdesk/me/notification-prefs", { method: "PUT", body: { ticket_order: order } });
      for (let i = 0; i < 4; i++) await api(page, `/api/helpdesk/tickets/${n}/messages`, { method: "POST", body: { body: `Filling the page ${i}.\n\nA line.\n\nAnother.`, kind: "internal" } });
      await undoSeconds(6);
      try {
        await open(page, n);
        const before = await publicReplies(page, n);
        await box(page).fill(`Held for a moment, ${order}`);
        await reply(page).getByRole("button", { name: "Send", exact: true }).click();
        await slow(page.getByTestId("pending-sends")).toBeVisible();
        await box(page).click();
        const top = () => box(page).evaluate((el) => Math.round(el.getBoundingClientRect().top));
        const held = await top();
        await expect(page.getByTestId("pending-sends")).toHaveCount(0, { timeout: 60_000 });
        await slow(page.getByRole("list", { name: "Conversation" }).getByText(`Held for a moment, ${order}`)).toBeVisible();
        expect(Math.abs((await top()) - held)).toBeLessThanOrEqual(1);
        expect(await publicReplies(page, n)).toBe(before + 1);
      } finally {
        await undoSeconds(0);
        await api(page, "/api/helpdesk/me/notification-prefs", { method: "PUT", body: { ticket_order: "newest" } });
      }
    });
  }

  test("a picture opens over the ticket, and Esc gives the focus back", async ({ page }) => {
    await open(page, tickets[0]);
    const link = page.getByTestId("message-files").getByRole("link", { name: "steps.png", exact: true });
    await slow(link).toBeVisible();
    await link.click();
    const viewer = page.getByRole("dialog", { name: "steps.png" });
    await expect(viewer.getByRole("img", { name: "steps.png" })).toBeVisible();
    await expect(viewer.getByRole("link", { name: "Open in a new tab" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(link).toBeFocused();
  });

  test("the arrows follow the list; Solve opens the next ticket once chosen", async ({ page }) => {
    test.setTimeout(240_000);
    const qs = `?team=${teamId}`;
    await page.goto(`/desk${qs}`);
    const list = (await api(page, `/api/helpdesk/tickets?view=open&team=${teamId}&sort=due`)).body.tickets.map((t: { number: number }) => t.number) as number[];
    expect(list.length).toBe(3);
    await open(page, list[0], qs);
    await slow(page.getByTestId("ticket-place")).toContainText("1 of 3");
    await expect(page.getByRole("button", { name: "Previous ticket" })).toBeDisabled();
    await page.getByRole("link", { name: "Next ticket" }).click();
    await slow(page).toHaveURL(new RegExp(`/desk/tickets/${list[1]}\\?team=${teamId}`));
    await slow(page.getByTestId("ticket-place")).toContainText("2 of 3");
    await page.getByRole("button", { name: "After solving" }).click();
    await page.getByRole("menuitemradio", { name: "Open the next ticket" }).click();
    await page.getByRole("button", { name: "Solve", exact: true }).click();
    await slow(page).toHaveURL(new RegExp(`/desk/tickets/${list[2]}\\?team=${teamId}`));
    expect((await api(page, `/api/helpdesk/tickets/${list[1]}`)).body.ticket.status).toBe("solved");
    expect((await api(page, "/api/helpdesk/me/notification-prefs")).body.prefs.after_solve).toBe("next");
  });

  test("On hold until tomorrow, and back now", async ({ page }) => {
    const n = tickets[0];
    await api(page, `/api/helpdesk/tickets/${n}`, { method: "PATCH", body: { status: "open" } });
    await open(page, n);
    await reply(page).getByRole("button", { name: "On hold until…" }).click();
    await page.getByRole("dialog", { name: "On hold until" }).getByRole("button").first().click();
    await slow(page.getByTestId("parked-chip")).toContainText("On hold until");
    expect((await api(page, `/api/helpdesk/tickets/${n}`)).body.ticket.status).toBe("on_hold");
    await page.getByRole("button", { name: "Reopen now" }).click();
    await slow(page.getByTestId("parked-chip")).toHaveCount(0);
  });

  test("a ticket for a caller without an account, and every result of a search", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/desk");
    await page.getByRole("button", { name: "New ticket" }).first().click();
    const dialog = page.getByRole("dialog");
    await slow(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "They don't have an account" }).click();
    await dialog.getByLabel("Their name").fill(`Rosa ${stamp}`);
    await dialog.getByLabel("Phone (optional)").fill("+1 555 010 0199");
    await dialog.getByLabel("Subject").fill(`Delta ${stamp}`);
    await dialog.getByRole("button", { name: /^(Create|Add)/ }).click();
    await slow(page).toHaveURL(/\/desk\/tickets\/\d+/);
    tickets.push(Number(/tickets\/(\d+)/.exec(page.url())![1]));
    await slow(page.getByTestId("no-address")).toBeVisible();

    const search = page.getByRole("combobox", { name: "Search tickets, people and documents" });
    await search.fill(stamp);
    await page.getByRole("option", { name: /^See all/ }).click();
    await slow(page).toHaveURL(/from=filter&view=all&q=/);
    for (const s of ["Alpha", "Bravo", "Charlie", "Delta"]) await slow(page.getByText(`${s} ${stamp}`).first()).toBeVisible();
  });

  test("the Calendar: an event added on a day, then dragged to the next", async ({ page }) => {
    test.setTimeout(240_000);
    const n = tickets[0];
    // The 10th and 11th of next month: both on the month's grid.
    const at = new Date();
    const month = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 10));
    const day = (d: number) => new Date(month.getTime() + d * 86_400_000).toISOString().slice(0, 10);
    await page.goto(`/desk/calendar?view=month&date=${day(0)}&team=${teamId}`);
    const grid = page.getByTestId("calendar-grid");
    await slow(grid).toBeVisible();
    // The day's free space, under its number.
    const cell = grid.locator(`[data-day="${day(0)}"]`);
    const size = (await cell.boundingBox())!;
    await cell.click({ position: { x: size.width / 2, y: size.height - 8 } });
    const add = page.getByTestId("add-event");
    await add.getByLabel("Ticket").fill(String(n));
    await add.getByRole("button", { name: new RegExp(`^#${n} `) }).click();
    await slow(page.getByTestId("event-dialog")).toBeVisible();
    await expect(page.getByTestId("event-start")).toHaveValue(`${day(0)}T09:00`);
    await page.getByTestId("event-save").click();
    const item = grid.locator("[data-cal-item]").filter({ hasText: `#${n}` });
    await slow(cell.locator("[data-cal-item]").filter({ hasText: `#${n}` })).toBeVisible();

    await item.dragTo(grid.locator(`[data-day="${day(1)}"]`));
    await slow(grid.locator(`[data-day="${day(1)}"] [data-cal-item]`).filter({ hasText: `#${n}` })).toBeVisible();
    await expect.poll(async () => (await api(page, `/api/helpdesk/tickets/${n}/event`)).body.event.starts_at.slice(0, 10), { timeout: 60_000 }).toBe(day(1));
    // Without dragging: Change opens the same dialog.
    await grid.getByRole("button", { name: `Change the event on #${n}` }).focus();
    await page.keyboard.press("Enter");
    await slow(page.getByTestId("event-dialog")).toBeVisible();
    await expect(page.getByTestId("event-start")).toHaveValue(`${day(1)}T09:00`);
  });

  test("the desk app: tickets open in tabs, with Back and Refresh, and are there after a restart", async ({ page }) => {
    test.setTimeout(240_000);
    // An app window: what the browser answers once the desk is installed.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) =>
        q.includes("display-mode") ? ({ matches: q.includes("standalone"), media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false } as MediaQueryList) : real(q);
    });
    // Two of its own: the ones above are solved or on hold by now.
    const mine: number[] = [];
    for (const s of ["Echo", "Foxtrot"]) {
      const r = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `${s} ${stamp}`, body: "The screen flickers.", team_id: teamId, priority: "normal" } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      mine.push(r.body.ticket.number);
    }
    tickets.push(...mine);
    const [a, b] = mine;
    await page.goto(`/desk?team=${teamId}`);
    const strip = page.getByTestId("ticket-tabs");
    await slow(strip.getByRole("button", { name: "Refresh" })).toBeVisible();
    const row = (s: string) => page.locator(`a[data-ticket-name="${s} ${stamp}"]`);
    await slow(row("Echo")).toBeVisible();
    await row("Echo").click({ modifiers: ["ControlOrMeta"] });
    await row("Foxtrot").click({ button: "middle" });
    const tabs = strip.getByRole("navigation", { name: "Open tickets" });
    await expect(tabs.getByRole("link")).toHaveText([/Desk/, new RegExp(`#${a}.*Echo`), new RegExp(`#${b}.*Foxtrot`)]);
    expect(page.context().pages(), "no browser window opened").toHaveLength(1);

    await tabs.getByRole("link", { name: `#${a}` }).click();
    await slow(page.getByRole("heading", { name: `Echo ${stamp}`, exact: true })).toBeVisible();
    await box(page).fill("Half a reply");
    await tabs.getByRole("link", { name: `#${b}` }).click();
    await slow(page.getByRole("heading", { name: `Foxtrot ${stamp}`, exact: true })).toBeVisible();
    await strip.getByRole("button", { name: "Back" }).click();
    await slow(page.getByRole("heading", { name: `Echo ${stamp}`, exact: true })).toBeVisible();
    await expect(box(page)).toHaveValue("Half a reply");

    await strip.getByRole("button", { name: "Refresh" }).click();
    await slow(tabs.getByRole("link", { name: `#${a}` })).toHaveAttribute("aria-current", "page");
    await expect(tabs.getByRole("link")).toHaveCount(3);
    await slow(box(page)).toHaveValue("Half a reply");
    await box(page).fill("");
    // Closing the one on screen goes to its neighbor.
    await tabs.getByRole("button", { name: `Close #${a}` }).click();
    await slow(page).toHaveURL(new RegExp(`/desk/tickets/${b}`));
    await expect(tabs.getByRole("link")).toHaveCount(2);
  });
});
