import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { ADMIN, login, api } from "./helpers";

// Checklists (1.19.2, agent W3; mock-ups c1 and c2). Desk settings →
// Checklists: a new checklist with a required item and an item owned by a
// team and due in business days. On a ticket: Add a checklist from the side
// card, the card with its progress, Solve refused while the required item is
// open (the message names it), ticking (on the timeline), then Solve works.
// The workflow builder's Task step offers the checklist. CI's community
// build asserts the licence gate; the licensed flow runs on the EE rig and
// skips itself on 402. Everything it makes (a team, a template, a workflow,
// tickets) is its own and is deleted afterwards.
//
// 1.20.14: a checklist drafted by Claude (saved as Claude in the desk's "Save
// as draft" does) waits in the library as "Draft from Claude": the editor
// shows the draft strip, the ticket's picker doesn't offer it, Publish makes
// it live. Changes Claude proposed to a live checklist ("Changes from
// Claude") are discarded, leaving the live one as it was.
//
// E2E_SHOTS=<dir> also saves light screenshots at 1440 of both screens.

const slow = expect.configure({ timeout: 60_000 });
const SHOTS = process.env.E2E_SHOTS ?? "";

async function licensed(page: Page): Promise<boolean> {
  return (await api(page, "/api/helpdesk/admin/checklists")).status !== 402;
}

test("checklists: the licence gate holds in the community build", async ({ page }) => {
  await login(page, ADMIN);
  test.skip(await licensed(page), "the helpdesk is licensed here; the gate is not shown");
  expect((await api(page, "/api/helpdesk/admin/checklists")).status).toBe(402);
  expect((await api(page, "/api/helpdesk/checklists")).status).toBe(402);
});

test.describe("checklists (licensed)", () => {
  const stamp = Date.now().toString(36);
  const teamName = `E2E Checklists ${stamp}`;
  const name = `Leaver: IT ${stamp}`;
  let teamId = 0;
  const tickets: number[] = [];
  const workflows: number[] = [];

  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    test.skip(!(await licensed(page)), "helpdesk is not licensed in this build; the EE rig runs the flow");
    if (!teamId) {
      const team = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: teamName, icon: "monitor", members: [] } });
      expect(team.status, JSON.stringify(team.body)).toBe(201);
      teamId = team.body.team.id;
    }
  });

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ADMIN);
    for (const n of new Set(tickets)) await api(page, `/api/helpdesk/tickets/${n}`, { method: "DELETE" });
    for (const id of workflows) await api(page, `/api/helpdesk/admin/workflows/${id}`, { method: "DELETE" });
    const list = await api(page, "/api/helpdesk/admin/checklists");
    for (const t of list.body?.templates ?? []) if (String(t.name).includes(stamp)) await api(page, `/api/helpdesk/admin/checklists/${t.id}`, { method: "DELETE" });
    if (teamId) await api(page, `/api/helpdesk/admin/teams/${teamId}`, { method: "DELETE" });
    await page.close();
  });

  test("a checklist in Desk settings, on a ticket, blocking Solve until its required item is ticked", async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Desk settings → Checklists: a new checklist.
    await page.goto("/desk/settings/checklists");
    // 1.20.13: a tab under its section's h1; the tab's own title is an h2.
    await slow(page.getByRole("heading", { level: 2, name: "Checklists" })).toBeVisible({ timeout: 60_000 });
    await slow(page.getByRole("link", { name: /^Checklists/ })).toHaveAttribute("aria-current", "page");
    const editor = page.locator("#checklist-editor");
    // The busy dev rig may still be hydrating: click until the editor opens.
    await expect(async () => {
      await page.getByRole("button", { name: "New checklist" }).first().click();
      await expect(editor.getByRole("heading", { name: "New checklist" })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    await editor.getByLabel("Name").fill(name);
    await editor.getByRole("textbox", { name: "Item 1", exact: true }).fill("Disable sign-in on the leaving date");
    await editor.getByRole("button", { name: "Settings for Disable sign-in on the leaving date" }).click();
    await page.getByRole("switch", { name: "Required" }).click();
    await page.keyboard.press("Escape");
    await expect(editor.getByText("Required", { exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Add item" }).click();
    await editor.getByRole("textbox", { name: "Item 2", exact: true }).fill("Collect the laptop and badge");
    await editor.getByRole("button", { name: "Settings for Collect the laptop and badge" }).click();
    await page.getByRole("combobox", { name: /^Owner team/ }).selectOption({ label: teamName });
    await page.getByRole("combobox", { name: /^Due/ }).selectOption({ label: "Due in 2 business days" });
    await page.keyboard.press("Escape");
    await editor.getByRole("button", { name: "Add item" }).click();
    await editor.getByRole("textbox", { name: "Item 3", exact: true }).fill("Wipe the laptop");
    // Reorder from the keyboard path: the grip's menu.
    await editor.getByRole("button", { name: "Move Wipe the laptop", exact: true }).click();
    await page.getByRole("menuitem", { name: "Move up" }).click();
    await expect(editor.getByRole("textbox", { name: "Item 2", exact: true })).toHaveValue("Wipe the laptop");
    // Wait on the response, not the toast: on the shared rig another agent's edit can reload the page.
    const [created] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/helpdesk/admin/checklists") && r.request().method() === "POST", { timeout: 120_000 }),
      editor.getByRole("button", { name: "Create checklist" }).click(),
    ]);
    expect(created.status()).toBe(201);
    const row = page.getByRole("row").filter({ hasText: name });
    await slow(row).toContainText("Nothing (added by hand)");
    // The row's own button; its More menu is the other one (1.40.0).
    await expect(row.getByRole("button").first()).toHaveAttribute("aria-current", "true");
    await expect(page.locator("#checklist-editor").getByRole("heading", { name: `Editing · ${name}` })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/settings-checklists-1440-light.png`, fullPage: true });

    // A ticket: Add a checklist from the side card.
    const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `Leaver Sam Park ${stamp}`, body: "Sam leaves on Friday.", team_id: teamId, priority: "normal" } });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    const number = t.body.ticket.number as number;
    tickets.push(number);
    await page.goto(`/desk/tickets/${number}`);
    const side = page.getByTestId("checklists-side");
    await slow(side).toBeVisible({ timeout: 60_000 });
    await side.getByRole("button", { name: "Add a checklist" }).click();
    const [added] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith(`/api/helpdesk/tickets/${number}/checklists`) && r.request().method() === "POST", { timeout: 120_000 }),
      page.getByRole("menuitemradio", { name: new RegExp(name) }).click(),
    ]);
    expect(added.status()).toBe(201);
    const card = page.getByRole("region", { name })
      .or(page.locator("section").filter({ has: page.getByRole("heading", { name }) }))
      .first();
    await slow(card).toContainText("0 of 3");
    await expect(side).toContainText("0/3");
    await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    const laptop = card.getByTestId("checklist-item").filter({ hasText: "Collect the laptop and badge" });
    await expect(laptop).toContainText(teamName);
    await expect(laptop).toContainText("due ");

    // Solve is refused while the required item is open; the message names it.
    const [refused] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith(`/api/helpdesk/tickets/${number}`) && r.request().method() === "PATCH", { timeout: 120_000 }),
      page.getByRole("button", { name: "Solve", exact: true }).click(),
    ]);
    expect(refused.status()).toBe(409);
    await slow(page.getByText(`Finish the required checklist items first: "Disable sign-in on the leaving date".`).first()).toBeVisible();
    expect((await api(page, `/api/helpdesk/tickets/${number}`)).body.ticket.status).toBe("new");

    // Tick it: progress, the timeline, then Solve works.
    await card.getByRole("checkbox", { name: /Disable sign-in on the leaving date/ }).check();
    await slow(card).toContainText("1 of 3");
    // 1.43.0: the short card shows what is next; the ticked item is among all of them, folded.
    await expect(card.getByRole("checkbox", { name: /Disable sign-in on the leaving date/ })).toHaveCount(0);
    await card.getByRole("button", { name: "Show all 3" }).click();
    await card.getByRole("button", { name: "Show 1 finished" }).click();
    await expect(card.getByRole("checkbox", { name: /Disable sign-in on the leaving date/ })).toBeChecked();
    await expect(side).toContainText("1/3");
    await slow(page.getByText(/ticked "Disable sign-in on the leaving date"/).first()).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ticket-checklist-1440-light.png`, fullPage: false });
    const [solved] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith(`/api/helpdesk/tickets/${number}`) && r.request().method() === "PATCH", { timeout: 120_000 }),
      page.getByRole("button", { name: "Solve", exact: true }).click(),
    ]);
    expect(solved.status()).toBe(200);
    // The desk may move on to the next ticket after a solve: read from a page that stays put.
    const probe = await page.context().newPage();
    await probe.goto("/desk/settings/checklists");
    expect((await api(probe, `/api/helpdesk/tickets/${number}`)).body.ticket.status).toBe("solved");

    // Requesters never read checklists: the route is agents-only and the timeline lines are internal.
    const mine = await api(probe, `/api/helpdesk/requests/${number}`);
    expect(JSON.stringify(mine.body ?? {})).not.toContain("ticked");
    await probe.close();
  });

  test("a team that asks for time: a blocked Solve keeps the timer running and asks nothing", async ({ page }) => {
    test.setTimeout(240_000);
    const set = await api(page, `/api/helpdesk/admin/teams/${teamId}/time`, { method: "PATCH", body: { ask_time_on_solve: true } });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    const made = await api(page, "/api/helpdesk/admin/checklists", { method: "POST", body: { name: `Timer guard ${stamp}`, items: [{ title: "Confirm the restore", required: true }] } });
    expect(made.status).toBe(201);
    const t = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: `Timer guard ${stamp}`, body: "From the checklist spec.", team_id: teamId, priority: "normal" } });
    expect(t.status).toBe(201);
    const number = t.body.ticket.number as number;
    tickets.push(number);
    expect((await api(page, `/api/helpdesk/tickets/${number}/checklists`, { method: "POST", body: { template_id: made.body.template.id } })).status).toBe(201);
    const mine = await api(page, "/api/helpdesk/time/timer");
    if (mine.body?.timer) await api(page, `/api/helpdesk/tickets/${mine.body.timer.ticket_number}/time/timer`, { method: "DELETE", body: {} });
    expect((await api(page, `/api/helpdesk/tickets/${number}/time/timer`, { method: "POST", body: {} })).status).toBe(200);
    try {
      await page.goto(`/desk/tickets/${number}`);
      await slow(page.getByTestId("ticket-checklists")).toBeVisible({ timeout: 60_000 });
      await page.getByRole("button", { name: "Solve", exact: true }).click();
      await slow(page.getByText(`Finish the required checklist items first: "Confirm the restore".`).first()).toBeVisible();
      await expect(page.getByRole("dialog", { name: /Log your time/ })).toHaveCount(0);
      const timer = await api(page, "/api/helpdesk/time/timer");
      expect(timer.body?.timer?.ticket_number, "the timer still runs here").toBe(number);
      expect((await api(page, `/api/helpdesk/tickets/${number}`)).body.ticket.status).toBe("new");
    } finally {
      await api(page, `/api/helpdesk/tickets/${number}/time/timer`, { method: "DELETE", body: {} });
      await api(page, `/api/helpdesk/admin/teams/${teamId}/time`, { method: "PATCH", body: { ask_time_on_solve: false } });
    }
  });

  test("the workflow builder's Task step adds a checklist", async ({ page }) => {
    test.setTimeout(240_000);
    const list = await api(page, "/api/helpdesk/admin/checklists");
    let tpl = (list.body.templates as { id: number; name: string }[]).find((x) => x.name === name);
    if (!tpl) {
      const made = await api(page, "/api/helpdesk/admin/checklists", { method: "POST", body: { name, items: [{ title: "Disable sign-in", required: true }] } });
      expect(made.status).toBe(201);
      tpl = made.body.template;
    }
    const wf = await api(page, "/api/helpdesk/admin/workflows", {
      method: "POST",
      body: { title: `E2E Checklist flow ${stamp}`, definition: { trigger: {}, steps: [{ key: "accounts", kind: "task", title: "Accounts and devices", team_id: teamId }] } },
    });
    expect(wf.status, JSON.stringify(wf.body)).toBe(201);
    const id = wf.body.workflow.id as number;
    const slug = wf.body.workflow.slug as string;
    workflows.push(id);
    await page.goto(`/desk/workflows/${slug}`);
    const settings = page.getByRole("button", { name: "Settings of Accounts and devices" });
    await slow(settings).toBeVisible({ timeout: 60_000 });
    await settings.click();
    const section = page.getByRole("region", { name: "Checklists", exact: true });
    await slow(section.getByRole("button", { name: "Add checklist" })).toBeVisible();
    await section.getByRole("button", { name: "Add checklist" }).click();
    await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
    await expect(section).toContainText(name);
    await page.getByRole("button", { name: "Save draft" }).click();
    await slow(page.getByText("Draft saved.")).toBeVisible();
    const back = await api(page, `/api/helpdesk/admin/workflows/${id}`);
    const steps = (back.body.workflow ?? back.body).draft?.steps ?? [];
    expect(steps[0]?.checklist_ids).toEqual([tpl!.id]);
  });

  test("drafts from Claude: reviewed and published, or discarded, in Desk settings", async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const draftName = `Starter kit ${stamp}`;
    // The drafts are saved as the Claude connector saves them (hd_draft_checklist): straight into the
    // library row, unpublished, and (below) as changes beside a published checklist. Save as draft on
    // a Claude in the desk card is covered by helpdesk-claude-desk.spec.
    const db = new Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e" });
    await db.connect();
    const items = [{ key: "i1", title: "Order a laptop", required: true }, { key: "i2", title: "Create the accounts" }, { key: "i3", title: "Book a welcome call", due_days: 2 }];
    const id = (
      await db.query(
        "INSERT INTO hd_checklist_templates (name, items, published, draft_by_name, draft_at, draft_via) VALUES ($1, $2, 0, 'E2E Claude', now(), 'mcp') RETURNING id",
        [draftName, JSON.stringify(items)]
      )
    ).rows[0].id as number;
    // Not offered to agents while it is a draft.
    const lib = await api(page, "/api/helpdesk/checklists");
    expect((lib.body.templates as { id: number }[]).some((x) => x.id === id)).toBe(false);

    await page.goto(`/desk/settings/checklists?id=${id}`);
    // 1.20.13: Checklists is a tab of Forms and fields; the tab's own heading is level 2.
    await slow(page.getByRole("heading", { level: 2, name: "Checklists" })).toBeVisible({ timeout: 60_000 });
    const row = page.getByRole("row").filter({ hasText: draftName });
    await slow(row.getByText("Draft from Claude", { exact: true })).toBeVisible();
    const editor = page.locator("#checklist-editor");
    await slow(editor.getByRole("heading", { name: `Draft · ${draftName}` })).toBeVisible();
    const strip = editor.getByRole("region", { name: "Draft from Claude" });
    await expect(strip).toBeVisible();
    await expect(strip).toContainText("not published");
    await expect(strip).toContainText("Nobody can add it to a ticket");
    await expect(editor.getByRole("textbox", { name: "Item 3", exact: true })).toHaveValue("Book a welcome call");
    await expect(editor.getByRole("button", { name: "Discard draft" })).toBeVisible();
    await expect(editor.getByRole("button", { name: "Save draft" })).toBeVisible();
    await editor.getByRole("textbox", { name: "Item 2", exact: true }).fill("Create the accounts and the mailbox");
    await editor.getByRole("button", { name: "Publish checklist" }).click();
    await slow(page.getByText("Checklist published. Agents can add it now.")).toBeVisible();
    await expect(row.getByText("Draft from Claude", { exact: true })).toHaveCount(0);
    await expect(editor.getByRole("region", { name: "Draft from Claude" })).toHaveCount(0);
    const live = await api(page, "/api/helpdesk/checklists");
    expect((live.body.templates as { id: number; items: number }[]).find((x) => x.id === id)?.items).toBe(3);

    // Changes proposed to the live checklist, then discarded.
    await db.query("UPDATE hd_checklist_templates SET draft = $2, draft_by_name = 'E2E Claude', draft_at = now(), draft_via = 'mcp' WHERE id = $1", [
      id,
      JSON.stringify({ name: draftName, items: [{ key: "i1", title: "Order a laptop", required: true }], request_type_ids: [] }),
    ]);
    await db.end();
    await page.reload();
    await slow(row.getByText("Changes from Claude", { exact: true })).toBeVisible({ timeout: 60_000 });
    const changed = page.locator("#checklist-editor").getByRole("region", { name: "Draft from Claude" });
    await expect(changed).toContainText("Changes from Claude");
    await expect(page.locator("#checklist-editor").getByRole("textbox", { name: "Item 2", exact: true })).toHaveCount(0);
    await page.locator("#checklist-editor").getByRole("button", { name: "Discard changes" }).click();
    await slow(page.getByText("Changes discarded. The published checklist is unchanged.")).toBeVisible();
    await expect(row.getByText("Changes from Claude", { exact: true })).toHaveCount(0);
    await expect(page.locator("#checklist-editor").getByRole("textbox", { name: "Item 3", exact: true })).toHaveValue("Book a welcome call");
  });
});
