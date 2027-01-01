import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.40.0, workflow steps people can work. In the builder: who does a step,
// number boxes that keep the stored amount and take any, a named group,
// Undo on Remove, the rule and the checklists on the card, and a new task
// that asks for its team. On the desk: a step's ticket opens on a note,
// names its requester and its place, and solving the request with steps
// open asks first, then closes them.
//
// Licensed builds only (the helpdesk API answers 402 on the community
// build). Everything it creates carries a stamp and is deleted at the end.

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const idOf = (b: any, key: string) => Number(b?.[key]?.id ?? b?.id);

interface Made {
  teams: number[];
  type?: number;
  workflow?: number;
  slug: string;
  tickets: number[];
  me: number;
  myName: string;
}

async function setUp(page: Page, s: string, steps: (team: number, me: number) => unknown[]): Promise<Made | null> {
  await login(page, ADMIN);
  const probe = await api(page, "/api/helpdesk/request-types");
  if (probe.status === 402) return null;
  const people = await api(page, "/api/users/mentionable");
  const me = (people.body?.users ?? people.body ?? []).find((u: { username: string }) => u.username === ADMIN.username);
  const made: Made = { teams: [], tickets: [], slug: "", me: me.id, myName: me.name || me.username };
  const t = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `IT ${s}`, members: [{ user_id: me.id, role: "agent" }] } });
  expect([200, 201]).toContain(t.status);
  made.teams.push(idOf(t.body, "team"));
  const rt = await api(page, "/api/helpdesk/admin/request-types", {
    method: "POST",
    body: { title: `New starter ${s}`, team_id: made.teams[0], form: [{ key: "start", label: "Start date", type: "date" }, { key: "laptop", label: "Needs a laptop", type: "checkbox" }] },
  });
  expect([200, 201]).toContain(rt.status);
  made.type = idOf(rt.body, "request_type");
  const wf = await api(page, "/api/helpdesk/admin/workflows", {
    method: "POST",
    body: { title: `New starter flow ${s}`, definition: { trigger: { request_type_id: made.type }, steps: steps(made.teams[0], me.id) } },
  });
  expect([200, 201], JSON.stringify(wf.body)).toContain(wf.status);
  made.workflow = idOf(wf.body, "workflow");
  made.slug = wf.body?.workflow?.slug ?? wf.body?.slug ?? String(made.workflow);
  return made;
}

async function cleanUp(page: Page, made: Made | null) {
  if (!made) return;
  const del = (path: string) => api(page, path, { method: "DELETE" }).catch(() => null);
  for (const n of made.tickets.reverse()) await del(`/api/helpdesk/tickets/${n}`);
  if (made.type) await del(`/api/helpdesk/admin/request-types/${made.type}`);
  if (made.workflow) await del(`/api/helpdesk/admin/workflows/${made.workflow}`);
  for (const t of made.teams) await del(`/api/helpdesk/admin/teams/${t}`);
}

test("the builder: who does it, any amount, a named group, Undo and what the cards say", async ({ page }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s, (team) => [
    { key: "t1", kind: "task", title: "Order the laptop", team_id: team, due: { field: "start", offset_days: -30 }, when: { match: "all", rules: [{ source: "answer", field: "laptop", op: "is_true" }] } },
    { key: "g1", kind: "parallel", steps: [{ key: "t2", kind: "task", title: "Set up accounts", team_id: team }, { key: "t3", kind: "task", title: "Get a badge", team_id: team }] },
    { key: "w1", kind: "wait", title: "Wait two weeks", until: { after_hours: 336 } },
    { key: "f1", kind: "finish", title: "Solve the request", csat: false },
  ]);
  test.skip(!made, "community build: the helpdesk answers 402");
  try {
    await page.goto(`/desk/workflows/${made!.slug}`);
    const panel = page.getByRole("complementary", { name: "Step settings" });
    const card = (name: string) => page.getByRole("button", { name, exact: true });

    // The boxes show what is stored, whatever it is.
    await card("Order the laptop").click();
    await expect(panel.getByLabel("How many days")).toHaveValue("30");
    await expect(panel.getByLabel("Before, on or after the date")).toHaveValue("before");
    await panel.getByLabel("How many days").fill("45");
    await expect(page.getByText("Due 45 days before the start date")).toBeVisible();
    await panel.getByLabel("How many days").fill("");
    await expect(panel.getByText("Enter a number.")).toBeVisible();
    await expect(page.getByText("Due 45 days before the start date")).toBeVisible();
    await panel.getByLabel("How many days").fill("45");
    await card("Wait two weeks").click();
    await expect(panel.getByRole("spinbutton", { name: "For" })).toHaveValue("14");
    await expect(panel.getByLabel("For: hours or days")).toHaveValue("days");
    await panel.getByRole("spinbutton", { name: "For" }).fill("60");
    await expect(page.getByText("For 60 days, then move on")).toBeVisible();

    // Who does it: a named person, then whoever did an earlier step.
    await card("Order the laptop").click();
    const who = panel.getByRole("combobox", { name: /^Who does it/ }).first();
    await expect(who).toHaveValue("team");
    await who.selectOption({ label: "A named person" });
    await panel.getByRole("combobox", { name: /^(Person who|Who) does it/ }).last().fill(made!.myName);
    await page.getByRole("option", { name: new RegExp(made!.myName) }).first().click();
    await expect(panel.getByText(`Person: ${made!.myName}`)).toBeVisible();
    await card("Set up accounts").click();
    await who.selectOption({ label: "Same person as an earlier step" });
    await expect(panel.getByRole("combobox", { name: /^Which step/ })).toHaveValue("t1");
    const rules = page.getByRole("list", { name: "Step rules" });
    await expect(rules.filter({ hasText: "Only if: Needs a laptop is Yes" })).toContainText(made!.myName);
    await expect(rules.filter({ hasText: "Whoever did “Order the laptop”" })).toHaveCount(1);

    // A group has a name.
    await page.getByRole("button", { name: "At the same time", exact: true }).click();
    await panel.getByLabel("Group name").fill("Before day one");
    await expect(page.getByRole("button", { name: "Before day one · at the same time" })).toBeVisible();

    // Remove, and Undo on the notice.
    await page.getByRole("button", { name: "Move or remove Wait two weeks" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await expect(card("Wait two weeks")).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(card("Wait two weeks")).toBeVisible();

    // With no task before it, a new one asks for its team; after one, it takes that team.
    await page.getByRole("button", { name: "Add a step here" }).first().click();
    await page.getByRole("menuitem", { name: /^Task/ }).first().click();
    await expect(panel.getByText("Choose the team that does this.")).toBeVisible();
    await page.getByRole("button", { name: "Move or remove New task" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await page.getByRole("button", { name: "Add a step at the end" }).click();
    await page.getByRole("menuitem", { name: /^Task/ }).first().click();
    await expect(panel.getByRole("combobox", { name: /^Team/ })).toHaveValue(String(made!.teams[0]));
    await page.getByRole("button", { name: "Move or remove New task" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();

    // The test run says who, and each warning once.
    await page.getByRole("button", { name: "Test run" }).click();
    const trial = page.getByRole("dialog", { name: "Test run" });
    await trial.getByLabel("Needs a laptop (sample)").selectOption({ label: "Yes" });
    await trial.getByRole("button", { name: "Run test" }).click();
    await expect(trial.getByText(new RegExp(`done by ${made!.myName}`))).toBeVisible({ timeout: 30_000 });
    await expect(trial.getByText(/so the task has no due date/)).toHaveCount(1);
    await trial.getByRole("button", { name: "Close" }).click();

    // Published: it says what starts it, and what was chosen is stored.
    await page.getByRole("button", { name: /^Publish/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish changes" }).click();
    await expect(page.getByText(/^Published/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /^Someone sends the/ }).click();
    await expect(panel.getByText(`Started by: New starter ${s}.`)).toBeVisible();
    const saved = (await api(page, `/api/helpdesk/admin/workflows/${made!.workflow}`)).body;
    const steps = (saved.workflow ?? saved).definition.steps;
    expect(steps[0].assign).toEqual({ kind: "user", user_id: made!.me });
    expect(steps[0].due).toEqual({ field: "start", offset_days: -45 });
    expect(steps[1].title).toBe("Before day one");
    expect(steps[1].steps[0].assign).toEqual({ kind: "step", step_key: "t1" });
    expect(steps[2].until).toEqual({ after_hours: 1440 });
  } finally {
    await cleanUp(page, made);
  }
});

test("the desk: a step's ticket, and solving the request with steps open", async ({ page }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s, (team, me) => [
    { key: "t1", kind: "task", title: `Order the laptop ${s}`, team_id: team, assign: { kind: "user", user_id: me } },
    { key: "t2", kind: "task", title: "Get a badge", team_id: team },
    { key: "f1", kind: "finish", title: "Solve the request", csat: false },
  ]);
  test.skip(!made, "community build: the helpdesk answers 402");
  try {
    const pub = await api(page, `/api/helpdesk/admin/workflows/${made!.workflow}/publish`, { method: "POST", body: {} });
    expect(pub.status, JSON.stringify(pub.body)).toBe(200);
    const sent = await api(page, "/api/helpdesk/requests", { method: "POST", body: { request_type_id: made!.type, subject: `New starter: Sam Lee ${s}`, body: "Starts Monday.", answers: { laptop: true } } });
    expect([200, 201], JSON.stringify(sent.body)).toContain(sent.status);
    const parentNo = Number(sent.body?.ticket?.number ?? sent.body?.number);
    made!.tickets.push(parentNo);
    let taskNo = 0;
    await expect
      .poll(async () => (taskNo = (await api(page, `/api/helpdesk/tickets/${parentNo}`)).body?.children?.[0]?.number ?? 0))
      .toBeGreaterThan(0);
    made!.tickets.push(taskNo);
    const task = (await api(page, `/api/helpdesk/tickets/${taskNo}`)).body;
    expect(task.ticket.assignee_id, "the step's own person has it").toBe(made!.me);

    // The request's number finds its card, and the step on it says which one it is.
    await page.goto(`/desk?view=open&q=${parentNo}`);
    const queue = page.locator(`li[data-number="${parentNo}"]`);
    await queue.getByRole("button", { name: /^1 step for / }).click();
    await expect(queue.getByTestId("card-step")).toContainText(`#${parentNo}-1`);

    // Its page: a note to write on, who asked, and the way to ask them.
    await page.goto(`/desk/tickets/${taskNo}`);
    await expect(page.getByRole("textbox", { name: "Internal note" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Reply/ })).toHaveCount(0);
    await expect(page.getByTestId("no-address")).toHaveCount(0);
    await expect(page.getByTestId("requester-strip-empty")).toHaveCount(0);
    await expect(page.getByTestId("task-requester")).toContainText(`Asked for this in #${parentNo}`);
    await expect(page.getByText(`Step 1 of 3 of #${parentNo}`).first()).toBeVisible();
    await page.getByRole("link", { name: "Ask the requester" }).click();
    await expect(page).toHaveURL(new RegExp(`/desk/tickets/${parentNo}$`));
    await expect(page.getByRole("textbox", { name: "Reply" })).toBeFocused();

    // Solve asks, and keeping it open changes nothing.
    await page.getByRole("button", { name: "Solve", exact: true }).click();
    const ask = page.getByRole("dialog", { name: "Solve with 2 steps still open?" });
    await expect(ask).toContainText("Get a badge");
    await expect(ask).toContainText("The step under way is closed");
    await ask.getByRole("button", { name: "Keep it open" }).click();
    expect((await api(page, `/api/helpdesk/tickets/${taskNo}`)).body.ticket.status).toBe("new");

    await page.getByRole("button", { name: "Solve", exact: true }).click();
    await ask.getByRole("button", { name: "Solve anyway" }).click();
    await expect.poll(async () => (await api(page, `/api/helpdesk/tickets/${taskNo}`)).body.ticket.status, { timeout: 40_000 }).toBe("closed");

    // Its page says why, and offers no Mark done.
    await page.goto(`/desk/tickets/${taskNo}`);
    await expect(page.getByTestId("task-ended")).toContainText("Not needed any more");
    await expect(page.getByRole("button", { name: "Mark done" })).toHaveCount(0);
    await expect(page.getByText(`Closed: request #${parentNo} was solved before this step was done`)).toBeVisible();
  } finally {
    await cleanUp(page, made);
  }
});
