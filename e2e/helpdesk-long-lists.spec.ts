import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api, ensureUser } from "./helpers";

// Long checklists and the rule list (1.40.0). The checklist editor: a pasted
// list becomes an item a line (with Undo), several items take a team and
// Required at once, one goes to a position, a copy opens unsaved, and a
// deleted one comes back. On a ticket: a run of ticks is one line that opens.
// Automations: the rule's own words, whether it ran, and the person who isn't
// in the team, said before saving and on the list after it runs.
// Licensed only (402 skips). Everything it makes is its own and goes afterwards.
//
// E2E_SHOTS=<dir> also saves screenshots.

const slow = expect.configure({ timeout: 60_000 });
const SHOTS = process.env.E2E_SHOTS ?? "";
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` })));
const LIST = ["Order the laptop", "Create the account", "Add to the payroll", "Print the badge", "Book the welcome lunch", "Share the handbook"];
const PASTED = `1. ${LIST[0]}\n2. ${LIST[1]}\n\n  • ${LIST[2]}\n- [ ] ${LIST[3]}\n${LIST[4]}\n☐ ${LIST[5]}\n`;

test.describe("long lists (licensed)", () => {
  const stamp = Date.now().toString(36);
  const list = `New starter ${stamp}`;
  const jon = { username: `jon-${stamp}`, password: "Long-lists-9!" };
  let it = 0;
  let payroll = 0;
  let jonId = 0;
  const tickets: number[] = [];

  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    test.skip((await api(page, "/api/helpdesk/admin/checklists")).status === 402, "helpdesk is not licensed in this build");
    if (it) return;
    await ensureUser(page, jon, "editor", "Jon Berg");
    jonId = ((await api(page, "/api/users/mentionable")).body.users as { id: number; username: string }[]).find((u) => u.username === jon.username)!.id;
    const team = async (name: string, members: unknown[]) => {
      const r = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `${name} ${stamp}`, icon: "monitor", members } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.team.id as number;
    };
    it = await team("IT", [{ user_id: jonId, role: "agent" }]);
    payroll = await team("Payroll", []);
    const agent = await api(page, "/api/helpdesk/admin/agents", { method: "POST", body: { user_id: jonId, role: "agent" } });
    expect([200, 201, 409], JSON.stringify(agent.body)).toContain(agent.status);
  });

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ADMIN);
    for (const n of tickets) await api(page, `/api/helpdesk/tickets/${n}`, { method: "DELETE" });
    for (const t of (await api(page, "/api/helpdesk/admin/checklists")).body?.templates ?? []) if (String(t.name).includes(stamp)) await api(page, `/api/helpdesk/admin/checklists/${t.id}`, { method: "DELETE" });
    for (const a of (await api(page, "/api/helpdesk/admin/automations")).body?.automations ?? []) if (String(a.name).includes(stamp)) await api(page, `/api/helpdesk/admin/automations/${a.id}`, { method: "DELETE" });
    if (jonId) await api(page, `/api/helpdesk/admin/agents/${jonId}`, { method: "DELETE" });
    for (const id of [it, payroll]) if (id) await api(page, `/api/helpdesk/admin/teams/${id}`, { method: "DELETE" });
    await page.close();
  });

  test("a pasted list, several items at once, a position, a copy and a put back", async ({ page, context }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/desk/settings/checklists");
    const editor = page.locator("#checklist-editor");
    const item = (n: number) => editor.getByRole("textbox", { name: `Item ${n}`, exact: true });
    const all = () => editor.getByRole("list", { name: "Items" }).getByRole("textbox");
    const values = () => all().evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    const fresh = async () => {
      await expect(async () => {
        await page.getByRole("button", { name: "New checklist" }).first().click();
        await expect(editor.getByRole("heading", { name: "New checklist" })).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 60_000 });
    };
    await fresh();
    await editor.getByLabel("Name").fill(list);
    await page.evaluate((t) => navigator.clipboard.writeText(t), PASTED);
    await item(1).focus();
    await page.keyboard.press("ControlOrMeta+v");
    await expect(all()).toHaveCount(6);
    expect(await values()).toEqual(LIST);
    await expect(page.getByText("6 items added.")).toBeVisible();
    await expect(item(6)).toBeFocused();

    // Undo takes back only what was pasted.
    await editor.getByRole("button", { name: "Add item" }).click();
    await item(7).fill("Say hello");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(all()).toHaveCount(2);
    expect(await values()).toEqual(["", "Say hello"]);
    await editor.getByRole("button", { name: "Remove Say hello" }).click();
    await item(1).focus();
    await page.keyboard.press("ControlOrMeta+v");
    await expect(all()).toHaveCount(6);

    // Several at once.
    await editor.getByRole("button", { name: "Select items" }).click();
    const bar = editor.getByTestId("checklist-bulk");
    await expect(bar.getByRole("combobox", { name: "Owner team for the selected items" })).toBeDisabled();
    for (const n of [0, 1, 3]) await editor.getByRole("checkbox", { name: `Select ${LIST[n]}` }).check();
    await expect(bar.getByText("3 selected")).toBeVisible();
    await bar.getByRole("combobox", { name: "Owner team for the selected items" }).selectOption({ label: `IT ${stamp}` });
    await bar.getByRole("combobox", { name: "Required for the selected items" }).selectOption("yes");
    await bar.getByRole("combobox", { name: "Due date for the selected items" }).selectOption("2");
    const items = editor.getByRole("list", { name: "Items" }).getByRole("listitem");
    await expect(items.filter({ hasText: `IT ${stamp}` })).toHaveCount(3);
    await expect(items.filter({ hasText: "Required" })).toHaveCount(3);
    await editor.scrollIntoViewIfNeeded();
    await shot(page, "checklist-select-items");
    await editor.getByRole("button", { name: "Done selecting" }).click();

    // To a position, and to the top.
    await editor.getByRole("button", { name: `Move ${LIST[5]}`, exact: true }).click();
    await shot(page, "checklist-move-menu");
    await page.getByRole("menuitem", { name: "Move to position…" }).click();
    await page.getByRole("dialog").getByLabel("Position").fill("2");
    await page.getByRole("dialog").getByRole("button", { name: "Move", exact: true }).click();
    await expect(item(2)).toHaveValue(LIST[5]);
    await editor.getByRole("button", { name: `Move ${LIST[4]}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Move to top" }).click();
    await expect(item(1)).toHaveValue(LIST[4]);

    await editor.getByRole("button", { name: "Create checklist" }).click();
    await slow(editor.getByRole("heading", { name: `Editing · ${list}` })).toBeVisible();
    const row = page.getByRole("row").filter({ hasText: list });

    // A copy opens unsaved.
    await row.getByRole("button", { name: `More actions for ${list}` }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(editor.getByLabel("Name")).toHaveValue(`Copy of ${list}`);
    await expect(all()).toHaveCount(6);
    expect(((await api(page, "/api/helpdesk/admin/checklists")).body.templates as { name: string }[]).filter((t) => t.name.includes(stamp))).toHaveLength(1);

    // Deleted, and back.
    await row.getByRole("button", { name: `More actions for ${list}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByText(`${list} is deleted. You can put it back for 30 days.`)).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.getByText(/^Recently deleted \(/).click();
    await page.getByRole("button", { name: `Put back ${list}` }).click();
    await slow(row.first()).toBeVisible();
    await expect(editor.getByRole("heading", { name: `Editing · ${list}` })).toBeVisible();
  });

  test("a run of ticks on a ticket is one line that opens", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const starter = `Starter ${stamp}`;
    const tpl = (await api(page, "/api/helpdesk/admin/checklists", { method: "POST", body: { name: starter, items: LIST.map((title, i) => ({ key: `i${i + 1}`, title })), request_type_ids: [] } })).body.template as { id: number };
    const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `New starter Sam Park ${stamp}`, body: "Sam starts on Monday.", team_id: it, priority: "normal" } });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    const number = t.body.ticket.number as number;
    tickets.push(number);
    expect((await api(page, `/api/helpdesk/tickets/${number}/checklists`, { method: "POST", body: { template_id: tpl.id } })).status).toBe(201);
    await page.goto(`/desk/tickets/${number}`);
    await slow(page.getByText("0 of 6 done")).toBeVisible();
    for (const [i, title] of LIST.slice(0, 5).entries()) {
      await page.getByRole("checkbox", { name: new RegExp(title) }).first().check();
      await slow(page.getByText(`${i + 1} of 6 done`)).toBeVisible();
    }
    const talk = page.getByRole("list", { name: "Conversation" });
    const run = talk.getByTestId("tick-run");
    // The line follows the ticks at once, not at the pane's next look (45 seconds).
    await expect(run).toHaveCount(1, { timeout: 8_000 });
    const line = run.getByRole("button");
    await slow(line).toContainText(`ticked 5 items in ${starter}`);
    await expect(line).toHaveAttribute("aria-expanded", "false");
    await expect(run.getByText(LIST[2])).toBeHidden();
    await expect(talk.getByText("added the checklist")).toBeVisible();
    // No card each: the ticket's own message is the only one.
    await expect(talk.getByText("Internal note")).toHaveCount(0);
    await line.click();
    await expect(line).toHaveAttribute("aria-expanded", "true");
    for (const title of LIST.slice(0, 5)) await expect(run.getByText(title)).toBeVisible();
    await run.scrollIntoViewIfNeeded();
    await shot(page, "ticket-folded-ticks");
  });

  test("a rule says what it does, whether it ran, and who it will leave out", async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const name = `Payroll questions ${stamp}`;
    await page.goto("/desk/settings/automations");
    await expect(async () => {
      await page.getByRole("button", { name: "New rule" }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    const box = page.getByRole("dialog");
    await box.getByRole("textbox", { name: /^Name/ }).fill(name);
    await expect(box.getByText("In the subject or the message that opened the ticket. Comma-separated.")).toBeVisible();
    await box.getByRole("combobox", { name: /^When/ }).selectOption("requester_message");
    await expect(box.getByText("In the subject or the message they just sent. Comma-separated.")).toBeVisible();
    await box.getByRole("combobox", { name: /^When/ }).selectOption("ticket_created");
    await box.getByLabel("Mentions any of these words").fill(`payslip-${stamp}, holiday-${stamp}`);
    await box.getByLabel("Move to team").selectOption({ label: `Payroll ${stamp}` });
    await box.getByLabel("Assign to").selectOption({ label: "Jon Berg" });
    const warn = box.getByTestId("rule-left-out");
    await expect(warn).toContainText(`Jon Berg isn't in Payroll ${stamp}`);
    await warn.scrollIntoViewIfNeeded();
    await shot(page, "rule-person-not-in-team");
    await box.getByLabel("Notify").selectOption("team");
    await box.getByRole("button", { name: "Create rule" }).click();
    const row = page.getByRole("listitem").filter({ hasText: name });
    await slow(row.getByTestId("rule-words")).toHaveText(
      `When a ticket is created, if it mentions "payslip-${stamp}" or "holiday-${stamp}", then move it to Payroll ${stamp}, assign it to Jon Berg and notify the team.`
    );
    await expect(row.getByTestId("rule-runs")).toHaveText("Hasn't run yet");

    const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `Where is my payslip-${stamp}`, body: "I can't find it.", team_id: it, priority: "normal" } });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    const number = t.body.ticket.number as number;
    tickets.push(number);
    await expect.poll(async () => (await api(page, `/api/helpdesk/tickets/${number}`)).body.ticket.team_id).toBe(payroll);
    await page.reload();
    await slow(row.getByTestId("rule-runs")).toContainText("Ran once in the last 7 days");
    await expect(row.getByTestId("rule-runs").getByRole("link", { name: `#${number}` })).toHaveAttribute("href", `/desk/tickets/${number}`);
    await expect(row.getByTestId("rule-couldnt")).toContainText(`couldn't assign it to Jon Berg: they aren't in Payroll ${stamp}`);
    await row.scrollIntoViewIfNeeded();
    await shot(page, "rule-list");
    await page.goto(`/desk/tickets/${number}`);
    await slow(page.getByText(/couldn't assign it to Jon Berg: they aren't in Payroll/)).toBeVisible();
    await shot(page, "ticket-rule-said-so");
  });
});
