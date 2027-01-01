import { test, expect, type Browser, type Page } from "@playwright/test";
import { ADMIN, api, ensureUser, login } from "./helpers";

// Start a workflow on the desk with no ticket first (1.41.0,
// lib/helpdesk/workflow-desk-start, workflow-starters). Licensed only (the
// EE rig); skips itself on 402.
//   no list      the admin's window says only desk Admins can start one, with
//                Choose groups to Desk settings → Workflows; Nico (Newbie)
//                sees no button
//   settings     a group is chosen and saved; the page says how many of its
//                people can't open the desk
//   Nico         the queue's button and W open the window: search, Enter
//                picks; a workflow with no questions asks for a title; closed
//                and opened again it is as it was; started, the request opens
//   another team a workflow with questions for another team, for someone
//                else: Nico lands on the read-only request, "you started it",
//                and finds it again under Started by you
//   refusal      out of the group with the window open: told so, text kept
//   phone        the window fits 390px with nothing off the side
//   Ctrl K       CompassDocs' Start a workflow opens the desk with the window

const NICO = { username: "e2e_hd_ds_nico", password: "E2eNicoNewbie!12345" };
const ROSA = { username: "e2e_hd_ds_rosa", password: "E2eRosaOutside!12345" };
const see = expect.configure({ timeout: 30_000 });
const LIST = "/api/helpdesk/admin/workflow-starters";

async function pageFor(browser: Browser, who: { username: string; password: string }, width = 1440): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
  await login(page, who);
  return page;
}
const windowOf = (page: Page) => page.getByRole("dialog", { name: "Start a workflow" });
/** The button, pressed until the window is there: a busy dev rig may still be hydrating the page. */
async function openWindow(page: Page) {
  await expect(async () => {
    if (!(await windowOf(page).isVisible())) await page.getByRole("button", { name: "Start a workflow" }).click({ timeout: 5_000 });
    await expect(windowOf(page)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
}

test.describe("start a workflow on the desk with no ticket (licensed)", () => {
  test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 60_000 });
  const stamp = Date.now().toString(36);
  const made: { teams: number[]; types: number[]; workflows: number[]; agents: number[]; group: number; before: number[] | null } = { teams: [], types: [], workflows: [], agents: [], group: 0, before: null };

  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    test.skip((await api(page, "/api/helpdesk/counts")).status === 402, "helpdesk is not licensed in this build; the EE rig runs the flow");
  });

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ADMIN);
    if (made.before) await api(page, LIST, { method: "PUT", body: { group_ids: made.before } });
    for (const id of made.types) await api(page, `/api/helpdesk/admin/request-types/${id}`, { method: "DELETE" });
    for (const id of made.workflows) await api(page, `/api/helpdesk/admin/workflows/${id}`, { method: "DELETE" });
    for (const id of made.agents) await api(page, `/api/helpdesk/admin/agents/${id}`, { method: "DELETE" });
    for (const id of made.teams) await api(page, `/api/helpdesk/admin/teams/${id}`, { method: "DELETE" });
    if (made.group) await api(page, `/api/admin/groups/${made.group}`, { method: "DELETE" });
    await page.close();
  });

  test("the list, the window, another team's request, a refusal, a phone and Ctrl K", async ({ page, browser }) => {
    test.setTimeout(480_000);
    await ensureUser(page, NICO, "viewer", "Nico Newbie");
    await ensureUser(page, ROSA, "viewer", "Rosa Outsider");
    const users = (await api(page, "/api/users/mentionable")).body.users as { id: number; username: string }[];
    const [nico, rosa] = [NICO, ROSA].map((u) => users.find((x) => x.username === u.username)!.id);
    const team = async (name: string) => {
      const r = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `${name} ${stamp}`, icon: "monitor", members: [] } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      made.teams.push(r.body.team.id);
      return r.body.team.id as number;
    };
    const [mine, theirs] = [await team("E2E Front desk"), await team("E2E People")];
    await api(page, `/api/helpdesk/admin/agents/${nico}`, { method: "DELETE" });
    made.agents.push(nico);
    expect((await api(page, "/api/helpdesk/admin/agents", { method: "POST", body: { user_id: nico, role: "newbie", team_ids: [mine] } })).status).toBe(201);
    const group = await api(page, "/api/admin/groups", { method: "POST", body: { name: `E2E Starters ${stamp}` } });
    made.group = group.body.group?.id ?? group.body.id;
    for (const id of [nico, rosa]) expect((await api(page, `/api/admin/groups/${made.group}`, { method: "PATCH", body: { addUserId: id } })).status).toBe(200);
    const flow = async (title: string, description: string) => {
      const wf = await api(page, "/api/helpdesk/admin/workflows", {
        method: "POST",
        body: { title, description, definition: { trigger: {}, steps: [{ key: "w", kind: "wait", title: "Give it a day", until: { after_hours: 24 } }] } },
      });
      expect(wf.status, JSON.stringify(wf.body)).toBe(201);
      const id = wf.body.workflow.id as number;
      made.workflows.push(id);
      // Every desk department's, so Nico's team sees it whatever department it is in.
      await api(page, `/api/helpdesk/admin/workflows/${id}`, { method: "PATCH", body: { desk_department_id: null } });
      expect((await api(page, `/api/helpdesk/admin/workflows/${id}/publish`, { method: "POST" })).status).toBe(200);
      return id;
    };
    await flow(`Office move ${stamp}`, "Desks, access and signs for a team that moves.");
    const starter = await flow(`New starter ${stamp}`, "Everything a new person needs on day one.");
    const rt = await api(page, "/api/helpdesk/admin/request-types", {
      method: "POST",
      body: { title: `New starter form ${stamp}`, description: "Everything a new person needs on day one.", team_id: theirs, workflow_id: starter, desk_department_id: null, form: [{ key: "who", label: "New person's name", type: "text", required: true }] },
    });
    expect([200, 201], JSON.stringify(rt.body)).toContain(rt.status);
    made.types.push(Number(rt.body?.request_type?.id ?? rt.body?.id));
    made.before = (await api(page, LIST)).body.group_ids;
    await api(page, LIST, { method: "PUT", body: { group_ids: [] } });

    // --- No list: desk Admins only, with the way to choose ------------------------------------
    const nicoPage = await pageFor(browser, NICO);
    await nicoPage.goto("/desk");
    await see(nicoPage.getByRole("button", { name: "New ticket" })).toBeVisible({ timeout: 90_000 });
    await expect(nicoPage.getByRole("button", { name: "Start a workflow" })).toHaveCount(0);

    await page.goto("/desk");
    await openWindow(page);
    await see(windowOf(page)).toContainText("Only desk Admins can start one here so far.");
    await windowOf(page).getByRole("link", { name: "Choose groups" }).click();
    await page.waitForURL("**/desk/settings/workflows**");
    const card = page.locator("#workflow-starters");
    await card.getByRole("combobox", { name: "Groups that can start workflows" }).fill(`E2E Starters ${stamp}`);
    await page.getByRole("option", { name: new RegExp(`E2E Starters ${stamp}`) }).click();
    await see(card).toContainText(`1 of the 2 people in E2E Starters ${stamp} can't open the desk`);
    await page.getByRole("button", { name: /^Save/ }).click();
    await see(card).toContainText("Starting one from a ticket, New ticket and Claude's suggestions follow this list too.");

    // --- Nico: the button and the key ----------------------------------------------------------
    await nicoPage.reload();
    await see(nicoPage.getByRole("button", { name: "Start a workflow" })).toBeVisible();
    await nicoPage.keyboard.press("w");
    const win = windowOf(nicoPage);
    const search = win.getByRole("combobox", { name: "Search workflows" });
    await see(search).toBeFocused();
    await search.fill(`office ${stamp}`);
    await expect(win.getByRole("option")).toHaveCount(1);
    await search.press("Enter");
    await see(win.getByLabel("Title")).toBeFocused();
    await win.getByRole("button", { name: "Start", exact: true }).click();
    await see(win).toContainText("Give it a title.");
    await win.getByLabel("Title").fill(`Floor 3 ${stamp}`);
    await nicoPage.keyboard.press("Escape");
    await expect(win).toHaveCount(0);
    await openWindow(nicoPage);
    await see(win.getByLabel("Title")).toHaveValue(`Floor 3 ${stamp}`);
    await see(win).toContainText("This is the one you hadn't started.");
    await win.getByRole("button", { name: "Start", exact: true }).dblclick();
    await nicoPage.waitForURL(/\/desk\/tickets\/\d+/);
    await see(nicoPage.getByRole("heading", { level: 2, name: new RegExp(`Floor 3 ${stamp}`) })).toBeVisible({ timeout: 90_000 });
    await see(nicoPage.getByText(`Workflow started by Nico Newbie: Office move ${stamp} (version 1)`)).toBeVisible();
    const found = await api(page, `/api/helpdesk/tickets?view=all&q=${encodeURIComponent(`Floor 3 ${stamp}`)}`);
    expect(found.body.total, "a double press starts one").toBe(1);

    // --- Another team's, for someone else -------------------------------------------------------
    await openWindow(nicoPage);
    await win.getByRole("combobox", { name: "Search workflows" }).fill(`starter form ${stamp}`);
    await win.getByRole("option").first().click();
    await see(win).toContainText(`goes to E2E People ${stamp}`);
    await win.getByRole("button", { name: "Change who it's for" }).click();
    await win.getByRole("combobox", { name: "Who it's for" }).fill("Rosa");
    await nicoPage.getByRole("option", { name: /Rosa Outsider/ }).first().click();
    await win.getByRole("button", { name: "Start", exact: true }).click();
    await see(win).toContainText("This is needed.");
    await win.getByLabel("New person's name").fill("Lee Park");

    // Out of the group with the window open: told so, and nothing typed is lost.
    await api(page, `/api/admin/groups/${made.group}`, { method: "PATCH", body: { removeUserId: nico } });
    await win.getByRole("button", { name: "Start", exact: true }).click();
    await see(win.getByRole("alert")).toHaveText(/not in a group that can start/);
    await expect(win.getByLabel("New person's name")).toHaveValue("Lee Park");
    await api(page, `/api/admin/groups/${made.group}`, { method: "PATCH", body: { addUserId: nico } });
    await win.getByRole("button", { name: "Start", exact: true }).click();
    await nicoPage.waitForURL(/\/desk\/requests\/\d+/);
    await see(nicoPage.getByRole("note").filter({ hasText: "Read-only" })).toContainText("you started it");
    await nicoPage.goto("/desk/workflows");
    await nicoPage.goto("/desk");
    await openWindow(nicoPage);
    await win.getByRole("region", { name: "Started by you" }).getByRole("link", { name: /Lee Park/ }).click();
    await nicoPage.waitForURL(/\/desk\/requests\/\d+/);

    // --- A phone ---------------------------------------------------------------------------------
    const phone = await pageFor(browser, NICO, 390);
    await phone.goto("/desk");
    await openWindow(phone);
    await windowOf(phone).getByRole("combobox", { name: "Search workflows" }).fill(stamp);
    await windowOf(phone).getByRole("option").first().click();
    await see(windowOf(phone).getByRole("button", { name: "Start", exact: true })).toBeVisible();
    expect(await windowOf(phone).evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth)).toBe(true);

    // --- Ctrl K in CompassDocs ------------------------------------------------------------------
    await nicoPage.goto("/");
    await see(nicoPage.locator("h1")).toBeVisible();
    await nicoPage.keyboard.press("Control+k");
    await nicoPage.getByRole("combobox").last().fill("start a workflow");
    const opened = nicoPage.context().waitForEvent("page");
    await nicoPage.getByRole("option", { name: /Start a workflow/ }).first().click();
    const desk = await opened;
    await see(windowOf(desk)).toBeVisible({ timeout: 60_000 });
    await expect(desk).not.toHaveURL(/start=/);
  });
});
