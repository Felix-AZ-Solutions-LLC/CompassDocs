import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// Helpdesk 1.43.0: the short checklist card and My steps. One ticket carries a
// checklist of ten items in sections: the card shows what is next and opens in
// place; an item gets a person, a day and a note; another can't be done. The
// queue's card says how far it is. My steps lists the items that are mine,
// late first, ticks one from there (with Undo), on a phone too. Desk settings
// shows the sections. The licensed flow runs on the EE rig and skips itself on
// 402. Everything it makes is its own and is deleted afterwards; it opens one
// ticket, because opening tickets is rate limited.
//
// E2E_SHOTS=<dir> also saves pictures.

const slow = expect.configure({ timeout: 60_000 });
const SHOTS = process.env.E2E_SHOTS ?? "";

test.describe("the short card and My steps (licensed)", () => {
  const stamp = Date.now().toString(36);
  const name = `New starter ${stamp}`;
  let teamId = 0;
  let ticket = 0;

  const ready = async (page: Page) => (await api(page, "/api/helpdesk/admin/checklists")).status !== 402;

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ADMIN);
    if (ticket) await api(page, `/api/helpdesk/tickets/${ticket}`, { method: "DELETE" });
    const list = await api(page, "/api/helpdesk/admin/checklists");
    for (const t of list.body?.templates ?? []) if (String(t.name).includes(stamp)) await api(page, `/api/helpdesk/admin/checklists/${t.id}`, { method: "DELETE" });
    if (teamId) await api(page, `/api/helpdesk/admin/teams/${teamId}`, { method: "DELETE" });
    await page.close();
  });

  test("what is next on the ticket, who has it, what is late; and the same list under My steps", async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, ADMIN);
    test.skip(!(await ready(page)), "helpdesk is not licensed in this build; the EE rig runs the flow");
    const me = ((await api(page, "/api/users/mentionable")).body.users as { id: number; username: string }[]).find((u) => u.username === ADMIN.username)!.id;
    const team = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `E2E Starters ${stamp}`, icon: "monitor", members: [{ user_id: me, role: "lead" }] } });
    expect(team.status, JSON.stringify(team.body)).toBe(201);
    teamId = team.body.team.id;
    const titles = ["Create the account", "Add to the groups", "Set up the mailbox", "Order the laptop", "Set up the dock", "Add the printers", "Order the second screen", "Pick a desk", "Make the door badge", "Print the name plate"];
    const made = await api(page, "/api/helpdesk/admin/checklists", {
      method: "POST",
      body: { name, items: titles.map((title, i) => ({ title, section: i < 3 ? "Accounts" : i < 7 ? "Laptop" : "Desk", ...(i === 3 ? { required: true } : {}), ...(i === 0 ? { assign: { kind: "user", user_id: me } } : {}) })) },
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `Noor Patel starts ${stamp}`, body: "Noor starts in the new year.", team_id: teamId, priority: "normal" } });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    ticket = t.body.ticket.number;
    const added = await api(page, `/api/helpdesk/tickets/${ticket}/checklists`, { method: "POST", body: { template_id: made.body.template.id } });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    const items = added.body.checklists[0].items as { id: number; title: string }[];
    const idOf = (title: string) => items.find((i) => i.title === title)!.id;
    const set = (title: string, body: object) => api(page, `/api/helpdesk/tickets/${ticket}/checklists/items/${idOf(title)}`, { method: "PATCH", body });
    expect((await set("Add to the groups", { done: true })).status).toBe(200);
    expect((await set("Set up the dock", { assignee_id: me, due: "2020-01-15" })).status).toBe(200);

    // The short card: what is next, late first.
    await page.goto(`/desk/tickets/${ticket}`);
    const card = page.getByTestId("checklist-card");
    await slow(card).toContainText("1 of 10", { timeout: 60_000 });
    await expect(card).toContainText("1 late");
    const rows = card.getByTestId("checklist-item");
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toContainText("Set up the dock");
    await expect(rows.first()).toContainText("days late");
    await expect(rows.filter({ hasText: "Order the laptop" })).toContainText("Required");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-short-card.png` });

    // Who, when and a note, from the row's menu.
    await card.getByRole("button", { name: "More actions for Order the laptop" }).click();
    await page.getByRole("menuitem", { name: /^Who, when and a note/ }).click();
    const dialog = page.getByRole("dialog", { name: "Order the laptop" });
    // Its people load with the dialog.
    await slow(dialog.getByLabel("Who does it").locator(`option[value="${me}"]`)).toBeAttached();
    await dialog.getByLabel("Who does it").selectOption(String(me));
    await dialog.getByLabel("Due").fill("2099-01-15");
    await dialog.getByLabel("Note").fill("The larger screen");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await slow(rows.filter({ hasText: "Order the laptop" })).toContainText("due Jan 15");

    // All of it, in its sections, in place.
    await card.getByRole("button", { name: "Show all 10" }).click();
    await expect(card.getByRole("heading", { name: /^Accounts/ })).toBeVisible();
    await expect(card.getByRole("heading", { name: /^Desk/ })).toBeVisible();
    await expect(rows).toHaveCount(9);
    await card.getByRole("button", { name: "Show 1 finished in Accounts" }).click();
    await expect(rows).toHaveCount(10);
    await card.getByRole("button", { name: "More actions for Order the second screen" }).click();
    await page.getByRole("menuitem", { name: /^Can't be done/ }).click();
    await page.getByRole("dialog").getByLabel("Why").fill("Out of stock until spring");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await slow(card).toContainText("2 of 10");

    // The queue's card.
    await page.goto(`/desk?team=${teamId}`);
    await slow(page.locator("li, article, tr, a").filter({ hasText: `Noor Patel starts ${stamp}` }).getByTestId("card-checklist").first()).toContainText("2/10", { timeout: 60_000 });

    // My steps: late first, ticked from there, and back.
    await page.getByRole("link", { name: /^My steps/ }).first().click();
    await slow(page.getByRole("heading", { level: 1, name: "My steps" })).toBeVisible({ timeout: 60_000 });
    const late = page.getByTestId("my-steps-late").getByTestId("my-step").filter({ hasText: stamp });
    await slow(late).toHaveCount(1);
    await expect(late).toContainText("Set up the dock");
    await expect(page.getByTestId("my-step").filter({ hasText: stamp })).toHaveCount(3);
    await late.getByRole("checkbox", { name: "Tick: Set up the dock" }).click();
    await slow(page.getByText('Ticked "Set up the dock".')).toBeVisible();
    await expect(late).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).first().click();
    await slow(late).toHaveCount(1);

    // A phone: nothing wider than the screen, and the same tick.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await slow(late).toHaveCount(1, { timeout: 60_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-my-steps-phone.png` });
    await late.getByRole("checkbox", { name: "Tick: Set up the dock" }).click();
    await slow(late).toHaveCount(0);
    const now = await api(page, `/api/helpdesk/tickets/${ticket}/checklists`);
    expect(now.body.checklists[0].done).toBe(2);

    // Desk settings: the sections, and one moved.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/desk/settings/checklists?id=${made.body.template.id}`);
    const editor = page.locator("#checklist-editor");
    await slow(editor.getByTestId("checklist-section")).toHaveCount(3, { timeout: 60_000 });
    await editor.getByRole("button", { name: "Who does Set up the mailbox: anyone" }).click();
    await page.getByRole("option", { name: /^Ticket's owner/ }).click();
    await expect(editor.getByRole("button", { name: "Who does Set up the mailbox: Ticket's owner" })).toBeFocused();
    await editor.getByRole("button", { name: "More actions for Desk", exact: true }).click();
    await page.getByRole("menuitem", { name: "Move the section up" }).click();
    await expect(editor.getByRole("textbox", { name: "Item 4", exact: true })).toHaveValue("Pick a desk");
  });
});
