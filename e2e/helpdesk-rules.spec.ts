import { mkdir } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { ADMIN, api, ensureUser, login, showWholeConversation } from "./helpers";
import { add, chip, newRule, panel, ruleRow } from "./rule-page";

// Desk settings → Rules (1.44.0): every rule on one page, written as a plain
// sentence. A recipe filled in from the keyboard, tried on a ticket before it
// is on, then run; the ticket says why; two rules that disagree say so; an
// assignment rule sits in its own part of the same list; a team lead reads
// the rules of their team and can change none.
// Licensed rig only. Every rule looks for this file's own word, since other
// files run beside it on the same database, and it opens three tickets in all.
//
// E2E_SHOTS=<dir> saves pictures.

const slow = expect.configure({ timeout: 60_000 });
const SHOTS = process.env.E2E_SHOTS ?? "";

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const licensed = async (page: Page) => (await api(page, "/api/helpdesk/admin/rules")).status !== 402;

test("rules: the licence gate holds in the community build", async ({ page }) => {
  await login(page, ADMIN);
  test.skip(await licensed(page), "the helpdesk is licensed here");
  expect((await api(page, "/api/helpdesk/admin/rules")).status).toBe(402);
});

test.describe.serial("rules (licensed)", () => {
  const stamp = Date.now().toString(36);
  const WORD = `zqpay${stamp}`;
  const LEAD = { username: "e2e_rules_lead", password: "E2eRulesLead!12345" };
  const IT = `E2E Rules IT ${stamp}`;
  const HR = `E2E Rules HR ${stamp}`;
  const FIRST = `Pay questions ${stamp}`;
  const SECOND = `Pay questions wait ${stamp}`;
  const OWNER = `Pay owner ${stamp}`;
  const LIST = `Laptop return ${stamp}`;
  const LEAVER = `zqleave${stamp}`;
  let it = 0;
  let hr = 0;
  let lead = 0;
  let before = 0;
  let list = 0;
  const tickets: number[] = [];

  const open = async (page: Page, subject: string) => {
    const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject, body: "The one from last month.", team_id: it, priority: "normal" } });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    tickets.push(t.body.ticket.number);
    return t.body.ticket.number as number;
  };

  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    test.skip(!(await licensed(page)), "helpdesk is not licensed in this build; the EE rig runs the flow");
    if (it) return;
    await ensureUser(page, LEAD, "viewer", "Robin Vale E2E");
    lead = ((await api(page, "/api/users/mentionable")).body.users as { id: number; username: string }[]).find((u) => u.username === LEAD.username)!.id;
    const role = await api(page, "/api/helpdesk/admin/agents", { method: "POST", body: { user_id: lead, role: "team_lead" } });
    expect([201, 400, 409], JSON.stringify(role.body)).toContain(role.status);
    for (const [name, members] of [[IT, []], [HR, [{ user_id: lead, role: "lead" }]]] as const) {
      const t = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name, icon: "monitor", members } });
      expect(t.status, JSON.stringify(t.body)).toBe(201);
      if (name === IT) it = t.body.team.id;
      else hr = t.body.team.id;
    }
    before = await open(page, `Where is my ${WORD} slip`);
  });

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ADMIN);
    for (const r of ((await api(page, "/api/helpdesk/admin/rules")).body.rules ?? []) as { name: string; kind: string; id: number }[]) {
      if (r.name.includes(stamp)) await api(page, `/api/helpdesk/admin/${r.kind === "automation" ? "automations" : "assignment/rules"}/${r.id}`, { method: "DELETE" });
    }
    if (list) await api(page, `/api/helpdesk/admin/checklists/${list}`, { method: "DELETE" });
    for (const n of tickets) await api(page, `/api/helpdesk/tickets/${n}`, { method: "DELETE" });
    for (const id of [it, hr]) if (id) await api(page, `/api/helpdesk/admin/teams/${id}`, { method: "DELETE" });
    if (lead) await api(page, `/api/helpdesk/admin/agents/${lead}`, { method: "DELETE" });
    await page.close();
  });

  test("a recipe is filled in from the keyboard, tried on a ticket, and runs once it is on", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/desk/settings/rules/new");
    await slow(page.getByTestId("rule-recipes").getByRole("button", { name: /^Send a word to a team/ })).toBeVisible({ timeout: 120_000 });
    await page.getByRole("button", { name: /^Send a word to a team/ }).click();
    // What the recipe leaves open is open, with the cursor in it.
    await expect(panel(page).getByLabel("Words or phrases")).toBeFocused();
    await page.keyboard.type(WORD);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    const says = chip(page, `Subject or message says “${WORD}”`);
    await expect(says).toBeFocused();
    await chip(page, "Move to a team…").focus();
    await page.keyboard.press("Enter");
    await expect(panel(page).getByRole("combobox", { name: "Team" })).toBeFocused();
    await panel(page).getByRole("combobox", { name: "Team" }).selectOption({ label: HR });
    await expect(chip(page, `Give to ${HR}, in turn`)).toBeVisible();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill(FIRST);

    // Tried on a ticket before it runs: each condition answered, and what would change.
    await page.getByLabel("Or on one ticket").fill(String(before));
    await page.getByRole("button", { name: "Check this ticket" }).click();
    const answer = page.getByTestId("rule-try");
    await slow(answer).toContainText("meets this rule");
    await expect(answer).toContainText(`${IT} → ${HR}`);
    await shot(page, "rule-writing");
    expect((await api(page, `/api/helpdesk/tickets/${before}`)).body.ticket.team_id).toBe(it);

    await page.getByRole("button", { name: "Save and turn on" }).click();
    await slow(page.getByText("Rule saved. It's on.")).toBeVisible();
    await expect(page).toHaveURL(/\/desk\/settings\/rules\/a\d+$/);
    await slow(page.getByRole("button", { name: "Turn off" })).toBeVisible();

    const number = await open(page, `My ${WORD} is short`);
    await expect.poll(async () => (await api(page, `/api/helpdesk/tickets/${number}`)).body.ticket.team_id).toBe(hr);
    await page.goto("/desk/settings/rules");
    const row = ruleRow(page, FIRST);
    await slow(row.getByTestId("rule-runs")).toContainText("Ran once in the last 7 days", { timeout: 60_000 });
    await expect(row.getByTestId("rule-words")).toContainText(`When a ticket is created, if it mentions "${WORD}", then move it to ${HR}`);

    // The ticket says which rule did it, and the way to it.
    await page.goto(`/desk/tickets/${number}`);
    await showWholeConversation(page);
    const line = page.getByTestId("activity-line").filter({ hasText: FIRST }).first();
    await slow(line).toBeVisible();
    await line.getByTestId("why").click();
    const why = line.getByTestId("why-answer");
    await slow(why).toContainText(`It matched because it mentions "${WORD}"`);
    await expect(why.getByRole("link", { name: FIRST })).toHaveAttribute("href", /\/desk\/settings\/rules\/a\d+$/);
    await shot(page, "ticket-why");
    await page.goto((await why.getByRole("link", { name: FIRST }).getAttribute("href"))!);
    await slow(page.getByTestId("rule-history")).toContainText(`#${number}`);
  });

  test("two rules that disagree say so, and an assignment rule has its own part of the list", async ({ page }) => {
    test.setTimeout(240_000);
    await newRule(page, SECOND);
    await (await add(page, "condition", "Subject")).getByLabel("Words or phrases").fill(WORD);
    await (await add(page, "action", "Move to a team")).getByRole("combobox", { name: "Team" }).selectOption({ label: IT });
    // Said while it is written: the first rule moves the same tickets somewhere else.
    await slow(page.getByTestId("rule-disagrees")).toContainText(`“${FIRST}” sets`);
    // It would move a ticket somebody already gave a team, and says so; one press and it only takes those with none,
    // so there is nothing left to disagree about.
    await page.getByTestId("rule-moves-picked").getByRole("button", { name: "Only when no team is set" }).click();
    await expect(chip(page, "No team is set")).toBeVisible();
    await expect(page.getByTestId("rule-moves-picked")).toHaveCount(0);
    await slow(page.getByTestId("rule-disagrees")).toHaveCount(0);
    await add(page, "action", "Stop here");
    await page.getByRole("button", { name: "Save, keep off" }).click();
    await slow(page.getByText("It's off: turn it on when you're ready.")).toBeVisible();

    await newRule(page, OWNER);
    await chip(page, "A ticket is created").click();
    await panel(page).getByRole("combobox", { name: "When" }).selectOption({ label: "A ticket is created, and needs an owner" });
    await (await add(page, "condition", "Subject")).getByLabel("Words or phrases").fill(WORD);
    await page.getByRole("button", { name: "Save, keep off" }).click();
    await slow(page).toHaveURL(/\/desk\/settings\/rules\/r\d+$/);

    await page.goto("/desk/settings/rules");
    const who = page.getByRole("region", { name: "Who gets a new ticket" });
    await slow(who.getByRole("link", { name: OWNER, exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Everything else" }).locator("[data-rule]").filter({ has: page.getByRole("link", { name: SECOND, exact: true }) })).toContainText("Off");
    await shot(page, "rules-list");
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/desk/settings/rules", new URL((await ruleRow(page, FIRST).getByRole("link", { name: FIRST, exact: true }).getAttribute("href"))!, "http://x").pathname]) {
      await page.goto(path);
      await slow(page.getByText(FIRST).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
      await shot(page, `phone${path.replace(/\W+/g, "-")}`);
    }
  });

  test("a rule adds a checklist, and a ticket it adds one to shows it once", async ({ page }) => {
    test.setTimeout(240_000);
    const made = await api(page, "/api/helpdesk/admin/checklists", { method: "POST", body: { name: LIST, items: [{ title: "Collect the laptop", required: true }, { title: "Wipe it" }] } });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    list = made.body.template.id;
    await newRule(page, `Leaver ${stamp}`);
    await (await add(page, "condition", "Subject")).getByLabel("Words or phrases").fill(LEAVER);
    const lists = await add(page, "action", "Add checklists");
    await lists.getByRole("button", { name: /^Add (a )?checklist/ }).click();
    await page.getByRole("menuitemradio", { name: new RegExp(LIST) }).click();
    await expect(chip(page, `Add checklist “${LIST}”`)).toBeVisible();
    await shot(page, "rule-checklist");

    // A ticket's number only: what isn't one is said before anything is asked.
    await page.getByLabel("Or on one ticket").fill("nine");
    await page.getByRole("button", { name: "Check this ticket" }).click();
    await expect(page.getByText("Write a ticket's number, like 1047 or 1047-2.")).toBeVisible();

    await page.getByRole("button", { name: "Save and turn on" }).click();
    await slow(page.getByText("Rule saved. It's on.")).toBeVisible();
    const number = await open(page, `Our ${LEAVER} on Friday`);
    await page.goto(`/desk/tickets/${number}`);
    await slow(page.getByText("Collect the laptop").first()).toBeVisible();
    await shot(page, "ticket-checklist");
    // In use: it can't be deleted until the rule lets go of it.
    const del = await api(page, `/api/helpdesk/admin/checklists/${list}`, { method: "DELETE" });
    expect(del.status).toBe(409);
    expect(del.body.error).toContain(`Leaver ${stamp}`);
  });

  test("a team lead reads the rules that touch their team, and can change none", async ({ page }) => {
    test.setTimeout(240_000);
    await page.context().clearCookies();
    await login(page, LEAD);
    await page.goto("/desk/settings/rules");
    await slow(page.getByText("You can look, not change.")).toBeVisible({ timeout: 60_000 });
    const row = ruleRow(page, FIRST);
    await slow(row).toBeVisible();
    await expect(row.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "New rule" })).toHaveCount(0);
    await row.getByRole("link", { name: FIRST, exact: true }).click();
    await slow(page.getByTestId("rule-to-read")).toContainText(`Move it to ${HR}`);
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
    await shot(page, "lead-reads");
    const id = Number(/a(\d+)$/.exec(new URL(page.url()).pathname)![1]);
    expect((await api(page, `/api/helpdesk/admin/automations/${id}`, { method: "PATCH", body: { active: 0 } })).status).toBe(403);
  });
});
